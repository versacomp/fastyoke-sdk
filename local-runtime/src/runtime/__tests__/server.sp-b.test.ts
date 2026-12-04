/**
 * Full-stack integration test for `createServer` — proves jobs,
 * forms, and the WebSocket route are actually wired together, not
 * just individually correct. Runs through the real factory with a
 * real listener (`app.listen({ port: 0 })`), since `app.inject()`
 * cannot upgrade a WebSocket connection.
 *
 * The critical assertion is #3 below: a transition fired over HTTP
 * must be observed by a WebSocket client connected to the SAME
 * server instance. That only happens if `jobsRoutes` and `wsRoutes`
 * share one `RealtimeBus`, and if the global auth pre-handler does
 * not 401 the WebSocket upgrade before `wsRoutes` gets to verify the
 * query-param token itself.
 */
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import WebSocket from 'ws';

import { mintToken } from '../auth/jwt.js';
import type { Role } from '../auth/scopes.js';
import { openDb } from '../db/open.js';
import { applySeed } from '../db/seed.js';
import { createServer } from '../server.js';
import type { TransitionRealtimeEvent } from '../realtime/bus.js';

let app: FastifyInstance;
let db: Database.Database;
let key: Buffer;
let baseUrl: string;

const SCHEMA_JSON = {
  initial_state: 'open',
  transitions: [{ event: 'start', from: 'open', to: 'active' }],
};

const FIELDS_SCHEMA = {
  fields: [{ key: 'email', type: 'string', required: true }],
};

beforeEach(async () => {
  db = openDb({ path: ':memory:', noWal: true });
  applySeed(db, {
    tenant: { id: 'local', name: 'Local' },
    users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
    entity_kinds: [{ name: 'ticket', schema: { fields: [{ key: 'priority', type: 'number' }] } }],
    entity_records: {
      ticket: [{ id: 'tix_1', data_payload: { priority: 5 } }],
    },
    fsm_schemas: [
      { id: 'sch-ticket', name: 'Ticket Flow', entity_name: 'ticket', schema_json: SCHEMA_JSON },
    ],
    jobs: [{ id: 'job-1', schema_id: 'sch-ticket', current_state: 'open', context_record_id: 'tix_1' }],
    form_definitions: [
      { id: 'fd-1', name: 'Contact Us', slug: 'contact-us', fields_schema_json: FIELDS_SCHEMA },
    ],
    form_invite_tokens: [{ id: 'tok-1', token: 'abc', form_definition_id: 'fd-1' }],
  });
  key = randomBytes(32);
  app = await createServer({ db, key });
  baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function asRole(role: Role): Promise<string> {
  return await mintToken(key, { userId: `user-${role}`, role });
}

describe('createServer — jobs + forms + ws integration', () => {
  it('authed tenant route works with Bearer, 401s without one', async () => {
    const token = await asRole('admin');
    const ok = await app.inject({
      method: 'GET',
      url: '/api/v1/tenant/jobs?tenant_id=local',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as unknown[]).length).toBe(1);

    const noAuth = await app.inject({ method: 'GET', url: '/api/v1/tenant/jobs?tenant_id=local' });
    expect(noAuth.statusCode).toBe(401);
  });

  it('a transition fired over HTTP is broadcast to a connected WS client on the same bus', async () => {
    const token = await asRole('admin');
    const wsUrl = `${baseUrl.replace('http', 'ws')}/api/v1/ws?tenant_id=local&token=${token}`;
    const sock = new WebSocket(wsUrl);
    try {
      await new Promise((resolve, reject) => {
        sock.on('open', resolve);
        sock.on('error', reject);
      });

      const received = new Promise<TransitionRealtimeEvent>((resolve) => {
        sock.on('message', (data) => resolve(JSON.parse(data.toString())));
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/tenant/jobs/job-1/transition',
        headers: { authorization: `Bearer ${token}` },
        payload: { tenant_id: 'local', event_type: 'start' },
      });
      expect(res.statusCode).toBe(200);
      expect((res.json() as { current_state: string }).current_state).toBe('active');

      const evt = await received;
      expect(evt).toMatchObject({
        kind: 'transition',
        job_id: 'job-1',
        from_state: 'open',
        to_state: 'active',
        event_type: 'start',
      });
    } finally {
      sock.close();
    }
  });

  it('public forms routes work with no Authorization header while tenant routes still 401', async () => {
    const getForm = await app.inject({ method: 'GET', url: '/api/v1/public/forms/abc' });
    expect(getForm.statusCode).toBe(200);
    expect((getForm.json() as { slug: string }).slug).toBe('contact-us');

    const submit = await app.inject({
      method: 'POST',
      url: '/api/v1/public/forms/abc/submit',
      payload: { payload: { email: 'a@example.com' } },
    });
    expect(submit.statusCode).toBe(200);
    expect((submit.json() as { processing_state: string }).processing_state).toBe('pending');

    const stillGated = await app.inject({ method: 'GET', url: '/api/v1/tenant/jobs' });
    expect(stillGated.statusCode).toBe(401);
  });

  it('existing entities + me routes still work', async () => {
    const token = await asRole('admin');
    const entities = await app.inject({
      method: 'GET',
      url: '/api/v1/tenant/entities/ticket',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(entities.statusCode).toBe(200);
    expect((entities.json() as { total: number }).total).toBe(1);

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/me/permissions',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(200);
    expect((me.json() as { role: string }).role).toBe('admin');
  });
});
