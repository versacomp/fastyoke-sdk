/**
 * Jobs route — transition + admin cancel override, via `app.inject()`.
 * Same isolation approach as `jobs.read.test.ts`: real auth
 * pre-handler, real RBAC gate, real SQLite, no mocking of the FSM
 * modules under test.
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

import { EventLogEntryZ, JobResponseZ } from '../../../../../sdk-core/src/types/common';

let app: FastifyInstance;
let db: Database.Database;
let key: Buffer;

// Ticket-flow schema: open --start--> active; active --close[priority>3]--> done;
// active --ping--> active (self-loop, no guard).
const SCHEMA_JSON = {
  initial_state: 'open',
  transitions: [
    { event: 'start', from: 'open', to: 'active' },
    { event: 'close', from: 'active', to: 'done', guard: { '>': [{ var: 'priority' }, 3] } },
    { event: 'ping', from: 'active', to: 'active' },
  ],
};

// Same shape, but the `close` edge carries a WASM-marked guard the
// local runtime cannot evaluate.
const UNSUPPORTED_GUARD_SCHEMA_JSON = {
  initial_state: 'open',
  transitions: [
    { event: 'start', from: 'open', to: 'active' },
    { event: 'close', from: 'active', to: 'done', guard: { wasm: 'x' } },
  ],
};

// Same shape as SCHEMA_JSON, plus a `states` declaration that includes
// `archived`, a state not referenced by any transition. Exercises
// `knownStates` picking up orphan states declared only in `states`.
const STATES_ORPHAN_SCHEMA_JSON = {
  initial_state: 'open',
  transitions: [
    { event: 'start', from: 'open', to: 'active' },
    { event: 'close', from: 'active', to: 'done', guard: { '>': [{ var: 'priority' }, 3] } },
    { event: 'ping', from: 'active', to: 'active' },
  ],
  states: ['open', 'active', 'done', 'archived'],
};

beforeEach(async () => {
  db = openDb({ path: ':memory:', noWal: true });
  applySeed(db, {
    tenant: { id: 'local', name: 'Local' },
    users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
    entity_kinds: [
      { name: 'ticket', schema: { fields: [{ key: 'priority', type: 'number' }] } },
    ],
    entity_records: {
      ticket: [
        { id: 'tix_1', data_payload: { priority: 5 } },
        { id: 'tix_2', data_payload: { priority: 1 } },
      ],
    },
    fsm_schemas: [
      { id: 'sch-ticket', name: 'Ticket Flow', entity_name: 'ticket', schema_json: SCHEMA_JSON },
      {
        id: 'sch-unsupported',
        name: 'Ticket Flow (unsupported guard)',
        entity_name: 'ticket',
        schema_json: UNSUPPORTED_GUARD_SCHEMA_JSON,
      },
      {
        id: 'sch-states-orphan',
        name: 'Ticket Flow (orphan state)',
        entity_name: 'ticket',
        schema_json: STATES_ORPHAN_SCHEMA_JSON,
      },
    ],
    jobs: [
      { id: 'job-1', schema_id: 'sch-ticket', current_state: 'open', context_record_id: 'tix_1' },
      { id: 'job-2', schema_id: 'sch-ticket', current_state: 'active', context_record_id: 'tix_1' },
      { id: 'job-3', schema_id: 'sch-ticket', current_state: 'active', context_record_id: 'tix_2' },
      { id: 'job-4', schema_id: 'sch-unsupported', current_state: 'active', context_record_id: 'tix_1' },
      { id: 'job-5', schema_id: 'sch-ticket', current_state: 'active', context_record_id: 'tix_1' },
      { id: 'job-6', schema_id: 'sch-ticket', current_state: 'open', context_record_id: 'tix_1' },
      { id: 'job-7', schema_id: 'sch-states-orphan', current_state: 'open', context_record_id: 'tix_1' },
    ],
  });
  key = randomBytes(32);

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

function historyRows(id: string): { id: string; event_type: string; from_state: string | null; to_state: string | null }[] {
  return db
    .prepare('SELECT id, event_type, from_state, to_state FROM event_log WHERE job_id = ? ORDER BY timestamp')
    .all(id) as { id: string; event_type: string; from_state: string | null; to_state: string | null }[];
}

function auditRows(id: string): { id: string; tenant_id: string; payload_before: string | null; payload_after: string | null }[] {
  return db
    .prepare('SELECT id, tenant_id, payload_before, payload_after FROM fsm_audit_logs WHERE job_id = ? ORDER BY timestamp')
    .all(id) as { id: string; tenant_id: string; payload_before: string | null; payload_after: string | null }[];
}

describe('POST /api/v1/tenant/jobs/:id/transition', () => {
  it('fires a forward transition: state changes, one event_log + one fsm_audit_logs row', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-1/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'start' },
    });
    expect(statusCode).toBe(200);
    const job = JobResponseZ.parse(body);
    expect(job.current_state).toBe('active');
    // updated_at must be ISO-8601 UTC (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    // consistent with every other timestamp column — not SQLite's
    // space-separated, non-UTC CURRENT_TIMESTAMP rendering.
    expect(job.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    const history = historyRows('job-1');
    expect(history.length).toBe(1);
    expect(history[0]).toMatchObject({ event_type: 'start', from_state: 'open', to_state: 'active' });

    const audit = auditRows('job-1');
    expect(audit.length).toBe(1);
    expect(audit[0]!.tenant_id).toBe('local');
    expect(audit[0]!.payload_before).toBe(JSON.stringify({ priority: 5 }));
    expect(audit[0]!.payload_after).toBe(JSON.stringify({ priority: 5 }));

    // event_log row raw from the DB also parses through the sdk-core
    // schema — proves the non-null `to_state` contract.
    const raw = db
      .prepare(
        'SELECT id, job_id, event_type, from_state, to_state, actor, reason, timestamp FROM event_log WHERE job_id = ?',
      )
      .get('job-1');
    expect(() => EventLogEntryZ.parse(raw)).not.toThrow();
  });

  it('guard true: close on priority>3 succeeds', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-2/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'close' },
    });
    expect(statusCode).toBe(200);
    expect(JobResponseZ.parse(body).current_state).toBe('done');
  });

  it('guard false: close on priority<=3 rejects with no state change and no new event_log row', async () => {
    const before = db.prepare('SELECT current_state FROM jobs WHERE id = ?').get('job-3') as {
      current_state: string;
    };
    expect(before.current_state).toBe('active');

    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-3/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'close' },
    });
    expect(statusCode).toBe(422);
    expect(body).toMatchObject({ code: 'guard_failed' });

    const after = db.prepare('SELECT current_state FROM jobs WHERE id = ?').get('job-3') as {
      current_state: string;
    };
    expect(after.current_state).toBe('active');
    expect(historyRows('job-3').length).toBe(0);
  });

  it('unsupported (WASM) guard rejects with guard_unsupported_local', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-4/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'close' },
    });
    expect(statusCode).toBe(422);
    expect(body).toMatchObject({ code: 'guard_unsupported_local' });
    expect(historyRows('job-4').length).toBe(0);
  });

  it('no matching edge → 400 no_transition', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-2/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'nope' },
    });
    expect(statusCode).toBe(400);
    expect(body).toMatchObject({ code: 'no_transition' });
  });

  it('self-loop (from == to) fires and appends an event_log row with to_state == from_state', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-5/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'ping' },
    });
    expect(statusCode).toBe(200);
    expect(JobResponseZ.parse(body).current_state).toBe('active');

    const history = historyRows('job-5');
    expect(history.length).toBe(1);
    expect(history[0]).toMatchObject({ event_type: 'ping', from_state: 'active', to_state: 'active' });
  });

  it('404s on an unknown job id', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-missing/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'start' },
    });
    expect(statusCode).toBe(404);
    expect(body).toMatchObject({ code: 'not_found' });
  });

  it('body context_record_id override: guard evaluates against the override entity, and the job\'s context_record_id is updated to it', async () => {
    // job-3 is bound to tix_2 (priority: 1) — a bare `close` would fail the
    // `priority>3` guard (see the "guard false" test above). Passing
    // tix_1 (priority: 5) as an override in the request body should make
    // the guard evaluate against tix_1's payload instead, and persist the
    // override as the job's new context_record_id.
    const before = db.prepare('SELECT context_record_id FROM jobs WHERE id = ?').get('job-3') as {
      context_record_id: string;
    };
    expect(before.context_record_id).toBe('tix_2');

    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-3/transition',
      role: 'editor',
      payload: { tenant_id: 'local', event_type: 'close', context_record_id: 'tix_1' },
    });
    expect(statusCode).toBe(200);
    const job = JobResponseZ.parse(body);
    expect(job.current_state).toBe('done');
    expect(job.context_record_id).toBe('tix_1');

    const audit = auditRows('job-3');
    expect(audit.length).toBe(1);
    expect(audit[0]!.payload_before).toBe(JSON.stringify({ priority: 5 }));

    const after = db.prepare('SELECT context_record_id FROM jobs WHERE id = ?').get('job-3') as {
      context_record_id: string;
    };
    expect(after.context_record_id).toBe('tix_1');
  });

  it('viewer cannot transition — 403', async () => {
    const { statusCode } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-1/transition',
      role: 'viewer',
      payload: { tenant_id: 'local', event_type: 'start' },
    });
    expect(statusCode).toBe(403);
  });
});

describe('POST /api/v1/tenant/jobs/:id/cancel', () => {
  it('admin override forces target_state, appends __admin_cancel__ with actor + reason', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-6/cancel',
      role: 'admin',
      payload: { tenant_id: 'local', target_state: 'done', reason: 'ops override' },
    });
    expect(statusCode).toBe(200);
    expect(JobResponseZ.parse(body).current_state).toBe('done');

    const rows = db
      .prepare('SELECT event_type, from_state, to_state, actor, reason FROM event_log WHERE job_id = ?')
      .all('job-6') as { event_type: string; from_state: string; to_state: string; actor: string; reason: string }[];
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({
      event_type: '__admin_cancel__',
      from_state: 'open',
      to_state: 'done',
      reason: 'ops override',
    });
    expect(rows[0]!.actor).toBeTruthy();
  });

  it('fires even when there is no matching edge/guard from the current state', async () => {
    // job-6 is in `open`; the schema has no `open -> done` edge at all.
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-6/cancel',
      role: 'admin',
      payload: { tenant_id: 'local', target_state: 'done', reason: 'bypass' },
    });
    expect(statusCode).toBe(200);
    expect(JobResponseZ.parse(body).current_state).toBe('done');
  });

  it('unknown target_state → 400', async () => {
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-6/cancel',
      role: 'admin',
      payload: { tenant_id: 'local', target_state: 'nonexistent_state', reason: 'ops' },
    });
    expect(statusCode).toBe(400);
    expect(body).toMatchObject({ code: 'unknown_target_state' });
  });

  it('empty reason → 400', async () => {
    const { statusCode } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-6/cancel',
      role: 'admin',
      payload: { tenant_id: 'local', target_state: 'done', reason: '' },
    });
    expect(statusCode).toBe(400);
  });

  it('target_state declared only in schema `states` (no transition references it) succeeds', async () => {
    // job-7 runs sch-states-orphan, whose `states` array declares `archived`
    // even though no transition targets it. Before Fix 1, knownStates()
    // ignored `states` entirely and this would 400 as unknown_target_state.
    const { statusCode, body } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-7/cancel',
      role: 'admin',
      payload: { tenant_id: 'local', target_state: 'archived', reason: 'orphan-state cancel' },
    });
    expect(statusCode).toBe(200);
    expect(JobResponseZ.parse(body).current_state).toBe('archived');
  });

  it('non-admin cannot cancel — 403', async () => {
    const { statusCode } = await authedRequest({
      method: 'POST',
      url: '/api/v1/tenant/jobs/job-6/cancel',
      role: 'editor',
      payload: { tenant_id: 'local', target_state: 'done', reason: 'ops' },
    });
    expect(statusCode).toBe(403);
  });
});
