import type {
  EventLogEntry,
  FsmAuditLogEntry,
  JobResponse,
} from '../types/common';
import { apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';

export interface ListJobsParams {
  entityId?: string;
  schemaId?: string;
  /** Only jobs currently sitting in this FSM state. */
  state?: string;
  /** Page size. Omit for the endpoint's unbounded default. */
  limit?: number;
  /** Rows to skip, applied after the `updated_at DESC` ordering. */
  offset?: number;
}

export interface CreateJobInput {
  schemaId: string;
  contextRecordId?: string;
}

/**
 * 21 CFR Part 11 electronic-signature payload captured by the signing modal.
 * Declared structurally here so the low-level client can forward it without
 * depending on the React SDK's `SignatureInput` (which is the same shape).
 */
export interface TransitionSignature {
  password: string;
  meaning: string;
  consent: boolean;
}

export interface TransitionInput {
  eventType: string;
  contextRecordId?: string;
  /**
   * When the FSM event has `requires_signature: true`, the captured Part 11
   * signature. Forwarded verbatim as `signature` in the request body; omitted
   * when absent so ungated transitions POST an unchanged payload.
   */
  signature?: TransitionSignature;
}

export interface CancelInput {
  targetState: string;
  reason: string;
  /**
   * Part 11 signature for an override of a *regulated* schema (any transition
   * `requires_signature`). Required by the backend in that case; omitted for
   * non-regulated schemas, which keep the reason-only override.
   */
  signature?: TransitionSignature;
}

export class JobsClient {
  constructor(private readonly cfg: ClientConfig) {}

  async list(params: ListJobsParams = {}): Promise<JobResponse[]> {
    const qs = buildQuery(this.cfg, {
      entity_id: params.entityId,
      schema_id: params.schemaId,
      state: params.state,
      limit: params.limit,
      offset: params.offset,
    });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/jobs?${qs}`),
    );
    return unwrapJson<JobResponse[]>(res);
  }

  async get(id: string): Promise<JobResponse> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/jobs/${encodeURIComponent(id)}?${qs}`),
    );
    return unwrapJson<JobResponse>(res);
  }

  async create(input: CreateJobInput): Promise<JobResponse> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/jobs`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_id: this.cfg.tenantId,
        ...(this.cfg.projectId ? { project_id: this.cfg.projectId } : {}),
        schema_id: input.schemaId,
        ...(input.contextRecordId
          ? { context_record_id: input.contextRecordId }
          : {}),
      }),
    });
    return unwrapJson<JobResponse>(res);
  }

  async transition(id: string, input: TransitionInput): Promise<JobResponse> {
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/jobs/${encodeURIComponent(id)}/transition`,
      ),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: this.cfg.tenantId,
          event_type: input.eventType,
          ...(input.contextRecordId
            ? { context_record_id: input.contextRecordId }
            : {}),
          ...(input.signature ? { signature: input.signature } : {}),
        }),
      },
    );
    return unwrapJson<JobResponse>(res);
  }

  async cancel(id: string, input: CancelInput): Promise<JobResponse> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/jobs/${encodeURIComponent(id)}/cancel`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: this.cfg.tenantId,
          target_state: input.targetState,
          reason: input.reason,
          ...(input.signature ? { signature: input.signature } : {}),
        }),
      },
    );
    return unwrapJson<JobResponse>(res);
  }

  async history(id: string): Promise<EventLogEntry[]> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/jobs/${encodeURIComponent(id)}/history?${qs}`,
      ),
    );
    return unwrapJson<EventLogEntry[]>(res);
  }

  /** Payload-snapshot audit ledger. Returns
   *  oldest-first so consumers can render in chronological order. */
  async audit(id: string): Promise<FsmAuditLogEntry[]> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/jobs/${encodeURIComponent(id)}/audit?${qs}`,
      ),
    );
    return unwrapJson<FsmAuditLogEntry[]>(res);
  }
}
