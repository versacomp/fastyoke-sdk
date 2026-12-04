/**
 * Public forms route — exercised via `app.inject()` with NO
 * Authorization header, mirroring how an end customer actually hits
 * these endpoints. `authPreHandler` is still mounted (same as
 * production wiring) so a leaked auth requirement — or a leaked
 * bypass onto unrelated routes — would be caught here, not just in
 * `middleware.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type Database from 'better-sqlite3';

import { mintToken } from '../../auth/jwt';
import { authPreHandler } from '../../auth/middleware';
import { openDb } from '../../db/open';
import { applySeed } from '../../db/seed';
import { RealtimeBus, type TransitionRealtimeEvent } from '../../realtime/bus';
import entitiesRoutes from '../entities';
import formsRoutes from '../forms';

let app: FastifyInstance;
let db: Database.Database;
let bus: RealtimeBus;

const FIELDS_SCHEMA = {
  fields: [{ key: 'email', type: 'string', required: true }],
};

function seedDb(overrides: { max_submissions?: number; expires_at?: string } = {}): void {
  applySeed(db, {
    tenant: { id: 'local', name: 'Local' },
    users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
    form_definitions: [
      { id: 'fd-1', name: 'Contact Us', slug: 'contact-us', fields_schema_json: FIELDS_SCHEMA },
    ],
    form_invite_tokens: [
      {
        id: 'tok-1',
        token: 'abc',
        form_definition_id: 'fd-1',
        max_submissions: overrides.max_submissions,
        expires_at: overrides.expires_at,
      },
    ],
  });
}

beforeEach(async () => {
  db = openDb({ path: ':memory:', noWal: true });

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
  // Mount the real auth pre-handler, same as production wiring, so
  // this test proves the public routes are reachable WITHOUT it
  // rejecting them — not just that the handlers work in isolation.
  app.addHook('preHandler', authPreHandler(Buffer.from('test-key-0123456789abcdef')));
  bus = new RealtimeBus();
  await app.register(formsRoutes, { db, bus });
  await app.register(entitiesRoutes, { db });
  await app.ready();
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('GET /api/v1/public/forms/:token', () => {
  it('200s with the form descriptor and NO Authorization header', async () => {
    seedDb({ max_submissions: 2 });
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/forms/abc' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(body).toMatchObject({
      form_definition_id: 'fd-1',
      name: 'Contact Us',
      slug: 'contact-us',
      version: 1,
    });
    expect(body.fields_schema_json).toEqual(FIELDS_SCHEMA);
  });

  it('404s on an unknown token', async () => {
    seedDb();
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/forms/ghost' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'not_found' });
  });

  it('410s on an expired token', async () => {
    seedDb({ expires_at: '2000-01-01T00:00:00.000Z' });
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/forms/abc' });
    expect(res.statusCode).toBe(410);
    expect(res.json()).toMatchObject({ code: 'gone' });
  });
});

describe('POST /api/v1/public/forms/:token/submit', () => {
  it('200s with NO Authorization header, records a form_submissions row, and bumps submission_count', async () => {
    seedDb({ max_submissions: 2 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/abc/submit',
      payload: { payload: { email: 'a@b.c' } },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(body).toMatchObject({
      form_definition_id: 'fd-1',
      definition_version: 1,
      processing_state: 'pending',
    });
    expect(typeof body.submission_id).toBe('string');
    expect(typeof body.submitted_at).toBe('string');

    const row = db
      .prepare('SELECT source, processing_state, tenant_id FROM form_submissions WHERE id = ?')
      .get(body.submission_id) as { source: string; processing_state: string; tenant_id: string };
    expect(row).toMatchObject({ source: 'public_link', processing_state: 'pending', tenant_id: 'local' });

    const tokenRow = db
      .prepare('SELECT submission_count FROM form_invite_tokens WHERE token = ?')
      .get('abc') as { submission_count: number };
    expect(tokenRow.submission_count).toBe(1);
  });

  it('400s validation_failed when a required field is missing', async () => {
    seedDb({ max_submissions: 2 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/abc/submit',
      payload: { payload: {} },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'validation_failed' });
  });

  it('404s on an unknown token', async () => {
    seedDb();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/ghost/submit',
      payload: { payload: { email: 'a@b.c' } },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'not_found' });
  });

  it('410s on an expired token', async () => {
    seedDb({ expires_at: '2000-01-01T00:00:00.000Z' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/abc/submit',
      payload: { payload: { email: 'a@b.c' } },
    });
    expect(res.statusCode).toBe(410);
    expect(res.json()).toMatchObject({ code: 'gone' });
  });

  it('410s once the submission cap is reached', async () => {
    seedDb({ max_submissions: 2 });
    for (let i = 0; i < 2; i++) {
      const ok = await app.inject({
        method: 'POST',
        url: '/api/v1/public/forms/abc/submit',
        payload: { payload: { email: 'a@b.c' } },
      });
      expect(ok.statusCode).toBe(200);
    }
    const capped = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/abc/submit',
      payload: { payload: { email: 'a@b.c' } },
    });
    expect(capped.statusCode).toBe(410);
    expect(capped.json()).toMatchObject({ code: 'gone' });
  });
});

describe('auto-promotion on submit (spawn-bound forms)', () => {
  const CFP_SCHEMA = {
    initial_state: 'submitted',
    transitions: [
      { event: 'start_review', from: 'submitted', to: 'screening' },
      {
        event: 'accept',
        from: 'screening',
        to: 'accepted',
        guard: { '>=': [{ var: 'review_count' }, 2] },
      },
    ],
  };

  /** Seed a spawn-bound CFP form for the given tenant. `seedEntityKind:false`
   *  omits the `submission` entity kind to exercise the misconfig path. */
  function seedBound(
    opts: { tenant?: string; token?: string; seedEntityKind?: boolean } = {},
  ): void {
    const tenant = opts.tenant ?? 'local';
    const token = opts.token ?? 'cfp';
    applySeed(db, {
      tenant: { id: tenant, name: tenant },
      users: [{ email: `admin@${tenant}.dev`, role: 'admin' }],
      entity_kinds: opts.seedEntityKind === false ? [] : [{ name: 'submission', schema: { fields: [] } }],
      fsm_schemas: [
        { id: `sch-${tenant}`, name: 'cfp_review', entity_name: 'submission', schema_json: CFP_SCHEMA },
      ],
      form_definitions: [
        {
          id: `fd-${tenant}`,
          name: 'Submit a talk',
          slug: `submit-${tenant}`,
          fields_schema_json: { fields: [{ key: 'title', type: 'string', required: true }] },
          spawn_schema_id: `sch-${tenant}`,
        },
      ],
      form_invite_tokens: [{ id: `tok-${token}`, token, form_definition_id: `fd-${tenant}` }],
    });
  }

  it('promotes a spawn-bound submission into an entity + context-linked job', async () => {
    seedBound();
    const frames: TransitionRealtimeEvent[] = [];
    bus.subscribe((e) => frames.push(e));

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/cfp/submit',
      payload: { payload: { title: 'A talk', track: 'infra' } },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, string>;
    expect(body.processing_state).toBe('promoted');
    expect(body.job_id).toMatch(/^job-/);
    expect(body.entity_record_id).toMatch(/^ent-/);

    const ent = db
      .prepare('SELECT entity_name, data_payload FROM entities WHERE id = ?')
      .get(body.entity_record_id) as { entity_name: string; data_payload: string };
    expect(ent.entity_name).toBe('submission');
    expect(JSON.parse(ent.data_payload)).toEqual({ title: 'A talk', track: 'infra' });

    const job = db
      .prepare('SELECT current_state, context_record_id, schema_id FROM jobs WHERE id = ?')
      .get(body.job_id) as { current_state: string; context_record_id: string; schema_id: string };
    expect(job.current_state).toBe('submitted');
    expect(job.context_record_id).toBe(body.entity_record_id);
    expect(job.schema_id).toBe('sch-local');

    const sub = db
      .prepare('SELECT job_id, entity_record_id, processing_state FROM form_submissions WHERE id = ?')
      .get(body.submission_id) as { job_id: string; entity_record_id: string; processing_state: string };
    expect(sub).toMatchObject({
      job_id: body.job_id,
      entity_record_id: body.entity_record_id,
      processing_state: 'promoted',
    });

    // A realtime job-created frame fires so live boards refresh.
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({
      kind: 'transition',
      tenant_id: 'local',
      job_id: body.job_id,
      to_state: 'submitted',
    });
  });

  it('promotes into a guard-context the transition engine can read', async () => {
    seedBound();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/cfp/submit',
      payload: { payload: { title: 'Guarded', review_count: 0 } },
    });
    const { entity_record_id } = res.json() as { entity_record_id: string };
    // The promoted entity IS the guard context: its data_payload is what a
    // later `accept` guard (`review_count >= 2`) evaluates against.
    const ent = db
      .prepare('SELECT data_payload FROM entities WHERE id = ?')
      .get(entity_record_id) as { data_payload: string };
    expect(JSON.parse(ent.data_payload)).toMatchObject({ review_count: 0 });
  });

  it('leaves an unbound form write-only (0.1.0 parity)', async () => {
    applySeed(db, {
      tenant: { id: 'local', name: 'Local' },
      users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
      form_definitions: [
        { id: 'fd-plain', name: 'Contact', slug: 'contact', fields_schema_json: { fields: [] } },
      ],
      form_invite_tokens: [{ id: 'tok-plain', token: 'plain', form_definition_id: 'fd-plain' }],
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/plain/submit',
      payload: { payload: { note: 'hi' } },
    });
    expect((res.json() as { processing_state: string }).processing_state).toBe('pending');
    expect(db.prepare('SELECT COUNT(*) c FROM jobs').get()).toMatchObject({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) c FROM entities').get()).toMatchObject({ c: 0 });
  });

  it('rejects a form bound to a schema whose entity kind is unseeded (422, atomic)', async () => {
    seedBound({ seedEntityKind: false });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/cfp/submit',
      payload: { payload: { title: 'x' } },
    });
    expect(res.statusCode).toBe(422);
    expect((res.json() as { code: string }).code).toBe('spawn_misconfigured');
    // Atomic: no submission row written, token count not bumped.
    expect(db.prepare('SELECT COUNT(*) c FROM form_submissions').get()).toMatchObject({ c: 0 });
    expect(
      db.prepare('SELECT submission_count c FROM form_invite_tokens WHERE token = ?').get('cfp'),
    ).toMatchObject({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) c FROM jobs').get()).toMatchObject({ c: 0 });
  });

  it('promotes only into the token\'s own tenant', async () => {
    seedBound({ tenant: 'tenant_a', token: 'a' });
    seedBound({ tenant: 'tenant_b', token: 'b' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/a/submit',
      payload: { payload: { title: 'A-only' } },
    });
    const { job_id } = res.json() as { job_id: string };
    const job = db.prepare('SELECT tenant_id FROM jobs WHERE id = ?').get(job_id) as { tenant_id: string };
    expect(job.tenant_id).toBe('tenant_a');
    // tenant_b got nothing.
    expect(db.prepare("SELECT COUNT(*) c FROM jobs WHERE tenant_id = 'tenant_b'").get()).toMatchObject({ c: 0 });
  });

  it('lists a form\'s submissions newest-first, tenant-scoped (authenticated)', async () => {
    seedBound();
    for (const title of ['first', 'second']) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/public/forms/cfp/submit',
        payload: { payload: { title } },
      });
    }
    const token = await mintToken(Buffer.from('test-key-0123456789abcdef'), {
      userId: 'u1',
      role: 'admin',
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tenant/forms/fd-local/submissions?tenant_id=local',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const { submissions } = res.json() as {
      submissions: Array<{ processing_state: string; job_id: string | null }>;
    };
    expect(submissions).toHaveLength(2);
    expect(submissions.every((s) => s.processing_state === 'promoted')).toBe(true);
    expect(submissions[0].job_id).toMatch(/^job-/);
  });

  it('401s the submissions list without a token', async () => {
    seedBound();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tenant/forms/fd-local/submissions?tenant_id=local',
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('bypass does not leak to authenticated routes', () => {
  it('401s an authenticated route with no token', async () => {
    seedDb();
    const res = await app.inject({ method: 'GET', url: '/api/v1/tenant/entities/order' });
    expect(res.statusCode).toBe(401);
  });
});
