import { describe, it, expect, vi } from 'vitest';
import { ConversionsClient } from '../src/client/conversions';
import type { ClientConfig } from '../src/client/core';

function cfg(fetcher: ClientConfig['fetcher']): ClientConfig {
  return { tenantId: 't1', fetcher };
}

describe('ConversionsClient', () => {
  it('forEntity() GETs /conversions/for-entity with entity + tenant', async () => {
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ convert_actions: [], downstream_lists: [], upstream_refs: [] }), { status: 200 }));
    const c = new ConversionsClient(cfg(fetcher));
    await c.forEntity('lead');
    const url = (fetcher.mock.calls[0]?.[0] as string) ?? '';
    expect(url).toContain('/api/v1/tenant/conversions/for-entity');
    expect(url).toContain('entity=lead');
    expect(url).toContain('tenant_id=t1');
  });

  it('convert() POSTs source_id + fields to /conversions/:key', async () => {
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ target_record_id: 'er1', target_job_id: 'j1' }), { status: 200 }));
    const c = new ConversionsClient(cfg(fetcher));
    const out = await c.convert('lead-to-opportunity', { sourceId: 'lead1', fields: { amount: 5000 } });
    expect(out).toEqual({ target_record_id: 'er1', target_job_id: 'j1' });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/v1/tenant/conversions/lead-to-opportunity');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ source_id: 'lead1', fields: { amount: 5000 } });
  });
});
