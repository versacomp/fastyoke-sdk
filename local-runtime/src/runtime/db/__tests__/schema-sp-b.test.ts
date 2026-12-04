import { describe, it, expect } from 'vitest';
import { openDb } from '../open.js';

describe('SP-B schema', () => {
  it('creates the transitions + forms tables', () => {
    const db = openDb({ path: ':memory:' });
    const names = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'",
    ).all().map((r: any) => r.name);
    for (const t of ['fsm_schemas','jobs','event_log','fsm_audit_logs',
                      'form_definitions','form_submissions','form_invite_tokens']) {
      expect(names).toContain(t);
    }
  });

  it('form_definitions has a nullable spawn_schema_id column', () => {
    const db = openDb({ path: ':memory:' });
    const cols = db
      .prepare('PRAGMA table_info(form_definitions)')
      .all() as Array<{ name: string; notnull: number }>;
    const spawn = cols.find((c) => c.name === 'spawn_schema_id');
    expect(spawn, 'spawn_schema_id column should exist').toBeDefined();
    expect(spawn!.notnull, 'spawn_schema_id must be nullable').toBe(0);
  });
});
