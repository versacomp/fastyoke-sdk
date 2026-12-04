/**
 * `npx fastyoke init` — scaffold a fresh project.
 *
 * Each test runs against a tmpdir() so the host filesystem stays
 * unchanged.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadConfig } from '../config';
import { openDb } from '../../db/open';
import { applySeed, type Seed } from '../../db/seed';
import { runInit } from '../init';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fastyoke-init-test-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('runInit', () => {
  it('creates .fastyoke/ with mode 0700', () => {
    const { paths, created } = runInit({ root, silent: true });
    expect(created).toBe(true);
    expect(existsSync(paths.dir)).toBe(true);
    const mode = statSync(paths.dir).mode & 0o777;
    expect(mode).toBe(0o700);
  });

  it('writes a 32-byte auth.key mode 0600', () => {
    const { paths } = runInit({ root, silent: true });
    expect(existsSync(paths.authKey)).toBe(true);
    const buf = readFileSync(paths.authKey);
    expect(buf.length).toBe(32);
    expect(statSync(paths.authKey).mode & 0o777).toBe(0o600);
  });

  it('writes config.json with default port + llm', () => {
    const { paths } = runInit({ root, silent: true });
    const cfg = loadConfig(paths.configJson);
    expect(cfg.port).toBe(8787);
    expect(cfg.llm).toBe('local-stub');
  });

  it('writes a seed.json with the starter customer kind', () => {
    const { paths } = runInit({ root, silent: true });
    const raw = readFileSync(paths.seedJson, 'utf8');
    const seed = JSON.parse(raw) as { entity_kinds: Array<{ name: string }> };
    expect(seed.entity_kinds.some((k) => k.name === 'customer')).toBe(true);
  });

  it('writes a seed.json with a demo FSM flow and a submittable form', () => {
    const { paths } = runInit({ root, silent: true });
    const raw = readFileSync(paths.seedJson, 'utf8');
    const seed = JSON.parse(raw) as Seed;

    expect(seed.fsm_schemas?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(seed.fsm_schemas?.[0]?.schema_json.transitions)).toBe(true);

    expect(seed.form_definitions?.length ?? 0).toBeGreaterThanOrEqual(1);
    const form = seed.form_definitions?.[0];
    expect(form).toBeDefined();

    expect(seed.form_invite_tokens?.length ?? 0).toBeGreaterThanOrEqual(1);
    const token = seed.form_invite_tokens?.[0];
    expect(token?.form_definition_id).toBe(form?.id);

    // The example seed must actually apply cleanly against the real
    // schema — this catches FK/shape mistakes the assertions above
    // wouldn't.
    const db = openDb({ path: ':memory:', noWal: true });
    applySeed(db, seed);

    const fsmCount = (
      db.prepare('SELECT COUNT(*) AS c FROM fsm_schemas').get() as { c: number }
    ).c;
    const formCount = (
      db.prepare('SELECT COUNT(*) AS c FROM form_definitions').get() as { c: number }
    ).c;
    const tokenCount = (
      db.prepare('SELECT COUNT(*) AS c FROM form_invite_tokens').get() as { c: number }
    ).c;
    expect(fsmCount).toBeGreaterThanOrEqual(1);
    expect(formCount).toBeGreaterThanOrEqual(1);
    expect(tokenCount).toBeGreaterThanOrEqual(1);
  });

  it('binds the demo form to the demo FSM so a submit auto-promotes', () => {
    const { paths } = runInit({ root, silent: true });
    const seed = JSON.parse(readFileSync(paths.seedJson, 'utf8')) as Seed;

    const form = seed.form_definitions?.[0];
    expect(form?.spawn_schema_id, 'demo form should be spawn-bound').toBeTruthy();

    const schema = seed.fsm_schemas?.find((s) => s.id === form?.spawn_schema_id);
    expect(schema, 'spawn_schema_id must reference a seeded schema').toBeDefined();

    // The schema's entity_name must be a seeded entity kind, else promote 422s.
    expect(seed.entity_kinds?.some((k) => k.name === schema?.entity_name)).toBe(true);

    // The binding survives applySeed (the column is persisted).
    const db = openDb({ path: ':memory:', noWal: true });
    applySeed(db, seed);
    const row = db
      .prepare('SELECT spawn_schema_id FROM form_definitions WHERE id = ?')
      .get(form?.id) as { spawn_schema_id: string | null };
    expect(row.spawn_schema_id).toBe(form?.spawn_schema_id);
  });

  it('creates .fastyoke/uploads/', () => {
    const { paths } = runInit({ root, silent: true });
    expect(existsSync(paths.uploads)).toBe(true);
  });

  it('appends gitignore entries (and creates .gitignore if missing)', () => {
    const { paths } = runInit({ root, silent: true });
    const gi = readFileSync(paths.gitignore, 'utf8');
    expect(gi).toMatch(/Added by fastyoke/);
    expect(gi).toMatch(/\.fastyoke\/auth\.key/);
    expect(gi).toMatch(/\.fastyoke\/local\.db/);
    expect(gi).toMatch(/\.fastyoke\/uploads\//);
    // seed.json must NOT be ignored — it's part of the project.
    expect(gi).not.toMatch(/\.fastyoke\/seed\.json/);
  });

  it('does not duplicate gitignore entries on re-init', () => {
    runInit({ root, silent: true });
    // Re-init: a no-op, but ensure gitignore stays single-entry.
    runInit({ root, silent: true });
    const gi = readFileSync(join(root, '.gitignore'), 'utf8');
    const headers = gi.match(/Added by fastyoke/g) ?? [];
    expect(headers.length).toBe(1);
  });

  it('is idempotent — re-running on an initialised project is a no-op', () => {
    const first = runInit({ root, silent: true });
    const second = runInit({ root, silent: true });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    // The auth.key should not have been overwritten.
    const a = readFileSync(first.paths.authKey);
    const b = readFileSync(second.paths.authKey);
    expect(b.equals(a)).toBe(true);
  });
});
