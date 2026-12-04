-- Local-runtime SQLite schema (curated subset of production).
--
-- This file is the canonical v1 schema for `fastyoke`. It is
-- a hand-curated subset — only the tenant-visible tables that the local
-- sidecar serves over the wire. Everything else is deliberately
-- excluded, and a build-time denylist test fails the build if an
-- excluded name ever appears here.
--
-- tl;dr: the local runtime ships in a public npm package; only surface
-- we'd be comfortable having a competitor read should live here.
--
-- Migration history is NOT shipped. This file represents the current
-- state; future schema changes will land as additive `migrations/NNNN_*.sql`
-- in a separate phase.

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- tenants — one row for local mode (`'local'`), matches production
-- shape so the SDK doesn't need to special-case the wire contract.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenants (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------------
-- roles — system role catalog. Local mode is single-user but the SDK's
-- RBAC code paths still resolve role → scopes; ship the same three
-- system roles the production tenant carries.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------------
-- users — the single seeded `local@fastyoke.dev` user. `tenant_id` is
-- always `'local'` in local mode; the column carries the same shape as
-- production so multi-tenant code paths don't have to branch.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role_id     TEXT NOT NULL REFERENCES roles(id),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);

-- ---------------------------------------------------------------------
-- entity_kinds — zod-like field schemas, one per entity type. Seeded
-- from the project's `seed.json`.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS entity_kinds (
  name          TEXT PRIMARY KEY,
  schema_json   TEXT NOT NULL,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------------
-- entities — the records themselves. `data_payload` is opaque JSON
-- validated by the entity-kind's schema on write. Same wire shape as
-- production's `/api/v1/tenant/entities/*`.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS entities (
  id            TEXT PRIMARY KEY,
  entity_name   TEXT NOT NULL REFERENCES entity_kinds(name) ON DELETE CASCADE,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  data_payload  TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_entities_kind ON entities(entity_name);
CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_entities_tenant ON entities(tenant_id);

-- ---------------------------------------------------------------------
-- Trigger: keep entities.updated_at fresh on every UPDATE so the
-- master-detail list ordering (the most-recently-updated record at
-- the top) just works without the route handler having to remember.
-- ---------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_entities_updated_at
AFTER UPDATE ON entities
FOR EACH ROW
WHEN OLD.updated_at = NEW.updated_at  -- skip if the row already bumped it explicitly
BEGIN
  UPDATE entities
  SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE id = NEW.id;
END;

-- ---------------------------------------------------------------------
-- fsm_schemas — workflow definitions (append-only in spirit; seeded).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fsm_schemas (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  version      INTEGER NOT NULL DEFAULT 1,
  schema_json  TEXT NOT NULL,
  is_active    INTEGER NOT NULL DEFAULT 1,
  entity_name  TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_fsm_schemas_tenant ON fsm_schemas(tenant_id);

CREATE TABLE IF NOT EXISTS jobs (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  schema_id          TEXT NOT NULL REFERENCES fsm_schemas(id),
  current_state      TEXT NOT NULL,
  context_record_id  TEXT REFERENCES entities(id),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_jobs_tenant ON jobs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_jobs_context ON jobs(context_record_id);

CREATE TABLE IF NOT EXISTS event_log (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_type  TEXT NOT NULL,
  from_state  TEXT,
  to_state    TEXT,
  actor       TEXT,
  reason      TEXT,
  timestamp   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_event_log_job ON event_log(job_id);

CREATE TABLE IF NOT EXISTS fsm_audit_logs (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_id        TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  event_log_id  TEXT NOT NULL REFERENCES event_log(id) ON DELETE CASCADE,
  from_state    TEXT,
  to_state      TEXT,
  event_type    TEXT NOT NULL,
  payload_before TEXT,
  payload_after  TEXT,
  timestamp     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_fsm_audit_job ON fsm_audit_logs(job_id);
CREATE INDEX IF NOT EXISTS idx_fsm_audit_tenant ON fsm_audit_logs(tenant_id);

CREATE TABLE IF NOT EXISTS form_definitions (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  slug               TEXT NOT NULL,
  fields_schema_json TEXT NOT NULL,
  layout_json        TEXT,
  status             TEXT NOT NULL DEFAULT 'published',
  version            INTEGER NOT NULL DEFAULT 1,
  -- Optional spawn binding: when set, a public submission to this form
  -- auto-promotes into an entity (kind = the schema's entity_name) + a
  -- context-linked job. NULL = write-only submit (the original behaviour).
  spawn_schema_id    TEXT REFERENCES fsm_schemas(id),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_form_defs_tenant ON form_definitions(tenant_id);

CREATE TABLE IF NOT EXISTS form_submissions (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  form_definition_id TEXT NOT NULL REFERENCES form_definitions(id) ON DELETE CASCADE,
  payload_json       TEXT NOT NULL,
  definition_version INTEGER NOT NULL DEFAULT 1,
  submitted_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  source             TEXT NOT NULL DEFAULT 'public_link',
  processing_state   TEXT NOT NULL DEFAULT 'pending',
  job_id             TEXT,
  entity_record_id   TEXT
);
CREATE INDEX IF NOT EXISTS idx_form_subs_def ON form_submissions(form_definition_id);

CREATE TABLE IF NOT EXISTS form_invite_tokens (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  token              TEXT NOT NULL UNIQUE,
  form_definition_id TEXT NOT NULL REFERENCES form_definitions(id) ON DELETE CASCADE,
  expires_at         TEXT,
  max_submissions    INTEGER,
  submission_count   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_form_tokens_token ON form_invite_tokens(token);
