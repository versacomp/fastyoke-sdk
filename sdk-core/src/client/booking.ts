import { apiUrl, buildQuery, unwrapJson, type ClientConfig, type Fetcher } from './core';

// ---- Wire types (mirror backend/src/reservations/*) ----
export interface PublicResource {
  id: string;
  name: string;
  resource_type: string;
  capacity: number;
  granularity: string;
  price: unknown;
}
export interface BookingView {
  reservation_record_id: string;
  start_ts: number;
  end_ts: number;
  quantity: number;
}
export interface ResourceAvailability {
  resource_id: string;
  resource_name: string;
  capacity: number;
  granularity: string;
  bookings: BookingView[];
}
export interface PublicReserveInput {
  resourceId: string;
  customerName: string;
  customerEmail?: string;
  start: string;
  end: string;
  quantity: number;
  partySize?: number;
  notes?: string;
}
export interface PublicReserveOutcome {
  reservation_record_id: string;
  state: string;
  manage_token: string;
  deposit_required: boolean;
  deposit_amount: number;
}
export interface ManageView {
  reservation_record_id: string;
  state: string | null;
  reservation: unknown;
}
export interface AvailabilityQuery {
  from: string;
  to: string;
  resourceId?: string;
}
export interface ReserveInput {
  resourceId: string;
  customerId?: string;
  customerName?: string;
  start: string;
  end: string;
  quantity: number;
  partySize?: number;
  notes?: string;
  source?: string;
}
export interface ReserveOutcome {
  reservation_record_id: string;
  job_id: string;
  state: string;
  deposit_required: boolean;
  deposit_amount: number;
  deposit_status: string;
}
export interface PortalTokenOutcome {
  token: string;
}
export interface MarkDepositPaidOutcome {
  reservation_record_id: string;
  state: string;
  deposit_status: string;
}

/** Config for the public, token-gated booking surface (no tenant / bearer). */
export interface PublicBookingConfig {
  fetcher: Fetcher;
  baseUrl?: string;
}

/**
 * The public, unauthenticated, token-gated booking surface
 * (`/api/v1/public/booking/*`). Every method takes a portal or manage token;
 * there is no tenant scoping — the token resolves the tenant server-side.
 */
export class PublicBookingClient {
  constructor(private readonly cfg: PublicBookingConfig) {}

  private url(path: string): string {
    return `${this.cfg.baseUrl ?? ''}${path}`;
  }

  async listResources(portalToken: string): Promise<PublicResource[]> {
    const res = await this.cfg.fetcher(this.url(`/api/v1/public/booking/${encodeURIComponent(portalToken)}/resources`));
    return unwrapJson<PublicResource[]>(res);
  }

  async getAvailability(portalToken: string, q: AvailabilityQuery): Promise<ResourceAvailability[]> {
    const params = new URLSearchParams({ from: q.from, to: q.to });
    if (q.resourceId) params.set('resource_id', q.resourceId);
    const res = await this.cfg.fetcher(
      this.url(`/api/v1/public/booking/${encodeURIComponent(portalToken)}/availability?${params.toString()}`),
    );
    return unwrapJson<ResourceAvailability[]>(res);
  }

  async reserve(portalToken: string, input: PublicReserveInput): Promise<PublicReserveOutcome> {
    const body: Record<string, unknown> = {
      resource_id: input.resourceId,
      customer_name: input.customerName,
      start: input.start,
      end: input.end,
      quantity: input.quantity,
    };
    if (input.customerEmail) body.customer_email = input.customerEmail;
    if (input.partySize != null) body.party_size = input.partySize;
    if (input.notes) body.notes = input.notes;
    const res = await this.cfg.fetcher(this.url(`/api/v1/public/booking/${encodeURIComponent(portalToken)}/reserve`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return unwrapJson<PublicReserveOutcome>(res);
  }

  async getManage(manageToken: string): Promise<ManageView> {
    const res = await this.cfg.fetcher(this.url(`/api/v1/public/booking/manage/${encodeURIComponent(manageToken)}`));
    return unwrapJson<ManageView>(res);
  }

  async cancel(manageToken: string): Promise<{ cancelled: boolean }> {
    const res = await this.cfg.fetcher(
      this.url(`/api/v1/public/booking/manage/${encodeURIComponent(manageToken)}/cancel`),
      { method: 'POST' },
    );
    return unwrapJson<{ cancelled: boolean }>(res);
  }
}

/**
 * The authenticated operator surface (`/api/v1/tenant/reservations/*`). The
 * bearer/tenant credential is supplied by the host-injected `ClientConfig.fetcher`;
 * requests are tenant-scoped via `buildQuery` / the request body.
 */
export class BookingClient {
  constructor(private readonly cfg: ClientConfig) {}

  async availability(q: AvailabilityQuery): Promise<ResourceAvailability[]> {
    const qs = buildQuery(this.cfg, { from: q.from, to: q.to, resource_id: q.resourceId });
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/reservations/availability?${qs}`));
    return unwrapJson<ResourceAvailability[]>(res);
  }

  async book(input: ReserveInput): Promise<ReserveOutcome> {
    const body: Record<string, unknown> = {
      tenant_id: this.cfg.tenantId,
      resource_id: input.resourceId,
      start: input.start,
      end: input.end,
      quantity: input.quantity,
    };
    if (input.customerId) body.customer_id = input.customerId;
    if (input.customerName) body.customer_name = input.customerName;
    if (input.partySize != null) body.party_size = input.partySize;
    if (input.notes) body.notes = input.notes;
    if (input.source) body.source = input.source;
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/reservations/book`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return unwrapJson<ReserveOutcome>(res);
  }

  async rebuildIndex(): Promise<{ rows: number }> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/reservations/rebuild-index`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant_id: this.cfg.tenantId }),
    });
    return unwrapJson<{ rows: number }>(res);
  }

  async mintPortalToken(): Promise<PortalTokenOutcome> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/reservations/portal-token`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant_id: this.cfg.tenantId }),
    });
    return unwrapJson<PortalTokenOutcome>(res);
  }

  async markDepositPaid(reservationRecordId: string): Promise<MarkDepositPaidOutcome> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/reservations/mark-deposit-paid`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant_id: this.cfg.tenantId, reservation_record_id: reservationRecordId }),
    });
    return unwrapJson<MarkDepositPaidOutcome>(res);
  }
}
