/**
 * Opens (or creates) the local-runtime SQLite database at the given
 * path. Idempotent — calling `openDb` twice against the same path
 * just returns two handles to the same file.
 *
 * If the database is empty, the bundled schema is applied. Foreign
 * keys are turned on (off by default in SQLite), and WAL journaling
 * is enabled so the sidecar's worker tick doesn't lock readers out.
 *
 * The schema text is read from `schema.sql` sitting next to this
 * file. `new URL('./schema.sql', import.meta.url)` resolves to the
 * right absolute path both in dev (running against src/) and after
 * tsc emits to dist/ (the build copies schema.sql into the same
 * directory; see package.json `scripts.build`).
 */
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Resolved path to the bundled v1 schema. */
export const SCHEMA_PATH = fileURLToPath(new URL('./schema.sql', import.meta.url));

/** Options for `openDb`. `:memory:` is the common test-only path. */
export interface OpenOptions {
  /** Filesystem path, or `:memory:` for an in-memory DB. */
  path: string;
  /** Skip the WAL pragma. Defaults to false; tests on `:memory:` need
   *  it true because WAL isn't supported on in-memory databases. */
  noWal?: boolean;
}

/**
 * Open (or create) a database. Applies the schema if the DB is empty.
 * Caller owns closing.
 */
export function openDb({ path, noWal = false }: OpenOptions): Database.Database {
  // `:memory:` databases never persist; auto-disable WAL there because
  // SQLite returns the journal_mode unchanged and emits a misleading
  // log line otherwise.
  const isMemory = path === ':memory:';
  const db = new Database(path);

  // Foreign keys are off by default in SQLite. Production turns them
  // on, so the local runtime mirrors the same constraint surface —
  // otherwise broken FK code would only fail in deployment.
  db.pragma('foreign_keys = ON');

  if (!noWal && !isMemory) {
    db.pragma('journal_mode = WAL');
  }

  applySchemaIfEmpty(db);
  return db;
}

/**
 * Apply the bundled `schema.sql` if no user tables exist yet.
 * Reads `sqlite_master` to detect the empty state — checking for a
 * specific table (`tenants` say) would race with partial migrations
 * if the file is ever corrupted mid-schema-apply.
 */
function applySchemaIfEmpty(db: Database.Database): void {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .get() as { c: number };
  if (row.c > 0) return;

  const schema = readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);
}
