/**
 * `/api/v1/tenant/entities/*` — CRUD for typed entity records.
 *
 * Same wire shape as production's tenant entities endpoints:
 *
 *   GET    /entities/:kind                      → { rows, total }
 *   GET    /entities/:kind/:id                  → EntityRecord
 *   POST   /entities/:kind        body: data    → EntityRecord (201)
 *   PATCH  /entities/:kind/:id    body: data    → EntityRecord
 *   DELETE /entities/:kind/:id                  → { deleted: true }
 *
 * RBAC gates (per the scopes map in `auth/scopes.ts`):
 *   - read endpoints require `entities.read`
 *   - POST + PATCH require `entities.write`
 *   - DELETE requires `entities.delete`
 *
 * The kind is resolved from the URL path against `entity_kinds`; a
 * 404 fires if the kind doesn't exist (mirrors production's "unknown
 * entity type" path). The `data_payload` is stored opaquely — schema
 * enforcement against `entity_kinds.schema_json` is a planned
 * follow-on; today the route accepts any JSON object and the caller
 * is responsible for shape.
 */
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { requireScope } from '../auth/middleware.js';
import { SCOPES } from '../auth/scopes.js';

const KindParams = z.object({ kind: z.string().min(1) });
const IdParams = z.object({ kind: z.string().min(1), id: z.string().min(1) });
const ListQuery = z.object({
  limit: z.coerce.number().int().positive().max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});
const CreateBody = z.object({
  /** Optional client-supplied id; otherwise the route mints one. */
  id: z.string().min(1).optional(),
  data_payload: z.record(z.unknown()),
});
const PatchBody = z.object({
  data_payload: z.record(z.unknown()),
});

interface EntityRow {
  id: string;
  entity_name: string;
  tenant_id: string;
  data_payload: string;
  created_at: string;
  updated_at: string;
}

interface EntityRecord {
  id: string;
  entity_name: string;
  data_payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

function toRecord(row: EntityRow): EntityRecord {
  return {
    id: row.id,
    entity_name: row.entity_name,
    data_payload: JSON.parse(row.data_payload) as Record<string, unknown>,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** RFC 4122 v4-shaped id. The local runtime doesn't need crypto-
 *  strength uniqueness — collision with a 16-byte random is
 *  effectively impossible at hobby-project record counts — but the
 *  shape matches production so consumers don't have to branch. */
function newEntityId(): string {
  // Node's `crypto.randomUUID` is available since Node 19. The
  // package engines field guarantees >= 20.
  return `ent-${crypto.randomUUID()}`;
}

/** Look up a kind row; throws a 404-shaped error if missing. */
function getKind(db: Database.Database, name: string, tenantId: string): { name: string } {
  const row = db
    .prepare(
      'SELECT name FROM entity_kinds WHERE name = ? AND tenant_id = ?',
    )
    .get(name, tenantId) as { name: string } | undefined;
  if (!row) {
    const err = new Error(`unknown entity_kind: ${name}`) as Error & { statusCode: number };
    err.statusCode = 404;
    throw err;
  }
  return row;
}

export interface EntitiesRouteOpts {
  db: Database.Database;
}

const entitiesRoutes: FastifyPluginAsync<EntitiesRouteOpts> = async (app, { db }) => {
  // ------------------------------------------------------------------
  // GET /entities/:kind — list with paging.
  // ------------------------------------------------------------------
  app.get(
    '/api/v1/tenant/entities/:kind',
    { preHandler: requireScope(SCOPES.ENTITIES_READ) },
    async (req, reply) => {
      const { kind } = KindParams.parse(req.params);
      const { limit = 50, offset = 0 } = ListQuery.parse(req.query);
      const tenantId = req.user!.tenant_id;
      getKind(db, kind, tenantId);

      const rows = db
        .prepare(
          'SELECT id, entity_name, tenant_id, data_payload, created_at, updated_at ' +
            'FROM entities WHERE entity_name = ? AND tenant_id = ? ' +
            'ORDER BY updated_at DESC LIMIT ? OFFSET ?',
        )
        .all(kind, tenantId, limit, offset) as EntityRow[];

      const total = (
        db
          .prepare(
            'SELECT COUNT(*) AS c FROM entities WHERE entity_name = ? AND tenant_id = ?',
          )
          .get(kind, tenantId) as { c: number }
      ).c;

      return reply.send({ rows: rows.map(toRecord), total });
    },
  );

  // ------------------------------------------------------------------
  // GET /entities/:kind/:id — single record.
  // ------------------------------------------------------------------
  app.get(
    '/api/v1/tenant/entities/:kind/:id',
    { preHandler: requireScope(SCOPES.ENTITIES_READ) },
    async (req, reply) => {
      const { kind, id } = IdParams.parse(req.params);
      const tenantId = req.user!.tenant_id;
      getKind(db, kind, tenantId);

      const row = db
        .prepare(
          'SELECT id, entity_name, tenant_id, data_payload, created_at, updated_at ' +
            'FROM entities WHERE id = ? AND entity_name = ? AND tenant_id = ?',
        )
        .get(id, kind, tenantId) as EntityRow | undefined;

      if (!row) {
        return reply.code(404).send({ error: 'not_found' });
      }
      return reply.send(toRecord(row));
    },
  );

  // ------------------------------------------------------------------
  // POST /entities/:kind — create.
  // ------------------------------------------------------------------
  app.post(
    '/api/v1/tenant/entities/:kind',
    { preHandler: requireScope(SCOPES.ENTITIES_WRITE) },
    async (req, reply) => {
      const { kind } = KindParams.parse(req.params);
      const body = CreateBody.parse(req.body);
      const tenantId = req.user!.tenant_id;
      getKind(db, kind, tenantId);

      const id = body.id ?? newEntityId();
      try {
        db.prepare(
          'INSERT INTO entities (id, entity_name, tenant_id, data_payload) VALUES (?, ?, ?, ?)',
        ).run(id, kind, tenantId, JSON.stringify(body.data_payload));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // SQLite reports primary-key collisions via "UNIQUE
        // constraint failed". Surface a 409 so the client can retry
        // with a different id rather than treating it as a
        // 500-class server error.
        if (msg.includes('UNIQUE constraint failed')) {
          return reply.code(409).send({ error: 'id_conflict' });
        }
        throw e;
      }

      const row = db
        .prepare(
          'SELECT id, entity_name, tenant_id, data_payload, created_at, updated_at ' +
            'FROM entities WHERE id = ?',
        )
        .get(id) as EntityRow;
      return reply.code(201).send(toRecord(row));
    },
  );

  // ------------------------------------------------------------------
  // PATCH /entities/:kind/:id — partial update (replaces data_payload
  // wholesale; granular merge is out of scope for now).
  // ------------------------------------------------------------------
  app.patch(
    '/api/v1/tenant/entities/:kind/:id',
    { preHandler: requireScope(SCOPES.ENTITIES_WRITE) },
    async (req, reply) => {
      const { kind, id } = IdParams.parse(req.params);
      const body = PatchBody.parse(req.body);
      const tenantId = req.user!.tenant_id;
      getKind(db, kind, tenantId);

      // Explicit updated_at bump in the UPDATE so the schema trigger
      // (which fires only when the column is unchanged by the
      // UPDATE statement) doesn't double-bump.
      const result = db
        .prepare(
          'UPDATE entities SET data_payload = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') ' +
            "WHERE id = ? AND entity_name = ? AND tenant_id = ?",
        )
        .run(JSON.stringify(body.data_payload), id, kind, tenantId);
      if (result.changes === 0) {
        return reply.code(404).send({ error: 'not_found' });
      }
      const row = db
        .prepare(
          'SELECT id, entity_name, tenant_id, data_payload, created_at, updated_at ' +
            'FROM entities WHERE id = ?',
        )
        .get(id) as EntityRow;
      return reply.send(toRecord(row));
    },
  );

  // ------------------------------------------------------------------
  // DELETE /entities/:kind/:id — hard delete.
  // ------------------------------------------------------------------
  app.delete(
    '/api/v1/tenant/entities/:kind/:id',
    { preHandler: requireScope(SCOPES.ENTITIES_DELETE) },
    async (req, reply) => {
      const { kind, id } = IdParams.parse(req.params);
      const tenantId = req.user!.tenant_id;
      getKind(db, kind, tenantId);

      const result = db
        .prepare(
          'DELETE FROM entities WHERE id = ? AND entity_name = ? AND tenant_id = ?',
        )
        .run(id, kind, tenantId);
      if (result.changes === 0) {
        return reply.code(404).send({ error: 'not_found' });
      }
      return reply.send({ deleted: true });
    },
  );
};

export default entitiesRoutes;
