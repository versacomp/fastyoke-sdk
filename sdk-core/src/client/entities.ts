import { z } from 'zod';

import type { EntityResponse } from '../types/common';
import {
  ApiError,
  apiUrl,
  buildQuery,
  unwrapJson,
  unwrapNoContent,
  type ClientConfig,
} from './core';

/** Operators the `filters` param accepts, mirroring the backend's `FilterOp`. */
export type EntityFilterOp =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'in'
  | 'is_empty'
  | 'is_not_empty';

/** One predicate in a multi-condition list filter. */
export interface EntityFilter {
  field: string;
  op: EntityFilterOp;
  /**
   * Omitted for `is_empty` / `is_not_empty`; an array for `between` (two
   * bounds) and `in` (the candidate set); a scalar otherwise.
   */
  value?: unknown;
}

export interface ListEntitiesParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortField?: string;
  sortDir?: 'asc' | 'desc';
  filterField?: string;
  filterValue?: string;
  /**
   * Multi-condition filter, AND-combined and validated server-side against
   * the entity's field annotations. Strictly more expressive than the single
   * `filterField`/`filterValue` pair, which stays for existing callers.
   */
  filters?: EntityFilter[];
}

export interface PagedEntityResponse {
  records: EntityResponse[];
  total: number;
  page: number;
  page_size: number;
}

/**
 * One record's FSM position from `job_states_batch`. Mirrors the handler's
 * JSON in `backend/src/api/entities.rs::job_states_batch`. `job_id` and
 * `schema_id` were added later; older servers omit them, so they are optional.
 */
export const JobStateEntryZ = z.object({
  state: z.string(),
  settled: z.boolean(),
  job_id: z.string().optional(),
  schema_id: z.string().optional(),
});
export type JobStateEntry = z.infer<typeof JobStateEntryZ>;

/** `{ record_id: JobStateEntry }` — records with no job are absent. */
export const JobStatesBatchResponseZ = z.record(z.string(), JobStateEntryZ);
export type JobStatesBatchResponse = z.infer<typeof JobStatesBatchResponseZ>;

/** `{ entity: { id: label } }` from `POST /entities/labels`. */
export const ResolvedLabelsZ = z.record(z.string(), z.record(z.string(), z.string()));
export type ResolvedLabels = z.infer<typeof ResolvedLabelsZ>;

/** Server caps mirrored client-side so a caller gets a clean error early. */
export const JOB_STATES_BATCH_MAX_IDS = 500;
export const LABELS_MAX_IDS_PER_ENTITY = 500;

export class EntitiesClient {
  constructor(private readonly cfg: ClientConfig) {}

  /**
   * List the distinct entity kinds this tenant has, sorted by name.
   *
   * The discovery call every other entity method depends on: `list`, `get`,
   * `create`, `patch`, and `delete` all take an `entityName`, and until now
   * nothing told a caller what those names are. Unlike `listAnnotated`, this
   * covers every kind (not just annotated ones) and needs only `data:read`
   * rather than admin.
   */
  async listKinds(): Promise<string[]> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/entities/?${qs}`),
    );
    return unwrapJson<string[]>(res);
  }

  async list(
    entityName: string,
    params: ListEntitiesParams = {},
  ): Promise<PagedEntityResponse> {
    const qs = buildQuery(this.cfg, {
      page: params.page,
      page_size: params.pageSize,
      search: params.search,
      sort_field: params.sortField,
      sort_dir: params.sortDir,
      filter_field: params.filterField,
      filter_value: params.filterValue,
      // The endpoint takes this as a JSON array in one param; URLSearchParams
      // handles the encoding. An empty array would filter nothing, so it is
      // dropped rather than sent.
      filters: params.filters?.length ? JSON.stringify(params.filters) : undefined,
    });
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}?${qs}`,
      ),
    );
    return unwrapJson<PagedEntityResponse>(res);
  }

  async get(entityName: string, id: string): Promise<EntityResponse> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}/${encodeURIComponent(id)}?${qs}`,
      ),
    );
    return unwrapJson<EntityResponse>(res);
  }

  /**
   * FSM position of the job bound to each record id, in one request.
   *
   * `schemaName` narrows to jobs running any version of that workflow; when
   * a record still has several, the most recently updated answers. Records
   * with no matching job are absent from the result. At most
   * {@link JOB_STATES_BATCH_MAX_IDS} ids — callers chunk larger sets.
   */
  async jobStatesBatch(
    entityName: string,
    ids: string[],
    opts: { schemaName?: string } = {},
  ): Promise<JobStatesBatchResponse> {
    if (ids.length === 0) return {};
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}/job_states_batch`,
      ),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: this.cfg.tenantId,
          ids,
          ...(opts.schemaName ? { schema_name: opts.schemaName } : {}),
        }),
      },
    );
    return JobStatesBatchResponseZ.parse(await unwrapJson<unknown>(res));
  }

  /**
   * Display labels for FK targets, grouped by entity:
   * `{ entity: [ids] }` → `{ entity: { id: label } }`. The server picks
   * `name` → `title` → first non-ciphertext string → the id, so an
   * encrypted value never becomes a label. Empty groups are dropped before
   * sending; an all-empty request resolves `{}` without a round trip.
   */
  async labels(refs: Record<string, string[]>): Promise<ResolvedLabels> {
    const nonEmpty = Object.fromEntries(
      Object.entries(refs).filter(([, ids]) => ids.length > 0),
    );
    if (Object.keys(nonEmpty).length === 0) return {};
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/entities/labels`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: this.cfg.tenantId, refs: nonEmpty }),
      },
    );
    return ResolvedLabelsZ.parse(await unwrapJson<unknown>(res));
  }

  /**
   * Render and download the entity's PDF. Returns the raw Blob — callers
   * handle anchor.click() / URL.createObjectURL themselves because blob
   * ownership semantics differ per-consumer (download, inline, preview).
   */
  async exportPdf(entityName: string, id: string): Promise<Blob> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}/${encodeURIComponent(id)}/pdf?${qs}`,
      ),
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(res.status, body.error ?? `HTTP ${res.status}`, body);
    }
    return res.blob();
  }

  async patch(
    entityName: string,
    id: string,
    dataPayload: Record<string, unknown>,
  ): Promise<EntityResponse> {
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}/${encodeURIComponent(id)}`,
      ),
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: this.cfg.tenantId,
          data_payload: dataPayload,
        }),
      },
    );
    return unwrapJson<EntityResponse>(res);
  }

  /**
   * POST a new entity record. The backend handler returns
   * the freshly-inserted row (including server-generated `id`, timestamps,
   * and any normalized fields) so callers don't need a follow-up GET.
   *
   * `projectId` on the client config, when set, is forwarded as
   * `project_id` on the request body — matches how `JobsClient.create`
   * scopes project ownership.
   */
  async create(
    entityName: string,
    dataPayload: Record<string, unknown>,
  ): Promise<EntityResponse> {
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}`,
      ),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: this.cfg.tenantId,
          ...(this.cfg.projectId ? { project_id: this.cfg.projectId } : {}),
          data_payload: dataPayload,
        }),
      },
    );
    return unwrapJson<EntityResponse>(res);
  }

  /**
   * Hard-delete an entity record. No soft-tombstone — the
   * row is gone. Admins who need audit history on a given entity kind
   * should run that kind through an FSM schema, which gives them
   * `event_log` coverage. Matches the locked decisions.
   *
   * Backend returns 204 No Content; this resolver resolves `void` on
   * success and throws `ApiError` on non-2xx (including 404 for
   * unknown/cross-tenant ids and 403 for non-admin callers).
   */
  async delete(entityName: string, id: string): Promise<void> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/entities/${encodeURIComponent(entityName)}/${encodeURIComponent(id)}?${qs}`,
      ),
      { method: 'DELETE' },
    );
    return unwrapNoContent(res);
  }

  /**
   * List every entity with ≥1 annotation row, sorted by
   * entity_name. Feeds the CRUD Scaffold Builder's entity picker.
   * Admin-only — non-admin callers get a 403.
   */
  async listAnnotated(): Promise<AnnotatedEntitySummariesResponse> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/entities/annotated?${qs}`),
    );
    return unwrapJson<AnnotatedEntitySummariesResponse>(res);
  }
}

export interface AnnotatedEntitySummary {
  entity_name: string;
  field_count: number;
  required_count: number;
}

export interface AnnotatedEntitySummariesResponse {
  entities: AnnotatedEntitySummary[];
}
