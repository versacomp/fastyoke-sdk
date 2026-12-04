/**
 * `FastYoke` class. Server-side ergonomics for
 * Next.js / Vercel Functions / any Node-or-Edge runtime.
 *
 * Construction defaults each config field from the env vars
 * injected on install:
 *   FASTYOKE_API_KEY      — fy_pat_* bearer (encrypted on Vercel,
 *                           plaintext at runtime)
 *   FASTYOKE_TENANT_ID    — tenant UUID
 *   FASTYOKE_API_BASE     — platform URL (https://api.fastyoke.com)
 *   FASTYOKE_WEBHOOK_SECRET — read lazily by the webhook handler
 *
 * Explicit constructor options override the env reads so tests +
 * advanced setups can wire credentials directly.
 *
 * The class doesn't hold long-lived state beyond its `ClientConfig`
 * — same statelessness as the underlying `@fastyoke/sdk` clients.
 * Each call constructs a fresh client over the shared config.
 */
import {
  EntitiesClient,
  FilesClient,
  JobsClient,
  SchemasClient,
  type ClientConfig,
  type Fetcher,
} from '@fastyoke/sdk';
import { createWebhookHandler, type WebhookHandlerOptions } from './webhook';

/**
 * Constructor options for `FastYoke`. Every field is optional —
 * unset values fall through to the corresponding env var. The
 * webhook handler reads `FASTYOKE_WEBHOOK_SECRET` separately at
 * invocation time, so it's not part of this shape.
 */
export interface FastYokeOptions {
  apiKey?: string;
  tenantId?: string;
  baseUrl?: string;
  /**
   * Override the underlying fetcher. Defaults to global `fetch`
   * with `Authorization: Bearer <apiKey>` injected. Tests pass a
   * recording fetcher; advanced users can layer retries / caching.
   */
  fetcher?: Fetcher;
}

/**
 * Resolved config — every field non-null. Surface used by the
 * underlying SDK clients.
 */
interface ResolvedConfig {
  apiKey: string;
  tenantId: string;
  baseUrl: string;
  fetcher: Fetcher;
}

/**
 * Required env vars. Looked up at construction time so a
 * misconfigured deploy fails loudly rather than at the first
 * request.
 */
const REQUIRED_ENV_VARS = ['FASTYOKE_API_KEY', 'FASTYOKE_TENANT_ID'] as const;

/**
 * Default platform URL. Overridable via `FASTYOKE_API_BASE` env
 * (matches what's injected by default) or via the `baseUrl`
 * constructor option.
 */
const DEFAULT_API_BASE = 'https://api.fastyoke.com';

/**
 * Build a default fetcher that injects `Authorization: Bearer <apiKey>`
 * on every request. Forwards any caller-supplied init unchanged.
 */
function defaultFetcher(apiKey: string): Fetcher {
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${apiKey}`);
    }
    return fetch(input, { ...init, headers });
  };
}

function resolveOptions(opts: FastYokeOptions = {}): ResolvedConfig {
  const env = (key: string): string | undefined => {
    const v = process.env[key];
    return v && v.length > 0 ? v : undefined;
  };

  const apiKey = opts.apiKey ?? env('FASTYOKE_API_KEY');
  const tenantId = opts.tenantId ?? env('FASTYOKE_TENANT_ID');
  const baseUrl = opts.baseUrl ?? env('FASTYOKE_API_BASE') ?? DEFAULT_API_BASE;

  if (!apiKey) {
    throw new Error(
      `[@fastyoke/next] FASTYOKE_API_KEY is not set. Either pass { apiKey } to ` +
        `the FastYoke constructor or set the env var (install does ` +
        `this automatically on Vercel).`,
    );
  }
  if (!tenantId) {
    throw new Error(
      `[@fastyoke/next] FASTYOKE_TENANT_ID is not set. Same fix as ` +
        `FASTYOKE_API_KEY — either pass { tenantId } or set the env var. ` +
        `Required env vars: ${REQUIRED_ENV_VARS.join(', ')}.`,
    );
  }

  return {
    apiKey,
    tenantId,
    baseUrl,
    fetcher: opts.fetcher ?? defaultFetcher(apiKey),
  };
}

/**
 * Wrapper returned by `yoke.fsm(name)`. Mirrors the SDK's
 * `JobsClient` + `SchemasClient` surface but pre-binds the schema
 * name so callers don't have to repeat it. This class ships the
 * read-side methods + transition; richer FSM helpers (history
 * queries, force-cancel) follow as the SDK exposes them.
 */
export interface FsmHandle {
  /** Spawn a new job against this schema. */
  spawn: () => ReturnType<JobsClient['create']>;
  /** Drive an existing job through a transition. */
  transition: JobsClient['transition'];
  /** Fetch a single job by id. */
  job: (id: string) => ReturnType<JobsClient['get']>;
  /** List recent jobs for this schema. */
  list: () => ReturnType<JobsClient['list']>;
}

/**
 * Wrapper returned by `yoke.entities(name)`. Pre-binds the entity
 * name so call sites read `yoke.entities('orders').list()` instead
 * of `yoke.entities.list({ name: 'orders' })`.
 */
export interface EntitiesHandle {
  list: () => ReturnType<EntitiesClient['list']>;
  get: (id: string) => ReturnType<EntitiesClient['get']>;
  create: (dataPayload: Record<string, unknown>) => ReturnType<EntitiesClient['create']>;
  update: (
    id: string,
    dataPayload: Record<string, unknown>,
  ) => ReturnType<EntitiesClient['patch']>;
  delete: (id: string) => ReturnType<EntitiesClient['delete']>;
}

/**
 * Wrapper returned by `yoke.files(recordId)`. Currently the SDK
 * only exposes `downloadBlob`; richer file ops (upload, list)
 * land as the SDK ships them. Pre-binds the entity record id so
 * the handle is single-purpose.
 */
export interface FilesHandle {
  download: (fileId: string) => Promise<Blob>;
}

/**
 * Public-link mint payload. Mirrors what the pinned
 * `public-link:generate` scope expects on `POST /tenant/public/links`.
 */
export interface PublicLinkOptions {
  /** Job id to bind the token to. The SDK's existing public-link
   *  flow scopes tokens to a specific FSM job. */
  jobId: string;
  /** Lifetime of the minted token in seconds. */
  ttlSec?: number;
}

export interface PublicLinkResult {
  token: string;
  expires_at: string;
}

/**
 * Top-level entry point. Construct once per request handler (or
 * cache as a module-level singleton — the class holds no
 * per-request state beyond the bearer it was constructed with).
 */
export class FastYoke {
  private readonly cfg: ResolvedConfig;

  constructor(options: FastYokeOptions = {}) {
    this.cfg = resolveOptions(options);
  }

  /** Resolved tenant UUID. Useful for callers that want to log it. */
  get tenantId(): string {
    return this.cfg.tenantId;
  }

  /** Resolved platform URL. */
  get baseUrl(): string {
    return this.cfg.baseUrl;
  }

  /**
   * FSM helper bound to a workflow schema name. Internally uses
   * `JobsClient` + `SchemasClient`.
   */
  fsm(name: string): FsmHandle {
    const jobs = new JobsClient(this.sdkConfig());
    const schemas = new SchemasClient(this.sdkConfig());
    return {
      spawn: async () => {
        // Resolve the schema id by name first — the platform API
        // exposes by-name lookup via /schemas with name filter.
        // The SDK's SchemasClient lists all and we filter here;
        // a future version can take name directly.
        const list = await schemas.list({});
        const schema = list.find((s) => s.name === name && s.is_active);
        if (!schema) {
          throw new Error(`[@fastyoke/next] no active schema named '${name}'`);
        }
        return jobs.create({ schemaId: schema.id });
      },
      transition: jobs.transition.bind(jobs),
      job: (id: string) => jobs.get(id),
      list: () => jobs.list({}),
    };
  }

  /** Entity CRUD helper bound to an entity name. */
  entities(name: string): EntitiesHandle {
    const entities = new EntitiesClient(this.sdkConfig());
    return {
      list: () => entities.list(name),
      get: (id) => entities.get(name, id),
      create: (data_payload) => entities.create(name, data_payload),
      update: (id, data_payload) => entities.patch(name, id, data_payload),
      delete: (id) => entities.delete(name, id),
    };
  }

  /**
   * File handle bound to a record id. 33.4 only ships download;
   * upload lands when the SDK exposes the matching client method.
   */
  files(_recordId: string): FilesHandle {
    const files = new FilesClient(this.sdkConfig());
    return {
      download: (fileId) => files.downloadBlob(fileId),
    };
  }

  /**
   * Mint a short-lived public link bound to a job. Wraps the
   * `public-link:generate` scope path. The SDK doesn't yet expose
   * a dedicated `PublicLinksClient`; until it does, this hits the
   * REST endpoint directly via the configured fetcher.
   */
  async publicLink(options: PublicLinkOptions): Promise<PublicLinkResult> {
    if (!options.jobId) {
      throw new Error('[@fastyoke/next] publicLink requires { jobId }');
    }
    const url = new URL('/api/v1/tenant/public/links', this.cfg.baseUrl);
    url.searchParams.set('tenant_id', this.cfg.tenantId);
    const resp = await this.cfg.fetcher(url.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        job_id: options.jobId,
        ttl_seconds: options.ttlSec,
      }),
    });
    if (!resp.ok) {
      throw new Error(
        `[@fastyoke/next] publicLink failed: HTTP ${resp.status} ${await resp.text().catch(() => '')}`,
      );
    }
    return (await resp.json()) as PublicLinkResult;
  }

  /**
   * Webhook handler factory. Resolved here so the documented API
   * is `new FastYoke().webhook.handler(...)`. Implementation lives
   * in `./webhook.ts` to keep this file focused on the REST surface.
   */
  get webhook(): { handler: (opts: WebhookHandlerOptions) => (req: Request) => Promise<Response> } {
    return {
      handler: (opts) => createWebhookHandler(opts),
    };
  }

  /** Build the `ClientConfig` the SDK's clients expect. */
  private sdkConfig(): ClientConfig {
    return {
      tenantId: this.cfg.tenantId,
      fetcher: this.cfg.fetcher,
      baseUrl: this.cfg.baseUrl,
    };
  }
}
