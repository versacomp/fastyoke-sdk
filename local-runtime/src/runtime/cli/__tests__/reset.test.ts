/**
 * `npx fastyoke reset` — wipes DB + uploads, leaves the key + config
 * + seed in place.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runInit } from '../init';
import { runReset } from '../reset';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fastyoke-reset-test-'));
  runInit({ root, silent: true });
  // Lay down the artefacts a normal `dev` run would create — the
  // test focuses on the wipe logic, not on whether `dev` actually
  // created them (that's covered elsewhere).
  writeFileSync(join(root, '.fastyoke', 'local.db'), 'fake db');
  writeFileSync(join(root, '.fastyoke', 'local.db-shm'), 'fake shm');
  writeFileSync(join(root, '.fastyoke', 'local.db-wal'), 'fake wal');
  writeFileSync(join(root, '.fastyoke', 'token'), 'tok');
  writeFileSync(join(root, '.fastyoke', 'lock.pid'), '999');
  writeFileSync(join(root, '.fastyoke', 'uploads', 'attachment-1.bin'), 'blob');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('runReset', () => {
  it('removes DB + sibling files + uploads + token + lock', async () => {
    await runReset({ root, yes: true, silent: true });

    expect(existsSync(join(root, '.fastyoke', 'local.db'))).toBe(false);
    expect(existsSync(join(root, '.fastyoke', 'local.db-shm'))).toBe(false);
    expect(existsSync(join(root, '.fastyoke', 'local.db-wal'))).toBe(false);
    expect(existsSync(join(root, '.fastyoke', 'token'))).toBe(false);
    expect(existsSync(join(root, '.fastyoke', 'lock.pid'))).toBe(false);
    expect(existsSync(join(root, '.fastyoke', 'uploads'))).toBe(false);
  });

  it('leaves the auth key, config, and seed in place', async () => {
    const keyBefore = readFileSync(join(root, '.fastyoke', 'auth.key'));
    const configBefore = readFileSync(join(root, '.fastyoke', 'config.json'), 'utf8');
    const seedBefore = readFileSync(join(root, '.fastyoke', 'seed.json'), 'utf8');

    await runReset({ root, yes: true, silent: true });

    expect(readFileSync(join(root, '.fastyoke', 'auth.key')).equals(keyBefore)).toBe(true);
    expect(readFileSync(join(root, '.fastyoke', 'config.json'), 'utf8')).toBe(configBefore);
    expect(readFileSync(join(root, '.fastyoke', 'seed.json'), 'utf8')).toBe(seedBefore);
  });

  it('is a no-op when .fastyoke/ does not exist', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'fastyoke-noop-'));
    try {
      await runReset({ root: empty, yes: true, silent: true });
      // No throw — and nothing was created either.
      expect(existsSync(join(empty, '.fastyoke'))).toBe(false);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
