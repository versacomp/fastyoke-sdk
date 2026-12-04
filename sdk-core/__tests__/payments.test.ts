import { describe, it, expect, vi } from 'vitest';
import { PaymentsClient } from '../src/client/payments';
import type { ClientConfig } from '../src/client/core';
const cfg = (fetcher: ClientConfig['fetcher']): ClientConfig => ({ tenantId: 't1', fetcher });

describe('PaymentsClient', () => {
  it('config() GETs /payments/config with entity + tenant', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ source_kind: 'order' }), { status: 200 }));
    await new PaymentsClient(cfg(fetcher)).config('order');
    const url = fetcher.mock.calls[0]?.[0] as string;
    expect(url).toContain('/api/v1/tenant/payments/config');
    expect(url).toContain('entity=order');
    expect(url).toContain('tenant_id=t1');
  });
  it('record() POSTs snake_case body', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ amount_paid: 100, paid: true, balance_due: 0, customer_activated: false }), { status: 200 }));
    await new PaymentsClient(cfg(fetcher)).record({ orderId: 'o1', amount: 100, method: 'cash' });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/v1/tenant/payments/record');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ order_id: 'o1', amount: 100, method: 'cash' });
  });
  it('record() sends source_kind only for a non-order source', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ amount_paid: 50, paid: false, balance_due: 25, customer_activated: false }), { status: 200 }));
    await new PaymentsClient(cfg(fetcher)).record({ orderId: 'm1', amount: 50, method: 'check', sourceKind: 'payment_milestone' });
    const [, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ order_id: 'm1', amount: 50, method: 'check', source_kind: 'payment_milestone' });
  });
  it('history() adds source_kind only for a non-order source', async () => {
    const fetcher = vi.fn(async () => new Response('[]', { status: 200 }));
    const client = new PaymentsClient(cfg(fetcher));
    await client.history('o1');
    expect(fetcher.mock.calls[0]?.[0] as string).not.toContain('source_kind');
    await client.history('m1', 'payment_milestone');
    expect(fetcher.mock.calls[1]?.[0] as string).toContain('source_kind=payment_milestone');
  });
});
