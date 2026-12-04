import { describe, expect, it, vi } from 'vitest';
import { ImportClient } from '../src/client/schemas_import';
import type { ClientConfig } from '../src/client/core';

function makeConfig(fetcher: ReturnType<typeof vi.fn>): ClientConfig {
  return {
    baseUrl: 'http://x',
    tenantId: 'tenant-a',
    projectId: null,
    fetcher: fetcher as unknown as ClientConfig['fetcher'],
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('ImportClient.preview', () => {
  it('POSTs the envelope to /api/v1/tenant/schemas/import/dry-run', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({ items: [], ok: true }),
    );
    const client = new ImportClient(makeConfig(fetcher));
    const res = await client.preview({ envelope: { transitions: [] } });

    expect(res.ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain('/api/v1/tenant/schemas/import/dry-run');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      envelope: { transitions: [] },
    });
  });

  it('parses preview response through zod and rejects malformed bodies', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ bogus: true }));
    const client = new ImportClient(makeConfig(fetcher));
    await expect(client.preview({ envelope: {} })).rejects.toThrow(/preview response/i);
  });
});

describe('ImportClient.commit', () => {
  it('POSTs to /api/v1/tenant/schemas/import and returns the imported list', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({ imported: [{ index: 0, id: 'abc', name: 'x', version: 1 }] }),
    );
    const client = new ImportClient(makeConfig(fetcher));
    const res = await client.commit({ envelope: { transitions: [] } });

    expect(res.imported).toHaveLength(1);
    expect(res.imported[0].name).toBe('x');
    expect(String(fetcher.mock.calls[0][0])).toContain('/api/v1/tenant/schemas/import');
  });

  it('threads project_id when supplied', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ imported: [] }));
    const client = new ImportClient(makeConfig(fetcher));
    await client.commit({ envelope: { transitions: [] }, projectId: 'proj-1' });
    const [, init] = fetcher.mock.calls[0];
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      project_id: 'proj-1',
      envelope: { transitions: [] },
    });
  });
});
