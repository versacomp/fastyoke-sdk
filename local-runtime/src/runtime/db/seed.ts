/**
 * Applies a parsed seed object to a fresh (or partially-populated)
 * local-runtime SQLite database. Idempotent — re-applying the same
 * seed is a no-op (INSERT OR IGNORE everywhere; rows the dev has
 * since edited stay edited).
 *
 * The seed schema is JSON-defined; the authoritative contract is
 * `seed.schema.json`. Beyond `tenant`, `users`, `entity_kinds`, and
 * `entity_records`, it also accepts `fsm_schemas`, `form_definitions`,
 * `form_invite_tokens`, and `jobs`. Later releases extend this with
 * `pages` and `marketplace_listings`.
 */
import type Database from 'better-sqlite3';

// ---------------------------------------------------------------------
// Types — kept inline rather than imported from a generated
// `seed-types.ts` module.
// ---------------------------------------------------------------------

export interface SeedTenant {
  id: string;
  name: string;
}

export interface SeedUser {
  email: string;
  /** One of the seeded role ids — `admin`, `editor`, `viewer`. */
  role: 'admin' | 'editor' | 'viewer';
  /** Optional explicit user id; defaults to `user-<role>-<index>`. */
  id?: string;
}

export interface SeedEntityKind {
  name: string;
  /** Opaque schema blob, validated by the route handler on write.
   *  Tests use a minimal `{ fields: [{ key, type }] }` shape; the
   *  authoritative schema is `seed.schema.json`. */
  schema: Record<string, unknown>;
}

export interface SeedEntityRecord {
  /** Stable id, used as the primary key. */
  id: string;
  data_payload: Record<string, unknown>;
}

export interface SeedFsmSchema {
  /** Optional explicit id; defaults to `sch-<index>`. */
  id?: string;
  name: string;
  /** Entity kind this workflow operates on, if any. */
  entity_name?: string;
  version?: number;
  schema_json: Record<string, unknown>;
}

export interface SeedFormDefinition {
  /** Optional explicit id; defaults to `fd-<index>`. */
  id?: string;
  name: string;
  slug: string;
  fields_schema_json: Record<string, unknown>;
  layout_json?: Record<string, unknown>;
  /** Optional spawn binding — an `fsm_schemas` id. When set, a public
   *  submission auto-promotes into an entity + context-linked job. */
  spawn_schema_id?: string;
}

export interface SeedFormInviteToken {
  /** Optional explicit id; defaults to `tok-<index>`. */
  id?: string;
  token: string;
  form_definition_id: string;
  expires_at?: string;
  max_submissions?: number;
}

export interface SeedJob {
  /** Optional explicit id; defaults to `job-<index>`. */
  id?: string;
  schema_id: string;
  current_state: string;
  context_record_id?: string;
}

/** Top-level seed shape accepted by `applySeed`. Future fields
 *  (`pages`, `marketplace_listings`) will be added by later phases
 *  without breaking existing consumers — they default to "nothing
 *  applied". */
export interface Seed {
  tenant: SeedTenant;
  users: SeedUser[];
  entity_kinds?: SeedEntityKind[];
  /** Keyed by `entity_name`. */
  entity_records?: Record<string, SeedEntityRecord[]>;
  fsm_schemas?: SeedFsmSchema[];
  form_definitions?: SeedFormDefinition[];
  form_invite_tokens?: SeedFormInviteToken[];
  jobs?: SeedJob[];
}

// ---------------------------------------------------------------------
// applySeed — orders the inserts so foreign keys resolve.
// ---------------------------------------------------------------------

/** Built-in roles applied on every fresh seed. Production has more
 *  granular roles; the local runtime ships only the three the spec
 *  acceptance criteria reference. */
const BUILTIN_ROLES = [
  { id: 'admin', name: 'Administrator' },
  { id: 'editor', name: 'Editor' },
  { id: 'viewer', name: 'Viewer' },
] as const;

export function applySeed(db: Database.Database, seed: Seed): void {
  const tx = db.transaction((): void => {
    // 1. Tenant — INSERT OR IGNORE so a re-apply doesn't fail on the
    //    PK collision but also doesn't overwrite a renamed tenant.
    db.prepare(
      'INSERT OR IGNORE INTO tenants (id, name) VALUES (?, ?)',
    ).run(seed.tenant.id, seed.tenant.name);

    // 2. Built-in roles.
    const roleStmt = db.prepare(
      'INSERT OR IGNORE INTO roles (id, name) VALUES (?, ?)',
    );
    for (const r of BUILTIN_ROLES) {
      roleStmt.run(r.id, r.name);
    }

    // 3. Users. Use the seed-provided id if present, otherwise mint
    //    `user-<email>` to keep the value deterministic across runs.
    const userStmt = db.prepare(
      'INSERT OR IGNORE INTO users (id, email, tenant_id, role_id) VALUES (?, ?, ?, ?)',
    );
    for (const u of seed.users) {
      const id = u.id ?? `user-${u.email}`;
      userStmt.run(id, u.email, seed.tenant.id, u.role);
    }

    // 4. Entity kinds.
    if (seed.entity_kinds && seed.entity_kinds.length > 0) {
      const kindStmt = db.prepare(
        'INSERT OR IGNORE INTO entity_kinds (name, schema_json, tenant_id) VALUES (?, ?, ?)',
      );
      for (const k of seed.entity_kinds) {
        kindStmt.run(k.name, JSON.stringify(k.schema), seed.tenant.id);
      }
    }

    // 5. Entity records — keyed by kind so the writer can validate FK
    //    resolution to entity_kinds.name as it goes.
    if (seed.entity_records) {
      const entityStmt = db.prepare(
        'INSERT OR IGNORE INTO entities (id, entity_name, tenant_id, data_payload) VALUES (?, ?, ?, ?)',
      );
      for (const [kindName, rows] of Object.entries(seed.entity_records)) {
        for (const row of rows) {
          entityStmt.run(
            row.id,
            kindName,
            seed.tenant.id,
            JSON.stringify(row.data_payload),
          );
        }
      }
    }

    // 6. FSM schemas — workflow definitions. Must land before `jobs`,
    //    which reference `schema_id`.
    if (seed.fsm_schemas && seed.fsm_schemas.length > 0) {
      const schemaStmt = db.prepare(
        'INSERT OR IGNORE INTO fsm_schemas (id, tenant_id, name, version, schema_json, is_active, entity_name) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      seed.fsm_schemas.forEach((s, i) => {
        schemaStmt.run(
          s.id ?? `sch-${i}`,
          seed.tenant.id,
          s.name,
          s.version ?? 1,
          JSON.stringify(s.schema_json),
          1,
          s.entity_name ?? null,
        );
      });
    }

    // 7. Form definitions — must land before `form_invite_tokens`,
    //    which reference `form_definition_id`.
    if (seed.form_definitions && seed.form_definitions.length > 0) {
      const formStmt = db.prepare(
        'INSERT OR IGNORE INTO form_definitions (id, tenant_id, name, slug, fields_schema_json, layout_json, status, spawn_schema_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      );
      seed.form_definitions.forEach((f, i) => {
        formStmt.run(
          f.id ?? `fd-${i}`,
          seed.tenant.id,
          f.name,
          f.slug,
          JSON.stringify(f.fields_schema_json),
          f.layout_json ? JSON.stringify(f.layout_json) : null,
          'published',
          f.spawn_schema_id ?? null,
        );
      });
    }

    // 8. Form invite tokens.
    if (seed.form_invite_tokens && seed.form_invite_tokens.length > 0) {
      const tokenStmt = db.prepare(
        'INSERT OR IGNORE INTO form_invite_tokens (id, tenant_id, token, form_definition_id, expires_at, max_submissions, submission_count) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      seed.form_invite_tokens.forEach((t, i) => {
        tokenStmt.run(
          t.id ?? `tok-${i}`,
          seed.tenant.id,
          t.token,
          t.form_definition_id,
          t.expires_at ?? null,
          t.max_submissions ?? null,
          0,
        );
      });
    }

    // 9. Jobs — reference `fsm_schemas` and, optionally, `entities`;
    //    must land after both.
    if (seed.jobs && seed.jobs.length > 0) {
      const jobStmt = db.prepare(
        'INSERT OR IGNORE INTO jobs (id, tenant_id, schema_id, current_state, context_record_id) VALUES (?, ?, ?, ?, ?)',
      );
      seed.jobs.forEach((j, i) => {
        jobStmt.run(
          j.id ?? `job-${i}`,
          seed.tenant.id,
          j.schema_id,
          j.current_state,
          j.context_record_id ?? null,
        );
      });
    }
  });
  tx();
}
