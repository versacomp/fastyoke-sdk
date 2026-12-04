/**
 * The tenant-yokes endpoint family: install, read, update, uninstall and
 * query a tenant-authored Yoke.
 *
 *     POST   /api/v1/tenant/marketplace/tenant-yokes
 *     GET    /api/v1/tenant/marketplace/tenant-yokes/:slug
 *     PUT    /api/v1/tenant/marketplace/tenant-yokes/:slug
 *     DELETE /api/v1/tenant/marketplace/tenant-yokes/:slug
 *     GET    /api/v1/tenant/marketplace/tenant-yokes/:slug/history
 *     POST   /api/v1/tenant/marketplace/tenant-yokes/:slug/query
 *
 * Two things make this client's shape differ from its siblings, and both
 * follow from the endpoints rather than from taste:
 *
 *  1. **No `tenant_id` query parameter.** Every other client threads
 *     `buildQuery(cfg)` onto its URLs. These routes resolve the tenant from
 *     the caller's JWT/PAT claims and never read it from the request, so the
 *     client takes {@link TenantYokesConfig} — `fetcher` plus an optional
 *     `baseUrl` — instead of the full {@link ClientConfig}. A `ClientConfig`
 *     is structurally assignable to it, so the composite client builds this
 *     one exactly like the others; a non-browser caller that has a token but
 *     no tenant id (the CLI) can construct it without inventing one.
 *
 *  2. **A lint-finding-aware error message.** A refusal here is usually the
 *     Yoke ruleset declining the document, and the useful text is the first
 *     finding's `message` — not the generic `error` field that
 *     `unwrapJson` reads. {@link yokeErrorMessage} encodes that precedence
 *     once; it used to be copy-pasted into the CLI and the MCP server.
 */
import { ApiError, type Fetcher } from './core';
import {
  InstallSummaryZ,
  TenantYokeHistoryZ,
  TenantYokeZ,
  YokeQueryResultZ,
  type InstallSummary,
  type TenantYoke,
  type TenantYokeRevision,
  type YokeQueryRequest,
  type YokeQueryResult,
} from '../types/tenantYokes';

/**
 * What {@link TenantYokesClient} needs: a credential-attaching fetcher and,
 * for a caller that is not the SPA, the hub's origin. Satisfied by a full
 * {@link ClientConfig}, so the composite client can pass its own config
 * straight through.
 */
export interface TenantYokesConfig {
  fetcher: Fetcher;
  baseUrl?: string;
}

/**
 * The endpoint prefix. `baseUrl` is trimmed of trailing slashes because a
 * CLI caller passes whatever the operator typed into `--url` /
 * `FASTYOKE_URL`, and `https://hub.test/` must not produce a double slash.
 */
function yokesPath(cfg: TenantYokesConfig, suffix = ''): string {
  const base = (cfg.baseUrl ?? '').replace(/\/+$/, '');
  return `${base}/api/v1/tenant/marketplace/tenant-yokes${suffix}`;
}

function slugPath(cfg: TenantYokesConfig, slug: string, suffix = ''): string {
  return yokesPath(cfg, `/${encodeURIComponent(slug)}${suffix}`);
}

/**
 * Read a hub response body: JSON when it parses, the raw text when it does
 * not, `null` when it is empty. Error bodies are not reliably JSON (a proxy
 * or a panic can return text/plain), and the message ladder below wants to
 * surface whatever there is.
 */
async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/**
 * The message for a hub refusal, most specific first: a ruleset finding,
 * then the body's own `message`, then its `error`, then a plain-text body,
 * and finally the bare status.
 *
 * The finding comes first because a 422 from this family almost always means
 * the Yoke ruleset declined the document, and `error` is then the useless
 * constant `"ruleset"` while `findings[0].message` says what is actually
 * wrong with it.
 */
export function yokeErrorMessage(status: number, body: unknown): string {
  if (body && typeof body === 'object') {
    const b = body as {
      message?: unknown;
      error?: unknown;
      findings?: Array<{ message?: unknown }>;
    };
    const finding = b.findings?.[0]?.message;
    if (typeof finding === 'string') return finding;
    if (typeof b.message === 'string') return b.message;
    if (typeof b.error === 'string') return b.error;
  }
  if (typeof body === 'string' && body) return body;
  // The rule's remedy (`statusMessage()` from frontend/src/apiError.ts) is an
  // SPA module; sdk-core is a standalone published package and cannot import
  // it. The sibling clients `core.ts` and `pages.ts` emit the same fallback.
  // eslint-disable-next-line no-restricted-syntax
  return `HTTP ${status}`;
}

/** Throw {@link ApiError} carrying the ladder's message, or return the body. */
function unwrap(res: Response, body: unknown): unknown {
  if (!res.ok) throw new ApiError(res.status, yokeErrorMessage(res.status, body), body);
  return body;
}

export class TenantYokesClient {
  constructor(private readonly cfg: TenantYokesConfig) {}

  private async request(method: string, url: string, payload?: unknown): Promise<unknown> {
    const res = await this.cfg.fetcher(url, {
      method,
      headers: {
        accept: 'application/json',
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    return unwrap(res, await readBody(res));
  }

  /**
   * The installed Yoke, or `null` when this tenant has no app with that slug.
   *
   * 404 is the ordinary "not installed yet" answer here — it is how
   * {@link install} decides between create and update — so it is a value,
   * not a thrown error.
   */
  async get(slug: string): Promise<TenantYoke | null> {
    const url = slugPath(this.cfg, slug);
    const res = await this.cfg.fetcher(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
    });
    if (res.status === 404) return null;
    return TenantYokeZ.parse(unwrap(res, await readBody(res)));
  }

  /** Install a new Yoke. 409s when the tenant already has the slug — see {@link install}. */
  async create(doc: unknown): Promise<InstallSummary> {
    return InstallSummaryZ.parse(await this.request('POST', yokesPath(this.cfg), doc));
  }

  /** Re-version an installed Yoke in place. The body's `meta.slug` must equal `slug`. */
  async update(slug: string, doc: unknown): Promise<InstallSummary> {
    return InstallSummaryZ.parse(
      await this.request('PUT', slugPath(this.cfg, slug), doc),
    );
  }

  /** Uninstall an installed Yoke. */
  async remove(slug: string): Promise<void> {
    await this.request('DELETE', slugPath(this.cfg, slug));
  }

  /** Every stored revision of the document, oldest first. */
  async history(slug: string): Promise<TenantYokeRevision[]> {
    const body = await this.request('GET', slugPath(this.cfg, slug, '/history'));
    return TenantYokeHistoryZ.parse(body).revisions;
  }

  /**
   * Run a declared query, or a page block's statement, through the hub's
   * data access layer with `me` bound to the caller.
   */
  async query(slug: string, request: YokeQueryRequest): Promise<YokeQueryResult> {
    const body = await this.request('POST', slugPath(this.cfg, slug, '/query'), request);
    return YokeQueryResultZ.parse(body);
  }

  /**
   * Install a document under the slug it declares: `POST` when the tenant
   * does not have it, `PUT` when it does.
   *
   * The probe-then-write shape is the hub's, not a convenience — the two
   * routes are genuinely different operations and only the caller knows the
   * slug ahead of time. Both the CLI's `fy app install` and the MCP server's
   * `yoke_apply` need exactly this, which is why it lives here rather than
   * being open-coded twice.
   *
   * It is deliberately not atomic: nothing stops another client installing
   * the same slug between the probe and the write, in which case the `POST`
   * loses and surfaces the hub's conflict. That race was present in both
   * hand-rolled copies and is preserved rather than papered over.
   */
  async install(
    slug: string,
    doc: unknown,
  ): Promise<{ action: 'create' | 'update'; summary: InstallSummary }> {
    const existing = await this.get(slug);
    return existing === null
      ? { action: 'create', summary: await this.create(doc) }
      : { action: 'update', summary: await this.update(slug, doc) };
  }
}
