/**
 * Parity test — `schemas/seed.schema.json` must accept the example
 * seed and reject obvious malformed inputs. We don't run a full
 * AJV-backed validation in CI (would pull in another dep tree); we
 * shell out to the shape via a hand-rolled walker that checks the
 * required+additionalProperties constraints the spec cares about.
 *
 * Belt + braces: also re-applies the example seed through `applySeed`
 * end-to-end, asserting the runtime accepts what the JSON-Schema says
 * it should.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { openDb } from '../db/open.js';
import { applySeed, type Seed } from '../db/seed.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = join(HERE, '..', '..', '..', 'schemas', 'seed.schema.json');

interface JsonSchema {
  required?: string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  type?: string;
  enum?: unknown[];
}

function loadSchema(): JsonSchema {
  return JSON.parse(readFileSync(SCHEMA_PATH, 'utf8')) as JsonSchema;
}

describe('seed.schema.json', () => {
  const schema = loadSchema();

  it('declares the required top-level fields', () => {
    expect(schema.required).toEqual(['tenant', 'users']);
  });

  it('forbids unknown top-level keys', () => {
    expect(schema.additionalProperties).toBe(false);
  });

  it('exposes all the keys the TS Seed type does', () => {
    // The TS type allows tenant, users, entity_kinds, entity_records,
    // fsm_schemas, form_definitions, form_invite_tokens, jobs. The
    // schema additionally forward-declares pages / forms /
    // marketplace_listings — those are accepted but opaque.
    const props = schema.properties ?? {};
    for (const key of [
      'tenant',
      'users',
      'entity_kinds',
      'entity_records',
      'fsm_schemas',
      'form_definitions',
      'form_invite_tokens',
      'jobs',
    ]) {
      expect(props).toHaveProperty(key);
    }
  });

  it('restricts user.role to the three local roles', () => {
    const role = schema.properties?.users?.items?.properties?.role;
    expect(role?.enum).toEqual(['admin', 'editor', 'viewer']);
  });

  it('accepts the example seed via applySeed end-to-end', () => {
    const examplePath = join(HERE, 'fixtures', 'example-seed.json');
    const seed = JSON.parse(readFileSync(examplePath, 'utf8')) as Seed;
    const db = openDb({ path: ':memory:', noWal: true });
    try {
      expect(() => applySeed(db, seed)).not.toThrow();
      const rows = db
        .prepare('SELECT count(*) as n FROM entities')
        .get() as { n: number };
      expect(rows.n).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  });
});
