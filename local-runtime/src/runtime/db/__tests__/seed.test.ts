/**
 * `applySeed` — inserts the seed JSON into a fresh database.
 * Idempotent (INSERT OR IGNORE everywhere); preserves dev edits on
 * re-apply.
 */
import { describe, expect, it } from 'vitest';
import { openDb } from '../open';
import { applySeed, type Seed } from '../seed';

const MINIMAL: Seed = {
  tenant: { id: 'local', name: 'Local Project' },
  users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
  entity_kinds: [
    { name: 'customer', schema: { fields: [{ key: 'name', type: 'string' }] } },
  ],
  entity_records: {
    customer: [
      { id: 'cust_acme', data_payload: { name: 'Acme Co.' } },
      { id: 'cust_pied', data_payload: { name: 'Pied Piper' } },
    ],
  },
};

describe('applySeed', () => {
  it('inserts tenant, roles, user, kind, and records', () => {
    const db = openDb({ path: ':memory:', noWal: true });
    applySeed(db, MINIMAL);

    const tenant = db.prepare('SELECT * FROM tenants').get() as { id: string; name: string };
    expect(tenant.id).toBe('local');

    const roles = (
      db.prepare('SELECT id FROM roles ORDER BY id').all() as Array<{ id: string }>
    ).map((r) => r.id);
    expect(roles).toEqual(['admin', 'editor', 'viewer']);

    const user = db
      .prepare('SELECT email, role_id FROM users WHERE email = ?')
      .get('local@fastyoke.dev') as { email: string; role_id: string };
    expect(user.role_id).toBe('admin');

    const kind = db
      .prepare('SELECT name, schema_json FROM entity_kinds WHERE name = ?')
      .get('customer') as { name: string; schema_json: string };
    expect(kind.name).toBe('customer');
    expect(JSON.parse(kind.schema_json)).toEqual({
      fields: [{ key: 'name', type: 'string' }],
    });

    const records = db
      .prepare("SELECT id, data_payload FROM entities WHERE entity_name = 'customer' ORDER BY id")
      .all() as Array<{ id: string; data_payload: string }>;
    expect(records.map((r) => r.id)).toEqual(['cust_acme', 'cust_pied']);
    expect(JSON.parse(records[0].data_payload)).toEqual({ name: 'Acme Co.' });

    db.close();
  });

  it('is idempotent — second apply does not error', () => {
    const db = openDb({ path: ':memory:', noWal: true });
    applySeed(db, MINIMAL);
    expect(() => applySeed(db, MINIMAL)).not.toThrow();
    db.close();
  });

  it('does not overwrite a dev edit on re-apply', () => {
    const db = openDb({ path: ':memory:', noWal: true });
    applySeed(db, MINIMAL);

    // Simulate a dev clicking through the UI and editing a record.
    db.prepare("UPDATE entities SET data_payload = ? WHERE id = 'cust_acme'").run(
      JSON.stringify({ name: 'Acme Corporation (renamed)' }),
    );

    // Re-apply the seed. The renamed record should survive — INSERT
    // OR IGNORE skips on PK collision.
    applySeed(db, MINIMAL);
    const row = db
      .prepare("SELECT data_payload FROM entities WHERE id = 'cust_acme'")
      .get() as { data_payload: string };
    expect(JSON.parse(row.data_payload)).toEqual({ name: 'Acme Corporation (renamed)' });

    db.close();
  });

  it('runs as a single transaction — partial seed never lands on FK violation', () => {
    const db = openDb({ path: ':memory:', noWal: true });
    const bad: Seed = {
      tenant: { id: 'local', name: 'Local Project' },
      users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
      entity_kinds: [
        { name: 'customer', schema: { fields: [] } },
      ],
      // Reference an entity kind that doesn't exist — FK violation.
      entity_records: {
        ghost_kind: [{ id: 'cust_x', data_payload: {} }],
      },
    };
    expect(() => applySeed(db, bad)).toThrow();
    // Nothing should have committed — the transaction rolled back.
    const tenantCount = (db.prepare('SELECT COUNT(*) AS c FROM tenants').get() as { c: number }).c;
    expect(tenantCount).toBe(0);
    db.close();
  });

  it('seeds the three built-in roles even when no users reference them', () => {
    // Defense in depth — roles always end up in the table, so the
    // sidecar's RBAC code can resolve `editor` and `viewer` even
    // before any user is promoted to either.
    const db = openDb({ path: ':memory:', noWal: true });
    applySeed(db, { tenant: { id: 'local', name: 'Local' }, users: [] });
    const count = (db.prepare('SELECT COUNT(*) AS c FROM roles').get() as { c: number }).c;
    expect(count).toBe(3);
    db.close();
  });

  it('seeds fsm_schemas, form_definitions, tokens, jobs idempotently', () => {
    const db = openDb({ path: ':memory:', noWal: true });
    const seed: Seed = {
      tenant: { id: 'local', name: 'Local' },
      users: [{ email: 'local@fastyoke.dev', role: 'admin' }],
      entity_kinds: [
        { name: 'Ticket', schema: { fields: [{ key: 'title', type: 'string' }] } },
      ],
      entity_records: {
        Ticket: [{ id: 'ent-1', data_payload: { title: 'x', priority: 5 } }],
      },
      fsm_schemas: [
        {
          id: 'sch-1',
          name: 'ticket-flow',
          entity_name: 'Ticket',
          schema_json: {
            initial_state: 'open',
            transitions: [{ event: 'start', from: 'open', to: 'active' }],
          },
        },
      ],
      form_definitions: [
        {
          id: 'fd-1',
          name: 'Intake',
          slug: 'intake',
          fields_schema_json: { fields: [{ key: 'email', type: 'string' }] },
        },
      ],
      form_invite_tokens: [
        { id: 'tok-1', token: 'abc', form_definition_id: 'fd-1', max_submissions: 3 },
      ],
      jobs: [
        { id: 'job-1', schema_id: 'sch-1', current_state: 'open', context_record_id: 'ent-1' },
      ],
    };
    applySeed(db, seed);
    applySeed(db, seed); // idempotent

    expect(db.prepare('SELECT COUNT(*) c FROM fsm_schemas').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) c FROM form_definitions').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) c FROM form_invite_tokens').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) c FROM jobs').get()).toEqual({ c: 1 });

    db.close();
  });
});
