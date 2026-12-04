// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { ApiError } from '../src/client/core';
import { TenantYokesClient, yokeErrorMessage } from '../src/client/tenant_yokes';
import { makeMockFetcher } from './helpers';

const BASE = 'https://hub.test';
const PREFIX = `${BASE}/api/v1/tenant/marketplace/tenant-yokes`;

function client(fetcher: ReturnType<typeof makeMockFetcher>['fetcher']) {
  return new TenantYokesClient({ fetcher, baseUrl: BASE });
}

const DOC = { meta: { slug: 'tasks' }, boards: [] };
const SUMMARY = { apps_inserted: 1, pages_inserted: 0, schemas_inserted: 1, revision: 1, findings: [] };

describe('TenantYokesClient URLs', () => {
  it('never sends a tenant_id query parameter — the hub reads it from the claims', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: { yoke_doc: DOC, source: null } }]);
    await client(fetcher).get('tasks');
    expect(requests[0].url).toBe(`${PREFIX}/tasks`);
    expect(requests[0].url).not.toContain('tenant_id');
  });

  it('trims a trailing slash off the base so the operator can paste either form', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: SUMMARY }]);
    await new TenantYokesClient({ fetcher, baseUrl: 'https://hub.test/' }).create(DOC);
    expect(requests[0].url).toBe(PREFIX);
  });

  it('URI-encodes the slug on every per-slug route', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { json: { yoke_doc: DOC } },
      { json: SUMMARY },
      { status: 204, text: '' },
      { json: { revisions: [] } },
      { json: { columns: [], rows: [] } },
    ]);
    const c = client(fetcher);
    await c.get('a/b');
    await c.update('a/b', DOC);
    await c.remove('a/b');
    await c.history('a/b');
    await c.query('a/b', { name: 'q' });
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      `GET ${PREFIX}/a%2Fb`,
      `PUT ${PREFIX}/a%2Fb`,
      `DELETE ${PREFIX}/a%2Fb`,
      `GET ${PREFIX}/a%2Fb/history`,
      `POST ${PREFIX}/a%2Fb/query`,
    ]);
  });

  it('defaults baseUrl to the current origin, like the other clients', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: { yoke_doc: DOC } }]);
    await new TenantYokesClient({ fetcher }).get('tasks');
    expect(requests[0].url).toBe('/api/v1/tenant/marketplace/tenant-yokes/tasks');
  });
});

describe('TenantYokesClient reads', () => {
  it('get() returns null on 404 — "not installed" is a value, not an error', async () => {
    const { fetcher } = makeMockFetcher([{ status: 404, json: { error: 'not found' } }]);
    expect(await client(fetcher).get('nope')).toBeNull();
  });

  it('get() keeps an absent source absent and a null source null', async () => {
    const { fetcher } = makeMockFetcher([
      { json: { yoke_doc: DOC, warnings: [] } },
      { json: { yoke_doc: DOC, source: null } },
      { json: { yoke_doc: DOC, source: 'app `tasks` "Tasks" {}' } },
    ]);
    const c = client(fetcher);
    expect((await c.get('a'))?.source).toBeUndefined();
    expect((await c.get('b'))?.source).toBeNull();
    expect((await c.get('c'))?.source).toBe('app `tasks` "Tasks" {}');
  });

  it('history() unwraps the { revisions } envelope', async () => {
    const { fetcher } = makeMockFetcher([
      { json: { revisions: [{ revision: 1, yoke_doc: DOC, created_at: 't', actor_user_id: null, source: null }] } },
    ]);
    const out = await client(fetcher).history('tasks');
    expect(out).toHaveLength(1);
    expect(out[0]!.revision).toBe(1);
  });

  it('query() sends the request verbatim and returns columns + rows', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: { columns: ['id'], rows: [['r1']] } }]);
    const out = await client(fetcher).query('tasks', { name: 'open', args: { n: 1 }, this: 'rec-1' });
    expect(requests[0].body).toEqual({ name: 'open', args: { n: 1 }, this: 'rec-1' });
    expect(out).toEqual({ columns: ['id'], rows: [['r1']] });
  });

  it('tolerates additive fields the published SDK has not caught up with', async () => {
    const { fetcher } = makeMockFetcher([{ json: { ...SUMMARY, a_new_counter: 7 } }]);
    const out = await client(fetcher).create(DOC);
    expect((out as Record<string, unknown>).a_new_counter).toBe(7);
  });
});

describe('TenantYokesClient.install', () => {
  it('POSTs a slug the tenant does not have', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { status: 404, json: { error: 'not found' } },
      { json: SUMMARY },
    ]);
    const out = await client(fetcher).install('tasks', DOC);
    expect(out.action).toBe('create');
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      `GET ${PREFIX}/tasks`,
      `POST ${PREFIX}`,
    ]);
  });

  it('PUTs a slug the tenant already has', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { json: { yoke_doc: DOC, source: null } },
      { json: { ...SUMMARY, revision: 2 } },
    ]);
    const out = await client(fetcher).install('tasks', DOC);
    expect(out.action).toBe('update');
    expect(out.summary.revision).toBe(2);
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      `GET ${PREFIX}/tasks`,
      `PUT ${PREFIX}/tasks`,
    ]);
  });

  it('does not write when the probe fails for a reason other than 404', async () => {
    const { fetcher, requests } = makeMockFetcher([{ status: 503, json: { error: 'unavailable' } }]);
    await expect(client(fetcher).install('tasks', DOC)).rejects.toThrow(/unavailable/);
    expect(requests).toHaveLength(1);
  });
});

describe('yokeErrorMessage', () => {
  it('prefers a lint finding over the generic error field', () => {
    expect(
      yokeErrorMessage(422, { error: 'ruleset', findings: [{ message: 'the hub said no' }] }),
    ).toBe('the hub said no');
  });

  it('falls back through message, then error, then a text body, then the status', () => {
    expect(yokeErrorMessage(400, { message: 'm', error: 'e' })).toBe('m');
    expect(yokeErrorMessage(400, { error: 'e' })).toBe('e');
    expect(yokeErrorMessage(502, 'upstream exploded')).toBe('upstream exploded');
    expect(yokeErrorMessage(500, null)).toBe('HTTP 500');
    expect(yokeErrorMessage(500, {})).toBe('HTTP 500');
  });

  it('ignores a findings entry whose message is not a string', () => {
    expect(yokeErrorMessage(422, { error: 'e', findings: [{ rule: 'x' }] })).toBe('e');
  });

  it('is what a thrown ApiError carries', async () => {
    const { fetcher } = makeMockFetcher([
      { status: 422, json: { error: 'ruleset', findings: [{ message: 'unbound argument' }] } },
    ]);
    await expect(client(fetcher).create(DOC)).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: 'unbound argument',
    });
    expect(ApiError).toBeDefined();
  });

  it('survives a non-JSON error body rather than throwing on the parse', async () => {
    const { fetcher } = makeMockFetcher([{ status: 502, text: '<html>bad gateway</html>' }]);
    await expect(client(fetcher).create(DOC)).rejects.toThrow(/bad gateway/);
  });
});
