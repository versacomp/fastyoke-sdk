// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FastYoke } from '../index';
import { makeMockFetcher } from '../../sdk-core/__tests__/helpers';

/**
 * Shared env-var harness. Vitest doesn't snapshot process.env
 * between tests, so each test that mutates the env restores it
 * via beforeEach/afterEach.
 */
const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  // Hard reset — strip any FASTYOKE_* vars left from the host
  // shell so tests run against a known-empty baseline.
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('FASTYOKE_')) {
      delete process.env[key];
    }
  }
});

afterEach(() => {
  // Restore the original env so we don't leak state across files.
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('FASTYOKE_')) {
      delete process.env[key];
    }
  }
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) {
    if (k.startsWith('FASTYOKE_') && v !== undefined) {
      process.env[k] = v;
    }
  }
});

describe('FastYoke construction', () => {
  it('reads env vars (FASTYOKE_API_KEY / TENANT_ID / API_BASE) by default', () => {
    process.env.FASTYOKE_API_KEY = 'fy_pat_envkey';
    process.env.FASTYOKE_TENANT_ID = 'tenant-from-env';
    process.env.FASTYOKE_API_BASE = 'https://platform.test';
    const yoke = new FastYoke();
    expect(yoke.tenantId).toBe('tenant-from-env');
    expect(yoke.baseUrl).toBe('https://platform.test');
  });

  it('explicit options override env vars', () => {
    process.env.FASTYOKE_API_KEY = 'fy_pat_envkey';
    process.env.FASTYOKE_TENANT_ID = 'tenant-from-env';
    const yoke = new FastYoke({
      apiKey: 'fy_pat_explicit',
      tenantId: 'tenant-explicit',
      baseUrl: 'https://override.test',
    });
    expect(yoke.tenantId).toBe('tenant-explicit');
    expect(yoke.baseUrl).toBe('https://override.test');
  });

  it('throws at construction when FASTYOKE_API_KEY is missing', () => {
    process.env.FASTYOKE_TENANT_ID = 'tenant-x';
    expect(() => new FastYoke()).toThrow(/FASTYOKE_API_KEY/);
  });

  it('throws at construction when FASTYOKE_TENANT_ID is missing', () => {
    process.env.FASTYOKE_API_KEY = 'fy_pat_x';
    expect(() => new FastYoke()).toThrow(/FASTYOKE_TENANT_ID/);
  });
});

describe('FastYoke method dispatch', () => {
  it('fsm(name).list() forwards to JobsClient with tenant_id query', async () => {
    const mock = makeMockFetcher([{ json: [] }]);
    const yoke = new FastYoke({
      apiKey: 'fy_pat_test',
      tenantId: 'tenant-disp',
      baseUrl: 'https://platform.test',
      fetcher: mock.fetcher,
    });
    await yoke.fsm('orders').list();
    expect(mock.requests).toHaveLength(1);
    expect(mock.requests[0].url).toContain('/api/v1/tenant/jobs');
    expect(mock.requests[0].url).toContain('tenant_id=tenant-disp');
    expect(mock.requests[0].method).toBe('GET');
  });

  it('entities(name).list() passes the entity_name through', async () => {
    const mock = makeMockFetcher([{ json: { records: [], total: 0 } }]);
    const yoke = new FastYoke({
      apiKey: 'fy_pat_test',
      tenantId: 'tenant-ent',
      baseUrl: 'https://platform.test',
      fetcher: mock.fetcher,
    });
    await yoke.entities('customers').list();
    expect(mock.requests[0].url).toContain('/customers');
    expect(mock.requests[0].url).toContain('tenant_id=tenant-ent');
  });

  it('publicLink hits /tenant/public/links with the supplied jobId', async () => {
    const mock = makeMockFetcher([{ json: { token: 'tok-xyz', expires_at: '2027-01-01T00:00:00Z' } }]);
    const yoke = new FastYoke({
      apiKey: 'fy_pat_test',
      tenantId: 'tenant-pl',
      baseUrl: 'https://platform.test',
      fetcher: mock.fetcher,
    });
    const result = await yoke.publicLink({ jobId: 'job-abc', ttlSec: 3600 });
    expect(result.token).toBe('tok-xyz');
    expect(mock.requests[0].url).toContain('/api/v1/tenant/public/links');
    expect(mock.requests[0].method).toBe('POST');
    expect((mock.requests[0].body as { job_id: string }).job_id).toBe('job-abc');
    expect((mock.requests[0].body as { ttl_seconds: number }).ttl_seconds).toBe(3600);
  });
});

describe('peer-dep version constraint', () => {
  it('package.json declares @fastyoke/sdk peer-dep with caret range', async () => {
    // Vitest runs in node — read the file straight off disk.
    const fs = await import('node:fs/promises');
    const url = await import('node:url');
    const pathPkg = url.fileURLToPath(new URL('../package.json', import.meta.url));
    const raw = await fs.readFile(pathPkg, 'utf8');
    const pkg = JSON.parse(raw) as {
      peerDependencies?: Record<string, string>;
    };
    const range = pkg.peerDependencies?.['@fastyoke/sdk'];
    expect(range).toBeDefined();
    // Caret = forward-compatible patch / minor; locked decision
    // for 33.4.
    expect(range).toMatch(/^\^/);
  });
});
