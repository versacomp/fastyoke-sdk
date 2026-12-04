/**
 * Jobs route — read handlers (list/get/create/history/audit) via
 * `app.inject()`. Same shape as `entities.integration.test.ts`: real
 * auth pre-handler, real RBAC gate, real SQLite. Response bodies are
 * additionally validated against the sdk-core zod schemas so a
 * field-name/type drift between the sidecar and the published SDK
 * types fails loudly here rather than downstream in a consuming app.
 */
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type Database from 'better-sqlite3';

import { mintToken } from '../../auth/jwt';
import { authPreHandler } from '../../auth/middleware';
import type { Role } from '../../auth/scopes';
import { openDb } from '../../db/open';
import { applySeed } from '../../db/seed';
import { RealtimeBus } from '../../realtime/bus';
import jobsRoutes from '../jobs';

import {
  EventLogEntryZ,
  FsmAuditLogEntryZ,
  JobResponseZ,
} from '../../../../../sdk-core/src/types/common';

let app: FastifyInstance;
let db: Database.Database;
let key: Buffer;

const SCHEMA_JSON = {
  initial_state: 'draft',
  transitions: [
    { event: 'submit', from: 'draft', to: 'review' },
    { event: 'approve', from: 'review', to: 'approved' },
  ],
};

beforeEach(async () => {
  db = openDb({ path: ':memory:', noWal: true });
  applySeed(db, {
    tenant: { id: 'local', name: 'Local' },
    users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
    entity_kinds: [
      { name: 'order', schema: { fields: [{ key: 'name', type: 'string' }] } },
    ],
    entity_records: {
      order: [{ id: 'ord_1', data_payload: { name: 'Order 1' } }],
    },
    fsm_schemas: [
      { id: 'sch-order', name: 'Order Workflow', entity_name: 'order', schema_json: SCHEMA_JSON },
    ],
  });
  key = randomBytes(32);

  // Minimal Fastify app mounting only `authPreHandler` + `jobsRoutes`,
  // mirroring `entities.integration.test.ts`'s isolation approach.
  // `createServer` doesn't register jobs routes yet (that lands in a
  // later step), so the plugin is exercised standalone here.
  app = Fastify({ logger: false });
  app.setErrorHandler(async (err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const path = first?.path?.join('.') ?? '';
      const msg = first?.message ?? 'invalid_request';
      return reply.code(400).send({ error: path ? `${path}: ${msg}` : msg });
    }
    const statusCode =
      typeof (err as FastifyError).statusCode === 'number' ? (err as FastifyError).statusCode! : 500;
    return reply.code(statusCode).send({ error: err.message || 'internal_error' });
  });
  app.addHook('preHandler', authPreHandler(key));
  await app.register(jobsRoutes, { db, bus: new RealtimeBus() });
  await app.ready();
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function asRole(role: Role): Promise<string> {
  return await mintToken(key, { userId: `user-${role}`, role });
}

async function authedRequest(opts: {
  method: 'GET' | 'POST';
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

describe('POST /api/v1/tenant/jobs', () => {
  it('creates a job at the schema initial_state', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      role: 'admin',
      payload: { tenant_id: 'local', schema_id: 'sch-order', context_record_id: 'ord_1' },
    });
    expect(statusCode).toBe(201);
    const job = JobResponseZ.parse(body);
    expect(job.current_state).toBe('draft');
    expect(job.schema_id).toBe('sch-order');
    expect(job.tenant_id).toBe('local');
    expect(job.context_record_id).toBe('ord_1');
    expect(job.generated_tokens).toEqual([]);
    expect(job.id).toMatch(/^job-/);
  });

  it('404s with schema_not_found on an unknown schema_id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      role: 'admin',
      payload: { tenant_id: 'local', schema_id: 'ghost' },
    });
    expect(statusCode).toBe(404);
    expect(body).toMatchObject({ code: 'schema_not_found' });
  });

  it('viewer cannot create — 403', async () => {
    const { statusCode } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      role: 'viewer',
      payload: { tenant_id: 'local', schema_id: 'sch-order' },
    });
    expect(statusCode).toBe(403);
  });

  it('401s without a token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      payload: { tenant_id: 'local', schema_id: 'sch-order' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /api/v1/tenant/jobs', () => {
  it('lists jobs for the tenant, validated against JobResponseZ', async () => {
    await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      role: 'admin',
      payload: { tenant_id: 'local', schema_id: 'sch-order' },
    });
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/jobs?tenant_id=local&schema_id=sch-order',
      role: 'admin',
    });
    expect(statusCode).toBe(200);
    const jobs = JobResponseZ.array().parse(body);
    expect(jobs.length).toBe(1);
    expect(jobs[0]!.schema_name).toBe('Order Workflow');
  });

  it('returns an empty array when nothing matches', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/jobs?tenant_id=local',
      role: 'admin',
    });
    expect(statusCode).toBe(200);
    expect(body).toEqual([]);
  });

  it('viewer can list', async () => {
    const { statusCode } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/jobs?tenant_id=local',
      role: 'viewer',
    });
    expect(statusCode).toBe(200);
  });
});

describe('GET /api/v1/tenant/jobs/:id', () => {
  it('returns the job, validated against JobResponseZ', async () => {
    const created = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      role: 'admin',
      payload: { tenant_id: 'local', schema_id: 'sch-order' },
    });
    const id = (created.body as { id: string }).id;

    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: `/api/v1/tenant/jobs/${id}?tenant_id=local`,
      role: 'admin',
    });
    expect(statusCode).toBe(200);
    const job = JobResponseZ.parse(body);
    expect(job.id).toBe(id);
  });

  it('404s on an unknown id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/jobs/job-missing?tenant_id=local',
      role: 'admin',
    });
    expect(statusCode).toBe(404);
    expect(body).toMatchObject({ error: 'not_found', code: 'not_found' });
  });
});

describe('GET /api/v1/tenant/jobs/:id/history and /audit', () => {
  it('returns empty arrays for a freshly-created job, validated against sdk-core schemas', async () => {
    const created = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs',
      role: 'admin',
      payload: { tenant_id: 'local', schema_id: 'sch-order' },
    });
    const id = (created.body as { id: string }).id;

    const history = await authedRequest({
      method: 'GET',
      url: `/api/v1/tenant/jobs/${id}/history?tenant_id=local`,
      role: 'admin',
    });
    expect(history.statusCode).toBe(200);
    expect(EventLogEntryZ.array().parse(history.body)).toEqual([]);

    const audit = await authedRequest({
      method: 'GET',
      url: `/api/v1/tenant/jobs/${id}/audit?tenant_id=local`,
      role: 'admin',
    });
    expect(audit.statusCode).toBe(200);
    expect(FsmAuditLogEntryZ.array().parse(audit.body)).toEqual([]);
  });

  it('history 404s on an unknown job id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/jobs/job-missing/history?tenant_id=local',
      role: 'admin',
    });
    expect(statusCode).toBe(404);
    expect(body).toEqual({ error: 'not_found', code: 'not_found' });
  });

  it('audit 404s on an unknown job id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'GET',
      url: '/api/v1/tenant/jobs/job-missing/audit?tenant_id=local',
      role: 'admin',
    });
    expect(statusCode).toBe(404);
    expect(body).toEqual({ error: 'not_found', code: 'not_found' });
  });
});
