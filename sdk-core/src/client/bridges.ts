import { apiUrl, buildQuery, unwrapJson, unwrapNoContent, type ClientConfig } from './core';

export interface BridgeActionDto {
  label: string;
  /** Target keys the create modal shows, in prefill-rule order. */
  prefill_fields: string[];
  /**
   * Target key → the subject field its value comes from (`customer_name` ←
   * `name`), so the modal opens with the value the server would fill.
   * Absent from servers older than this field; the target key is then
   * looked up on the subject as before.
   */
  prefill_sources?: Record<string, string>;
}

export interface BridgeSurfaceDto {
  bridge_id: string;
  label: string;
  target_entity: string;
  /** B-side field the history list filters on. */
  link_field: string;
  /** A-side field whose value is the join value ("id" = subject record id). */
  match_field: string;
  columns: string[];
  action: BridgeActionDto | null;
}

/** Full bridge definition as authored in the no-code builder (admin surface). */
export interface BridgeConfigDto {
  id: string;
  enabled: boolean;
  requires_a: string;
  requires_b: string;
  subject_entity: string;
  target_entity: string;
  match_key_a: string;
  match_key_b: string;
  surface_enabled: boolean;
  create_enabled: boolean;
  react_enabled: boolean;
  react_from_state: string | null;
  react_to_state: string | null;
  spawn_schema_name: string | null;
  create_label: string | null;
  label: string | null;
  prefill: [string, string][];
  columns: string[];
}

export interface PreviewInput {
  target_entity: string;
  match_key_b: string;
  value: string;
}

export interface SpawnInput {
  subjectId: string;
  surfaceLabel: string;
  fields: Record<string, unknown>;
}

export interface SpawnResult {
  record_id: string;
  job_id: string;
}

export class BridgesClient {
  constructor(private readonly cfg: ClientConfig) {}

  /** Active cross-app surfaces for a subject entity (both apps installed). */
  async active(entityName: string): Promise<BridgeSurfaceDto[]> {
    const qs = buildQuery(this.cfg, { entity_name: entityName });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/bridges/active?${qs}`),
    );
    return unwrapJson<BridgeSurfaceDto[]>(res);
  }

  /** Create a paired entity + FSM job linked to the subject. */
  async spawn(bridgeId: string, input: SpawnInput): Promise<SpawnResult> {
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/bridges/${encodeURIComponent(bridgeId)}/spawn`,
      ),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject_id: input.subjectId,
          surface_label: input.surfaceLabel,
          fields: input.fields,
        }),
      },
    );
    return unwrapJson<SpawnResult>(res);
  }

  // --- No-code builder (admin) ---------------------------------------------

  /** List every bridge definition for the tenant (admin). */
  async listAdmin(): Promise<BridgeConfigDto[]> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/bridges/admin`),
    );
    return unwrapJson<BridgeConfigDto[]>(res);
  }

  /** Create a bridge definition (admin). Returns the persisted row. */
  async create(dto: Omit<BridgeConfigDto, 'id'>): Promise<BridgeConfigDto> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/bridges/admin`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
    );
    return unwrapJson<BridgeConfigDto>(res);
  }

  /** Replace an existing bridge definition (admin). */
  async update(id: string, dto: Omit<BridgeConfigDto, 'id'>): Promise<BridgeConfigDto> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/bridges/admin/${encodeURIComponent(id)}`),
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
    );
    return unwrapJson<BridgeConfigDto>(res);
  }

  /** Delete a bridge definition (admin). */
  async remove(id: string): Promise<void> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/bridges/admin/${encodeURIComponent(id)}`),
      { method: 'DELETE' },
    );
    return unwrapNoContent(res);
  }

  /** Count existing B records that would match a candidate A value (admin). */
  async preview(input: PreviewInput): Promise<number> {
    const qs = buildQuery(this.cfg, {
      target_entity: input.target_entity,
      match_key_b: input.match_key_b,
      value: input.value,
    });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/bridges/admin/preview?${qs}`),
    );
    const body = await unwrapJson<{ count: number }>(res);
    return body.count;
  }
}
