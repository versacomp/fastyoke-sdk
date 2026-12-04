/**
 * Auth middleware — exercised against a real Fastify instance with
 * an in-memory listen() (no port, no network). The two routes wired
 * here cover the matrix:
 *   - /admin-only — requires `entities.delete` (admin-only scope)
 *   - /read-only  — requires `entities.read` (every role)
 *   - /open       — no scope gate; just auth
 */
import Fastify, { type FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mintToken } from '../jwt';
import { authPreHandler, isPublicPath, requireScope } from '../middleware';
import { SCOPES, type Role } from '../scopes';

let app: FastifyInstance;
let key: Buffer;

beforeEach(async () => {
  key = randomBytes(32);
  app = Fastify({ logger: false });
  // Mount the auth pre-handler once at the app level — every
  // request runs it. The per-route requireScope hooks layer on top.
  app.addHook('preHandler', authPreHandler(key));

  app.get(
    '/admin-only',
    { preHandler: requireScope(SCOPES.ENTITIES_DELETE) },
    async (req) => ({ ok: true, role: req.user?.role }),
  );
  app.get(
    '/read-only',
    { preHandler: requireScope(SCOPES.ENTITIES_READ) },
    async (req) => ({ ok: true, role: req.user?.role }),
  );
  app.get('/open', async (req) => ({ ok: true, role: req.user?.role }));
  app.get('/api/v1/public/forms/:token', async () => ({ ok: true }));

  await app.ready();
});

afterEach(async () => {
  await app.close();
});

async function authedGet(path: string, role: Role | null): Promise<{
  statusCode: number;
  body: unknown;
}> {
  const headers: Record<string, string> = {};
  if (role !== null) {
    const token = await mintToken(key, { userId: `user-${role}`, role });
    headers['authorization'] = `Bearer ${token}`;
  }
  const res = await app.inject({ method: 'GET', url: path, headers });
  return {
    statusCode: res.statusCode,
    body: res.json() as unknown,
  };
}

describe('auth middleware', () => {
  describe('authPreHandler', () => {
    it('401s when the Authorization header is missing', async () => {
      const { statusCode, body } = await authedGet('/open', null);
      expect(statusCode).toBe(401);
      expect(body).toMatchObject({ error: expect.stringMatching(/Authorization/) });
    });

    it('401s when the Authorization header is malformed', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/open',
        headers: { authorization: 'NotBearer abc' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('401s when the bearer token is empty', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/open',
        headers: { authorization: 'Bearer ' },
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ error: expect.stringMatching(/empty/) });
    });

    it('401s when the token is signed with a different key', async () => {
      const otherKey = randomBytes(32);
      const token = await mintToken(otherKey, { userId: 'u', role: 'admin' });
      const res = await app.inject({
        method: 'GET',
        url: '/open',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(401);
    });

    it('attaches the decoded claims as request.user on success', async () => {
      const { statusCode, body } = await authedGet('/open', 'admin');
      expect(statusCode).toBe(200);
      expect(body).toMatchObject({ ok: true, role: 'admin' });
    });

    it('skips auth entirely for a public-forms path — no Authorization header needed', async () => {
      const { statusCode, body } = await authedGet('/api/v1/public/forms/abc', null);
      expect(statusCode).toBe(200);
      expect(body).toMatchObject({ ok: true });
    });
  });

  describe('isPublicPath', () => {
    it('is true for a public-forms path', () => {
      expect(isPublicPath('GET', '/api/v1/public/forms/abc')).toBe(true);
      expect(isPublicPath('POST', '/api/v1/public/forms/abc/submit')).toBe(true);
      // Query strings shouldn't defeat the anchor.
      expect(isPublicPath('GET', '/api/v1/public/forms/abc?x=1')).toBe(true);
    });

    it('is false for a tenant-scoped path', () => {
      expect(isPublicPath('GET', '/api/v1/tenant/entities/x')).toBe(false);
    });

    it('is false for a path merely prefixed with /api/v1/public without /forms/', () => {
      expect(isPublicPath('GET', '/api/v1/public/other')).toBe(false);
    });
  });

  describe('requireScope', () => {
    it('403s when the role lacks the scope', async () => {
      const { statusCode, body } = await authedGet('/admin-only', 'viewer');
      expect(statusCode).toBe(403);
      expect(body).toMatchObject({
        error: expect.stringMatching(/role 'viewer' lacks scope 'entities\.delete'/),
      });
    });

    it('200s when the role has the scope', async () => {
      const { statusCode } = await authedGet('/read-only', 'viewer');
      expect(statusCode).toBe(200);
    });

    it('admin passes every gate', async () => {
      expect((await authedGet('/admin-only', 'admin')).statusCode).toBe(200);
      expect((await authedGet('/read-only', 'admin')).statusCode).toBe(200);
      expect((await authedGet('/open', 'admin')).statusCode).toBe(200);
    });

    it('editor passes entities.delete in M1 — the prefix wildcard is broad', async () => {
      // M1 doesn't differentiate entities.write from entities.delete
      // for editor. This test pins that behaviour so a future
      // narrowing requires updating both the map and the test.
      expect((await authedGet('/admin-only', 'editor')).statusCode).toBe(200);
    });
  });
});
