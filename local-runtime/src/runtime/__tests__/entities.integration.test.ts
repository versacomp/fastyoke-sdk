/**
 * Sidecar + entities CRUD — end-to-end via `app.inject()`. Same
 * code path as a real HTTP request: auth pre-handler, RBAC gate,
 * SQLite write, response shape.
 */
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mintToken } from '../auth/jwt';
import type { Role } from '../auth/scopes';
import { openDb } from '../db/open';
import { applySeed } from '../db/seed';
import { createServer } from '../server';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';

let app: FastifyInstance;
let db: Database.Database;
let key: Buffer;

beforeEach(async () => {
  db = openDb({ path: ':memory:', noWal: true });
  applySeed(db, {
    tenant: { id: 'local', name: 'Local' },
    users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
    entity_kinds: [
      { name: 'customer', schema: { fields: [{ key: 'name', type: 'string' }] } },
    ],
    entity_records: {
      customer: [
        { id: 'cust_acme', data_payload: { name: 'Acme', tier: 'pro' } },
        { id: 'cust_pied', data_payload: { name: 'Pied Piper' } },
      ],
    },
  });
  key = randomBytes(32);
  app = await createServer({ db, key });
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function asRole(role: Role): Promise<string> {
  return await mintToken(key, { userId: `user-${role}`, role });
}

async function authedRequest(opts: {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  url: string;
  role: Role;
  payload?: unknown;
}): Promise<{ statusCode: number; body: unknown }> {
  const token = await asRole(opts.role);
  const res = await app.inject({
    method: opts.method,
    url: opts.url,
    headers: { authorization: `Bearer ${token}` },
    payload: opts.payload,
  });
  return { statusCode: res.statusCode, body: res.json() as unknown };
}

describe('GET /api/v1/tenant/entities/:kind', () => {
  it('returns all seeded customers with the {rows, total} shape', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer',
      role: 'admin',
    });
    expect(statusCode).toBe(200);
    expect(body).toMatchObject({ total: 2 });
    const rows = (body as { rows: Array<{ id: string }> }).rows;
    expect(rows.map((r) => r.id).sort()).toEqual(['cust_acme', 'cust_pied']);
  });

  it('respects limit + offset paging', async () => {
    const { body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer?limit=1&offset=0',
      role: 'admin',
    });
    expect((body as { rows: unknown[] }).rows.length).toBe(1);
    expect((body as { total: number }).total).toBe(2);
  });

  it('404s on an unknown kind', async () => {
    const { statusCode } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/ghost',
      role: 'admin',
    });
    expect(statusCode).toBe(404);
  });

  it('viewer can read', async () => {
    const { statusCode } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer',
      role: 'viewer',
    });
    expect(statusCode).toBe(200);
  });

  it('401s without a token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer',
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /api/v1/tenant/entities/:kind/:id', () => {
  it('returns a single record with parsed data_payload', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'admin',
    });
    expect(statusCode).toBe(200);
    expect(body).toMatchObject({
      id: 'cust_acme',
      entity_name: 'customer',
      data_payload: { name: 'Acme', tier: 'pro' },
    });
  });

  it('404s on an unknown id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer/missing',
      role: 'admin',
    });
    expect(statusCode).toBe(404);
    expect(body).toMatchObject({ error: 'not_found' });
  });
});

describe('POST /api/v1/tenant/entities/:kind', () => {
  it('creates a record with a client-supplied id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/entities/customer',
      role: 'admin',
      payload: { id: 'cust_new', data_payload: { name: 'New Co' } },
    });
    expect(statusCode).toBe(201);
    expect(body).toMatchObject({
      id: 'cust_new',
      entity_name: 'customer',
      data_payload: { name: 'New Co' },
    });
  });

  it('mints an id when the client does not supply one', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/entities/customer',
      role: 'admin',
      payload: { data_payload: { name: 'Mint' } },
    });
    expect(statusCode).toBe(201);
    expect((body as { id: string }).id).toMatch(/^ent-[0-9a-f-]{36}$/);
  });

  it('409s on a duplicate id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/entities/customer',
      role: 'admin',
      payload: { id: 'cust_acme', data_payload: { name: 'Conflict' } },
    });
    expect(statusCode).toBe(409);
    expect(body).toMatchObject({ error: 'id_conflict' });
  });

  it('400s on a body missing data_payload', async () => {
    const { statusCode } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/entities/customer',
      role: 'admin',
      payload: { id: 'oops' },
    });
    expect(statusCode).toBe(400);
  });

  it('viewer cannot write — 403', async () => {
    const { statusCode } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/entities/customer',
      role: 'viewer',
      payload: { id: 'cust_v', data_payload: {} },
    });
    expect(statusCode).toBe(403);
  });
});

describe('PATCH /api/v1/tenant/entities/:kind/:id', () => {
  it('updates data_payload and bumps updated_at', async () => {
    const before = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'admin',
    });
    // Ensure measurable clock motion across the millisecond
    // boundary before re-reading updated_at — strftime() rounds
    // to ms in SQLite.
    await new Promise((r) => setTimeout(r, 5));
    const { statusCode, body } = await authedRequest({
      method: 'PATCH',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'admin',
      payload: { data_payload: { name: 'Acme Renamed' } },
    });
    expect(statusCode).toBe(200);
    expect((body as { data_payload: { name: string } }).data_payload.name).toBe('Acme Renamed');
    const beforeUpdated = (before.body as { updated_at: string }).updated_at;
    const afterUpdated = (body as { updated_at: string }).updated_at;
    expect(afterUpdated.localeCompare(beforeUpdated)).toBeGreaterThan(0);
  });

  it('404s on an unknown id', async () => {
    const { statusCode } = await authedRequest({
      method: 'PATCH',
      url: '/api/v1/tenant/entities/customer/missing',
      role: 'admin',
      payload: { data_payload: { name: 'x' } },
    });
    expect(statusCode).toBe(404);
  });

  it('viewer cannot patch', async () => {
    const { statusCode } = await authedRequest({
      method: 'PATCH',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'viewer',
      payload: { data_payload: {} },
    });
    expect(statusCode).toBe(403);
  });
});

describe('DELETE /api/v1/tenant/entities/:kind/:id', () => {
  it('removes the record', async () => {
    const del = await authedRequest({
      method: 'DELETE',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'admin',
    });
    expect(del.statusCode).toBe(200);
    expect(del.body).toEqual({ deleted: true });

    const get = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'admin',
    });
    expect(get.statusCode).toBe(404);
  });

  it('404s on an unknown id', async () => {
    const { statusCode } = await authedRequest({
      method: 'DELETE',
      url: '/api/v1/tenant/entities/customer/missing',
      role: 'admin',
    });
    expect(statusCode).toBe(404);
  });

  it('editor can delete — M1 prefix wildcard is broad', async () => {
    // Pins the M1 RBAC behaviour explicitly. M2 may revisit.
    const { statusCode } = await authedRequest({
      method: 'DELETE',
      url: '/api/v1/tenant/entities/customer/cust_pied',
      role: 'editor',
    });
    expect(statusCode).toBe(200);
  });

  it('viewer cannot delete', async () => {
    const { statusCode } = await authedRequest({
      method: 'DELETE',
      url: '/api/v1/tenant/entities/customer/cust_acme',
      role: 'viewer',
    });
    expect(statusCode).toBe(403);
  });
});

describe('GET /api/v1/me/permissions', () => {
  it('returns the scope list for the requesting role', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/me/permissions',
      role: 'viewer',
    });
    expect(statusCode).toBe(200);
    expect(body).toMatchObject({
      user_id: 'user-viewer',
      role: 'viewer',
    });
    const perms = (body as { permissions: string[] }).permissions;
    expect(perms).toContain('entities.read');
    expect(perms).not.toContain('entities.write');
  });

  it('401s without a token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/me/permissions',
    });
    expect(res.statusCode).toBe(401);
  });
});
