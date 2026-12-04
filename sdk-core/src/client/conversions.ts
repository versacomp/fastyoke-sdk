import { apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';

export interface ConvertActionDto {
  key: string;
  display_label: string;
  prefill_fields: string[];
  source_terminal_states: string[];
}
export interface DownstreamListDto { label: string; target_entity: string; link_field: string }
export interface UpstreamRefDto { label: string; ref_entity: string; field_key: string }
export interface ForEntityResponse {
  convert_actions: ConvertActionDto[];
  downstream_lists: DownstreamListDto[];
  upstream_refs: UpstreamRefDto[];
}
export interface ConvertInput { sourceId: string; fields: Record<string, unknown> }
export interface ConvertResult { target_record_id: string; target_job_id: string }

export class ConversionsClient {
  constructor(private readonly cfg: ClientConfig) {}

  async forEntity(entity: string): Promise<ForEntityResponse> {
    const qs = buildQuery(this.cfg, { entity });
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/conversions/for-entity?${qs}`));
    return unwrapJson<ForEntityResponse>(res);
  }

  async convert(key: string, input: ConvertInput): Promise<ConvertResult> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/conversions/${encodeURIComponent(key)}`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_id: input.sourceId, fields: input.fields }),
      },
    );
    return unwrapJson<ConvertResult>(res);
  }
}
