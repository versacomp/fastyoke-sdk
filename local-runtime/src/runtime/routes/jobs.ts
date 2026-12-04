/**
 * `/api/v1/tenant/jobs/*` — FSM job instances.
 *
 * Same wire shape as production's tenant jobs endpoints:
 *
 *   GET    /jobs?tenant_id&schema_id?&entity_id?  → JobResponse[]
 *   GET    /jobs/:id?tenant_id                    → JobResponse
 *   POST   /jobs        body: {tenant_id,
 *                                schema_id,
 *                                context_record_id?}  → JobResponse (201)
 *   GET    /jobs/:id/history?tenant_id             → EventLogEntry[]
 *   GET    /jobs/:id/audit?tenant_id                → FsmAuditLogEntry[]
 *
 * RBAC gates (per the scopes map in `auth/scopes.ts`):
 *   - read endpoints require `workflow:read`
 *   - create/transition require `workflow:execute`
 *   - the admin cancel override requires `workflow:admin` (only the
 *     `admin` role carries it) plus an explicit role check
 *
 * `POST /jobs/:id/transition` runs the FSM transition engine: it
 * looks up the matching schema edge, evaluates its guard, and (on
 * success) writes the new state plus one `event_log` row and one
 * `fsm_audit_logs` row inside a single transaction.
 *
 * `POST /jobs/:id/cancel` is the administrative override described
 * in the project directives — it bypasses the transition engine and
 * guard evaluation entirely, writing `current_state` directly and
 * appending an `event_log` row with `event_type: '__admin_cancel__'`
 * carrying the operator's identity and a mandatory reason.
 *
 * Both handlers broadcast a `transition` event on the realtime bus
 * after their write commits.
 *
 * `tenant_id` always resolves from the authenticated JWT
 * (`request.user.tenant_id`), never from the request body or query
 * string — the query/body `tenant_id` is accepted (and required, to
 * match the wire contract the SDK client sends) purely for shape
 * compatibility.
 */
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { requireScope } from '../auth/middleware.js';
import { SCOPES } from '../auth/scopes.js';
import { evaluateGuard, GuardUnsupportedError } from '../fsm/guard.js';
import { findTransition, knownStates, parseSchema } from '../fsm/schema.js';
import type { RealtimeBus } from '../realtime/bus.js';

const IdParams = z.object({ id: z.string().min(1) });
const ListQuery = z.object({
  tenant_id: z.string().min(1),
  schema_id: z.string().min(1).optional(),
  entity_id: z.string().min(1).optional(),
});
const TenantQuery = z.object({
  tenant_id: z.string().min(1),
});
const CreateBody = z.object({
  tenant_id: z.string().min(1),
  schema_id: z.string().min(1),
  context_record_id: z.string().min(1).optional(),
});
const TransitionBody = z.object({
  tenant_id: z.string().min(1),
  event_type: z.string().min(1),
  context_record_id: z.string().min(1).optional(),
});
const CancelBody = z.object({
  tenant_id: z.string().min(1),
  target_state: z.string().min(1),
  reason: z.string().min(1),
});

interface JobRow {
  id: string;
  tenant_id: string;
  schema_id: string;
  schema_name: string;
  current_state: string;
  context_record_id: string | null;
  updated_at: string;
}

interface JobResponse {
  id: string;
  tenant_id: string;
  schema_id: string;
  schema_name: string;
  current_state: string;
  context_record_id: string | null;
  updated_at: string;
  generated_tokens: string[];
}

function toJobResponse(row: JobRow): JobResponse {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    schema_id: row.schema_id,
    schema_name: row.schema_name,
    current_state: row.current_state,
    context_record_id: row.context_record_id,
    updated_at: row.updated_at,
    generated_tokens: [],
  };
}

const JOB_SELECT =
  'SELECT jobs.id AS id, jobs.tenant_id AS tenant_id, jobs.schema_id AS schema_id, ' +
  'fsm_schemas.name AS schema_name, jobs.current_state AS current_state, ' +
  'jobs.context_record_id AS context_record_id, jobs.updated_at AS updated_at ' +
  'FROM jobs JOIN fsm_schemas ON fsm_schemas.id = jobs.schema_id ';

interface EventLogRow {
  id: string;
  job_id: string;
  event_type: string;
  from_state: string | null;
  to_state: string | null;
  actor: string | null;
  reason: string | null;
  timestamp: string;
}

interface FsmAuditLogRow {
  id: string;
  job_id: string;
  event_log_id: string;
  from_state: string | null;
  to_state: string | null;
  event_type: string;
  payload_before: string | null;
  payload_after: string | null;
  timestamp: string;
}

/** Mint a job id shaped like `job-<uuid>`, matching production. */
function newJobId(): string {
  return `job-${crypto.randomUUID()}`;
}

/** Look up a job row scoped to the tenant, or `undefined` if missing.
 *  Callers are responsible for producing the 404 response themselves —
 *  see the `get`/`history`/`audit` handlers, which all send the same
 *  `{ error: 'not_found', code: 'not_found' }` body. */
function findJobRow(db: Database.Database, id: string, tenantId: string): JobRow | undefined {
  return db
    .prepare(`${JOB_SELECT} WHERE jobs.id = ? AND jobs.tenant_id = ?`)
    .get(id, tenantId) as JobRow | undefined;
}

/** Mint an event_log id shaped like `evt-<uuid>`. */
function newEventId(): string {
  return `evt-${crypto.randomUUID()}`;
}

/** Mint an fsm_audit_logs id shaped like `aud-<uuid>`. */
function newAuditId(): string {
  return `aud-${crypto.randomUUID()}`;
}

export interface JobsRouteOpts {
  db: Database.Database;
  bus: RealtimeBus;
}

const jobsRoutes: FastifyPluginAsync<JobsRouteOpts> = async (app, { db, bus }) => {
  // ------------------------------------------------------------------
  // GET /jobs — list, optionally filtered by schema_id / entity_id.
  // ------------------------------------------------------------------
  app.get(
    '/api/v1/tenant/jobs',
    { preHandler: requireScope(SCOPES.WORKFLOW_READ) },
    async (req, reply) => {
      const { schema_id, entity_id } = ListQuery.parse(req.query);
      const tenantId = req.user!.tenant_id;

      let sql = `${JOB_SELECT} WHERE jobs.tenant_id = ?`;
      const params: unknown[] = [tenantId];
      if (schema_id) {
        sql += ' AND jobs.schema_id = ?';
        params.push(schema_id);
      }
      if (entity_id) {
        sql += ' AND jobs.context_record_id = ?';
        params.push(entity_id);
      }
      sql += ' ORDER BY jobs.updated_at DESC';

      const rows = db.prepare(sql).all(...params) as JobRow[];
      return reply.send(rows.map(toJobResponse));
    },
  );

  // ------------------------------------------------------------------
  // GET /jobs/:id — single job.
  // ------------------------------------------------------------------
  app.get(
    '/api/v1/tenant/jobs/:id',
    { preHandler: requireScope(SCOPES.WORKFLOW_READ) },
    async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      TenantQuery.parse(req.query);
      const tenantId = req.user!.tenant_id;

      const row = findJobRow(db, id, tenantId);
      if (!row) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }
      return reply.send(toJobResponse(row));
    },
  );

  // ------------------------------------------------------------------
  // POST /jobs — create at the schema's initial_state.
  // ------------------------------------------------------------------
  app.post(
    '/api/v1/tenant/jobs',
    { preHandler: requireScope(SCOPES.WORKFLOW_EXECUTE) },
    async (req, reply) => {
      const body = CreateBody.parse(req.body);
      const tenantId = req.user!.tenant_id;

      const schemaRow = db
        .prepare('SELECT id, schema_json FROM fsm_schemas WHERE id = ? AND tenant_id = ?')
        .get(body.schema_id, tenantId) as { id: string; schema_json: string } | undefined;
      if (!schemaRow) {
        return reply
          .code(404)
          .send({ error: `unknown schema_id: ${body.schema_id}`, code: 'schema_not_found' });
      }

      const initialState = parseSchema(schemaRow.schema_json).initial_state;
      const id = newJobId();
      db.prepare(
        'INSERT INTO jobs (id, tenant_id, schema_id, current_state, context_record_id) VALUES (?, ?, ?, ?, ?)',
      ).run(id, tenantId, body.schema_id, initialState, body.context_record_id ?? null);

      const row = db
        .prepare(`${JOB_SELECT} WHERE jobs.id = ? AND jobs.tenant_id = ?`)
        .get(id, tenantId) as JobRow;
      return reply.code(201).send(toJobResponse(row));
    },
  );

  // ------------------------------------------------------------------
  // GET /jobs/:id/history — append-only event ledger, oldest first.
  // ------------------------------------------------------------------
  app.get(
    '/api/v1/tenant/jobs/:id/history',
    { preHandler: requireScope(SCOPES.WORKFLOW_READ) },
    async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      TenantQuery.parse(req.query);
      const tenantId = req.user!.tenant_id;
      if (!findJobRow(db, id, tenantId)) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }

      const rows = db
        .prepare(
          'SELECT id, job_id, event_type, from_state, to_state, actor, reason, timestamp ' +
            'FROM event_log WHERE job_id = ? AND tenant_id = ? ORDER BY timestamp',
        )
        .all(id, tenantId) as EventLogRow[];

      return reply.send(
        rows.map((r) => ({
          id: r.id,
          job_id: r.job_id,
          event_type: r.event_type,
          from_state: r.from_state,
          to_state: r.to_state,
          timestamp: r.timestamp,
          actor: r.actor,
          reason: r.reason,
        })),
      );
    },
  );

  // ------------------------------------------------------------------
  // GET /jobs/:id/audit — payload-snapshot audit ledger, oldest first.
  // ------------------------------------------------------------------
  app.get(
    '/api/v1/tenant/jobs/:id/audit',
    { preHandler: requireScope(SCOPES.WORKFLOW_READ) },
    async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      TenantQuery.parse(req.query);
      const tenantId = req.user!.tenant_id;
      if (!findJobRow(db, id, tenantId)) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }

      const rows = db
        .prepare(
          'SELECT id, job_id, event_log_id, from_state, to_state, event_type, payload_before, payload_after, timestamp ' +
            'FROM fsm_audit_logs WHERE job_id = ? AND tenant_id = ? ORDER BY timestamp',
        )
        .all(id, tenantId) as FsmAuditLogRow[];

      return reply.send(
        rows.map((r) => ({
          id: r.id,
          job_id: r.job_id,
          event_log_id: r.event_log_id,
          from_state: r.from_state,
          to_state: r.to_state,
          event_type: r.event_type,
          payload_before: r.payload_before,
          payload_after: r.payload_after,
          timestamp: r.timestamp,
        })),
      );
    },
  );

  // ------------------------------------------------------------------
  // POST /jobs/:id/transition — FSM transition engine. Loads the
  // schema edge matching the job's current state + the supplied
  // event, evaluates its guard, and — on success — writes the new
  // state plus one event_log row and one fsm_audit_logs row in a
  // single transaction. Guard rejection/unsupported-guard writes
  // nothing: state and ledgers are untouched.
  // ------------------------------------------------------------------
  app.post(
    '/api/v1/tenant/jobs/:id/transition',
    { preHandler: requireScope(SCOPES.WORKFLOW_EXECUTE) },
    async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const body = TransitionBody.parse(req.body);
      const tenantId = req.user!.tenant_id;

      const jobRow = findJobRow(db, id, tenantId);
      if (!jobRow) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }

      const schemaRow = db
        .prepare('SELECT schema_json FROM fsm_schemas WHERE id = ? AND tenant_id = ?')
        .get(jobRow.schema_id, tenantId) as { schema_json: string } | undefined;
      if (!schemaRow) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }
      const schema = parseSchema(schemaRow.schema_json);

      const edge = findTransition(schema, jobRow.current_state, body.event_type);
      if (!edge) {
        return reply.code(400).send({
          error: `no transition for event '${body.event_type}' from state '${jobRow.current_state}'`,
          code: 'no_transition',
        });
      }

      const ctxId = body.context_record_id ?? jobRow.context_record_id ?? undefined;
      let payloadBefore = '{}';
      if (ctxId) {
        const entityRow = db
          .prepare('SELECT data_payload FROM entities WHERE id = ? AND tenant_id = ?')
          .get(ctxId, tenantId) as { data_payload: string } | undefined;
        if (entityRow) {
          payloadBefore = entityRow.data_payload;
        }
      }

      let guardData: Record<string, unknown>;
      try {
        guardData = JSON.parse(payloadBefore) as Record<string, unknown>;
      } catch {
        // A malformed stored payload should not 500 the transition — fall
        // back to an empty object and let the guard evaluate against it.
        guardData = {};
      }

      let guardPassed: boolean;
      try {
        guardPassed = evaluateGuard(edge.guard, guardData);
      } catch (err) {
        if (err instanceof GuardUnsupportedError) {
          return reply.code(422).send({ error: err.message, code: 'guard_unsupported_local' });
        }
        throw err;
      }
      if (!guardPassed) {
        return reply.code(422).send({
          error: `guard rejected event '${body.event_type}'`,
          code: 'guard_failed',
        });
      }

      const eventId = newEventId();
      const auditId = newAuditId();
      const fromState = jobRow.current_state;
      const toState = edge.to;

      db.transaction(() => {
        db.prepare(
          "UPDATE jobs SET current_state = ?, context_record_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND tenant_id = ?",
        ).run(toState, ctxId ?? null, id, tenantId);
        db.prepare(
          'INSERT INTO event_log (id, job_id, tenant_id, event_type, from_state, to_state) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(eventId, id, tenantId, body.event_type, fromState, toState);
        db.prepare(
          'INSERT INTO fsm_audit_logs (id, tenant_id, job_id, event_log_id, from_state, to_state, event_type, payload_before, payload_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(auditId, tenantId, id, eventId, fromState, toState, body.event_type, payloadBefore, payloadBefore);
      })();

      bus.broadcast({
        kind: 'transition',
        tenant_id: tenantId,
        job_id: id,
        schema_id: jobRow.schema_id,
        event_type: body.event_type,
        from_state: fromState,
        to_state: toState,
      });

      const row = findJobRow(db, id, tenantId)!;
      return reply.send(toJobResponse(row));
    },
  );

  // ------------------------------------------------------------------
  // POST /jobs/:id/cancel — administrative override. Bypasses the
  // transition engine and guard evaluation entirely: forces
  // `current_state` to any known state and appends a single
  // `__admin_cancel__` event_log row carrying the operator's identity
  // and the mandatory reason. Never touches fsm_audit_logs.
  // ------------------------------------------------------------------
  app.post(
    '/api/v1/tenant/jobs/:id/cancel',
    { preHandler: requireScope(SCOPES.WORKFLOW_ADMIN) },
    async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const body = CancelBody.parse(req.body);
      const tenantId = req.user!.tenant_id;

      if (req.user!.role !== 'admin') {
        return reply.code(403).send({ error: 'admin role required', code: 'admin_required' });
      }

      const jobRow = findJobRow(db, id, tenantId);
      if (!jobRow) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }

      const schemaRow = db
        .prepare('SELECT schema_json FROM fsm_schemas WHERE id = ? AND tenant_id = ?')
        .get(jobRow.schema_id, tenantId) as { schema_json: string } | undefined;
      if (!schemaRow) {
        return reply.code(404).send({ error: 'not_found', code: 'not_found' });
      }
      const schema = parseSchema(schemaRow.schema_json);
      if (!knownStates(schema).has(body.target_state)) {
        return reply.code(400).send({
          error: `unknown target_state: ${body.target_state}`,
          code: 'unknown_target_state',
        });
      }

      const fromState = jobRow.current_state;
      const eventId = newEventId();

      db.transaction(() => {
        db.prepare(
          "UPDATE jobs SET current_state = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND tenant_id = ?",
        ).run(body.target_state, id, tenantId);
        db.prepare(
          'INSERT INTO event_log (id, job_id, tenant_id, event_type, from_state, to_state, actor, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(eventId, id, tenantId, '__admin_cancel__', fromState, body.target_state, req.user!.sub, body.reason);
      })();

      bus.broadcast({
        kind: 'transition',
        tenant_id: tenantId,
        job_id: id,
        schema_id: jobRow.schema_id,
        event_type: '__admin_cancel__',
        from_state: fromState,
        to_state: body.target_state,
      });

      const row = findJobRow(db, id, tenantId)!;
      return reply.send(toJobResponse(row));
    },
  );
};

export default jobsRoutes;
