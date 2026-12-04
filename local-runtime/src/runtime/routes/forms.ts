/**
 * `/api/v1/public/forms/*` — the end-customer-facing public form
 * surface. Both routes are UNAUTHENTICATED: no bearer token, no
 * `request.user`. Access control is the invite token itself, not
 * RBAC — resolution happens by joining `form_invite_tokens` (by its
 * unique `token` column) to `form_definitions`, and every access
 * (present or expired) is tenant-scoped through the token row's own
 * `tenant_id` rather than any caller-supplied value.
 *
 * Same wire shape as production's public forms endpoints:
 *
 *   GET  /public/forms/:token          → public form descriptor
 *   POST /public/forms/:token/submit   → { submission_id, ... }
 *
 * The `authPreHandler` bypass that makes these routes reachable
 * without a token lives in `auth/middleware.ts` (`isPublicPath`) —
 * this plugin only implements the handlers.
 */
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { parseSchema } from '../fsm/schema.js';
import type { RealtimeBus } from '../realtime/bus.js';

const TokenParams = z.object({ token: z.string().min(1) });
const SubmitBody = z.object({
  payload: z.record(z.unknown()),
  client_now: z.string().optional(),
});
const ListParams = z.object({ form_definition_id: z.string().min(1) });
const ListQuery = z.object({ tenant_id: z.string().min(1) });

interface FormDefinitionRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  fields_schema_json: string;
  layout_json: string | null;
  version: number;
  spawn_schema_id: string | null;
}

interface TokenRow {
  token: string;
  tenant_id: string;
  form_definition_id: string;
  expires_at: string | null;
  max_submissions: number | null;
  submission_count: number;
}

interface ResolvedForm {
  token: TokenRow;
  def: FormDefinitionRow;
}

/** A field entry inside `fields_schema_json.fields`. Only the
 *  primitive shape the local runtime validates against — production's
 *  richer field types are out of scope here. */
interface FieldSpec {
  key: string;
  type?: 'string' | 'number' | 'boolean';
  required?: boolean;
}

function parseFieldsSchema(json: string): FieldSpec[] {
  try {
    const parsed = JSON.parse(json) as { fields?: unknown };
    if (Array.isArray(parsed.fields)) {
      return parsed.fields as FieldSpec[];
    }
  } catch {
    // Malformed stored schema — treat as "no fields", which means
    // validation passes trivially rather than 500ing the submit path.
  }
  return [];
}

/** Minimal payload validator: every `required` field must be present,
 *  and any field with a declared primitive `type` must match it when
 *  present. Returns the first violation message, or `null` if valid.
 *  Entities has no reusable schema validator to lean on yet (its
 *  `data_payload` is accepted opaquely — see `entities.ts`), so this
 *  is a small inline check rather than a shared utility. */
function validatePayload(fields: FieldSpec[], payload: Record<string, unknown>): string | null {
  for (const field of fields) {
    const value = payload[field.key];
    if (field.required && (value === undefined || value === null)) {
      return `missing required field: ${field.key}`;
    }
    if (value === undefined || value === null) {
      continue;
    }
    if (field.type && typeof value !== field.type) {
      return `field '${field.key}' must be of type ${field.type}`;
    }
  }
  return null;
}

/** Mint a submission id shaped like `sub-<uuid>`. */
function newSubmissionId(): string {
  return `sub-${crypto.randomUUID()}`;
}

/** Resolve a token to its form definition, or a `{ status, code }`
 *  failure descriptor: 404 for an unknown token, 410 for one that's
 *  expired or has hit its submission cap. */
function resolveToken(
  db: Database.Database,
  token: string,
): { ok: true; value: ResolvedForm } | { ok: false; status: number; code: string } {
  const tokenRow = db
    .prepare(
      'SELECT token, tenant_id, form_definition_id, expires_at, max_submissions, submission_count ' +
        'FROM form_invite_tokens WHERE token = ?',
    )
    .get(token) as TokenRow | undefined;
  if (!tokenRow) {
    return { ok: false, status: 404, code: 'not_found' };
  }

  const expired = tokenRow.expires_at !== null && tokenRow.expires_at < new Date().toISOString();
  const capped =
    tokenRow.max_submissions !== null && tokenRow.submission_count >= tokenRow.max_submissions;
  if (expired || capped) {
    return { ok: false, status: 410, code: 'gone' };
  }

  const def = db
    .prepare(
      'SELECT id, tenant_id, name, slug, fields_schema_json, layout_json, version, spawn_schema_id ' +
        'FROM form_definitions WHERE id = ? AND tenant_id = ?',
    )
    .get(tokenRow.form_definition_id, tokenRow.tenant_id) as FormDefinitionRow | undefined;
  if (!def) {
    // The token references a definition that no longer exists for
    // its tenant — treat the same as an unknown token rather than
    // exposing the dangling-reference detail.
    return { ok: false, status: 404, code: 'not_found' };
  }

  return { ok: true, value: { token: tokenRow, def } };
}

export interface FormsRouteOpts {
  db: Database.Database;
  bus: RealtimeBus;
}

/** Thrown by `promote` when a spawn binding can't be honored (unknown/
 *  inactive schema, missing entity_name, or an unseeded entity kind).
 *  Surfaces as a 422 with the whole submit rolled back — never a
 *  half-promoted submission. */
class SpawnMisconfigured extends Error {}

interface PromotionResult {
  jobId: string;
  entityId: string;
  toState: string;
  schemaId: string;
}

/** Promote a submission into an entity + context-linked job for a
 *  spawn-bound form. Runs INSIDE the caller's transaction so a throw
 *  rolls the whole submit back. The promoted entity's `data_payload` is
 *  the submitted payload verbatim — it becomes the FSM guard context
 *  (`jobs.context_record_id`). */
function promote(
  db: Database.Database,
  tenantId: string,
  schemaId: string,
  submissionPayload: Record<string, unknown>,
): PromotionResult {
  const schemaRow = db
    .prepare('SELECT id, schema_json, entity_name, is_active FROM fsm_schemas WHERE id = ? AND tenant_id = ?')
    .get(schemaId, tenantId) as
    | { id: string; schema_json: string; entity_name: string | null; is_active: number }
    | undefined;
  if (!schemaRow || schemaRow.is_active !== 1) {
    throw new SpawnMisconfigured(`spawn schema '${schemaId}' not found or inactive`);
  }
  if (!schemaRow.entity_name) {
    throw new SpawnMisconfigured(`spawn schema '${schemaId}' has no entity_name`);
  }
  const kind = db
    .prepare('SELECT name FROM entity_kinds WHERE name = ? AND tenant_id = ?')
    .get(schemaRow.entity_name, tenantId) as { name: string } | undefined;
  if (!kind) {
    throw new SpawnMisconfigured(`entity kind '${schemaRow.entity_name}' is not seeded`);
  }
  const initialState = parseSchema(schemaRow.schema_json).initial_state;

  const entityId = `ent-${crypto.randomUUID()}`;
  db.prepare('INSERT INTO entities (id, entity_name, tenant_id, data_payload) VALUES (?, ?, ?, ?)').run(
    entityId,
    schemaRow.entity_name,
    tenantId,
    JSON.stringify(submissionPayload),
  );

  const jobId = `job-${crypto.randomUUID()}`;
  db.prepare(
    'INSERT INTO jobs (id, tenant_id, schema_id, current_state, context_record_id) VALUES (?, ?, ?, ?, ?)',
  ).run(jobId, tenantId, schemaId, initialState, entityId);

  return { jobId, entityId, toState: initialState, schemaId };
}

const formsRoutes: FastifyPluginAsync<FormsRouteOpts> = async (app, { db, bus }) => {
  // ------------------------------------------------------------------
  // GET /public/forms/:token — public form descriptor. No auth.
  // ------------------------------------------------------------------
  app.get('/api/v1/public/forms/:token', async (req, reply) => {
    const { token } = TokenParams.parse(req.params);
    const resolved = resolveToken(db, token);
    if (!resolved.ok) {
      return reply.code(resolved.status).send({ error: resolved.code, code: resolved.code });
    }
    const { def } = resolved.value;

    return reply.send({
      form_definition_id: def.id,
      name: def.name,
      slug: def.slug,
      version: def.version,
      fields_schema_json: JSON.parse(def.fields_schema_json) as Record<string, unknown>,
      layout_json: def.layout_json ? (JSON.parse(def.layout_json) as Record<string, unknown>) : null,
    });
  });

  // ------------------------------------------------------------------
  // POST /public/forms/:token/submit — record a submission. No auth.
  // ------------------------------------------------------------------
  app.post('/api/v1/public/forms/:token/submit', async (req, reply) => {
    const { token } = TokenParams.parse(req.params);
    const body = SubmitBody.parse(req.body);
    const resolved = resolveToken(db, token);
    if (!resolved.ok) {
      return reply.code(resolved.status).send({ error: resolved.code, code: resolved.code });
    }
    const { token: tokenRow, def } = resolved.value;

    const fields = parseFieldsSchema(def.fields_schema_json);
    const violation = validatePayload(fields, body.payload);
    if (violation) {
      return reply.code(400).send({ error: violation, code: 'validation_failed' });
    }

    const submissionId = newSubmissionId();
    let promotion: PromotionResult | null = null;
    try {
      db.transaction(() => {
        db.prepare(
          'INSERT INTO form_submissions (id, tenant_id, form_definition_id, payload_json, definition_version, source, processing_state) ' +
            "VALUES (?, ?, ?, ?, ?, 'public_link', 'pending')",
        ).run(submissionId, tokenRow.tenant_id, def.id, JSON.stringify(body.payload), def.version);
        db.prepare(
          'UPDATE form_invite_tokens SET submission_count = submission_count + 1 WHERE token = ? AND tenant_id = ?',
        ).run(tokenRow.token, tokenRow.tenant_id);

        // Spawn-bound form → auto-promote the submission into an entity +
        // context-linked job, atomically with the submission row.
        if (def.spawn_schema_id) {
          promotion = promote(db, tokenRow.tenant_id, def.spawn_schema_id, body.payload);
          db.prepare(
            "UPDATE form_submissions SET job_id = ?, entity_record_id = ?, processing_state = 'promoted' WHERE id = ? AND tenant_id = ?",
          ).run(promotion.jobId, promotion.entityId, submissionId, tokenRow.tenant_id);
        }
      })();
    } catch (err) {
      if (err instanceof SpawnMisconfigured) {
        return reply.code(422).send({ error: err.message, code: 'spawn_misconfigured' });
      }
      throw err;
    }

    // Broadcast AFTER commit — listeners (WS sockets) must never observe
    // uncommitted rows. Reuses the transition frame shape so any board that
    // refreshes on a realtime ping picks up the new job.
    if (promotion) {
      const p: PromotionResult = promotion;
      bus.broadcast({
        kind: 'transition',
        tenant_id: tokenRow.tenant_id,
        job_id: p.jobId,
        schema_id: p.schemaId,
        event_type: '__form_promote__',
        from_state: '',
        to_state: p.toState,
      });
    }

    const row = db
      .prepare('SELECT submitted_at FROM form_submissions WHERE id = ?')
      .get(submissionId) as { submitted_at: string };

    return reply.send({
      submission_id: submissionId,
      form_definition_id: def.id,
      definition_version: def.version,
      processing_state: promotion ? 'promoted' : 'pending',
      submitted_at: row.submitted_at,
      ...(promotion
        ? { job_id: (promotion as PromotionResult).jobId, entity_record_id: (promotion as PromotionResult).entityId }
        : {}),
    });
  });

  // ------------------------------------------------------------------
  // GET /tenant/forms/:form_definition_id/submissions — authenticated
  // raw intake ledger (NOT public; the global auth pre-handler applies).
  // The promoted jobs are read via /tenant/jobs; this is the submission
  // audit view, independent of promotion.
  // ------------------------------------------------------------------
  app.get('/api/v1/tenant/forms/:form_definition_id/submissions', async (req, reply) => {
    const { form_definition_id } = ListParams.parse(req.params);
    const { tenant_id } = ListQuery.parse(req.query);
    const rows = db
      .prepare(
        'SELECT id, processing_state, job_id, entity_record_id, submitted_at ' +
          'FROM form_submissions WHERE form_definition_id = ? AND tenant_id = ? ' +
          'ORDER BY submitted_at DESC, id DESC',
      )
      .all(form_definition_id, tenant_id);
    return reply.send({ submissions: rows });
  });
};

export default formsRoutes;
