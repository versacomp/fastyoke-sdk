import { apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';

export interface PaymentConfigDto { source_kind: string }
export interface PaymentDto { id: string; method: string; amount: number; status: string; created_at: string }
/**
 * `orderId` is the record paid against. `sourceKind` selects the ledger
 * source: `order` (CRM, the default) or `payment_milestone` (Client Flow).
 */
export interface RecordPaymentInput { orderId: string; amount: number; method: string; sourceKind?: string }
export interface RecordResult { amount_paid: number; paid: boolean; balance_due: number; customer_activated: boolean }

export class PaymentsClient {
  constructor(private readonly cfg: ClientConfig) {}
  async config(entity: string): Promise<PaymentConfigDto | null> {
    const qs = buildQuery(this.cfg, { entity });
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/payments/config?${qs}`));
    return unwrapJson<PaymentConfigDto | null>(res);
  }
  async history(orderId: string, sourceKind?: string): Promise<PaymentDto[]> {
    const params: Record<string, string> = { order_id: orderId };
    if (sourceKind && sourceKind !== 'order') params.source_kind = sourceKind;
    const qs = buildQuery(this.cfg, params);
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/payments/history?${qs}`));
    return unwrapJson<PaymentDto[]>(res);
  }
  async record(input: RecordPaymentInput): Promise<RecordResult> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/payments/record`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: input.orderId,
        amount: input.amount,
        method: input.method,
        ...(input.sourceKind && input.sourceKind !== 'order' ? { source_kind: input.sourceKind } : {}),
      }),
    });
    return unwrapJson<RecordResult>(res);
  }
}
