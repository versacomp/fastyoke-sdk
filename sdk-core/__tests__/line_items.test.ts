import { describe, it, expect, vi } from 'vitest';
import { LineItemsClient } from '../src/client/line_items';
import type { ClientConfig } from '../src/client/core';
const cfg = (fetcher: ClientConfig['fetcher']): ClientConfig => ({ tenantId: 't1', fetcher });

describe('LineItemsClient', () => {
  it('config() GETs /line-items/config with entity + tenant', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(null), { status: 200 }));
    await new LineItemsClient(cfg(fetcher)).config('quote');
    const url = fetcher.mock.calls[0]?.[0] as string;
    expect(url).toContain('/api/v1/tenant/line-items/config');
    expect(url).toContain('entity=quote');
    expect(url).toContain('tenant_id=t1');
  });
  it('add() POSTs snake_case body', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ line_id: 'er1', amount: 10, parent_total: 10 }), { status: 200 }));
    await new LineItemsClient(cfg(fetcher)).add({ parentEntity: 'quote', parentId: 'q1', productId: 'p1', qty: 2, unitPrice: 5 });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/v1/tenant/line-items/add');
    expect(JSON.parse(init.body as string)).toEqual({ parent_entity: 'quote', parent_id: 'q1', product_id: 'p1', qty: 2, unit_price: 5 });
  });
});
