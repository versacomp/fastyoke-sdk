/**
 * `npx fastyoke dev` — the sidecar boot path.
 *
 * Each test stands the server up against a tmpdir() project and
 * tears it down after. The boot-time SLA test (acceptance criterion
 * #3 in the M1 plan) lives here too — guards against creep as M2+
 * surfaces land.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runDev, DevLockError, DevConfigError } from '../dev';
import { runInit } from '../init';

let root: string;
let activeHandles: Array<{ shutdown: () => Promise<void> }> = [];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fastyoke-dev-test-'));
  runInit({ root, silent: true });
});

afterEach(async () => {
  for (const h of activeHandles) {
    await h.shutdown();
  }
  activeHandles = [];
  rmSync(root, { recursive: true, force: true });
});

/** Pick a random free port per test so a parallel suite doesn't
 *  collide on the default 8787. */
function randomPort(): number {
  return 30000 + Math.floor(Math.random() * 20000);
}

async function bootDev(opts: Parameters<typeof runDev>[0] = {}): Promise<Awaited<ReturnType<typeof runDev>>> {
  const handle = await runDev({
    root,
    port: randomPort(),
    logger: false,
    noWatch: true,
    ...opts,
  });
  activeHandles.push(handle);
  return handle;
}

describe('runDev', () => {
  it('boots the sidecar and responds to /api/v1/me/permissions', async () => {
    const { app } = await bootDev();
    const token = readFileSync(join(root, '.fastyoke', 'token'), 'utf8').trim();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/me/permissions',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ user_id: 'user-local', role: 'admin' });
  });

  it('writes the minted token to .fastyoke/token mode 0600', () => {
    return bootDev().then(() => {
      const tokenPath = join(root, '.fastyoke', 'token');
      expect(existsSync(tokenPath)).toBe(true);
      const { statSync } = require('node:fs') as typeof import('node:fs');
      const mode = statSync(tokenPath).mode & 0o777;
      expect(mode).toBe(0o600);
    });
  });

  it('refuses to start when another dev is already running (pidfile lock)', async () => {
    await bootDev();
    await expect(bootDev()).rejects.toBeInstanceOf(DevLockError);
  });

  it('overwrites a stale lockfile pointing at a dead pid', async () => {
    // Lay down a lock pointing at PID 999999 (almost certainly not
    // a live process). runDev should detect it as stale and
    // overwrite.
    writeFileSync(join(root, '.fastyoke', 'lock.pid'), '999999\n', 'utf8');
    const { app } = await bootDev();
    // No throw; the new lock should carry our own pid.
    const pid = readFileSync(join(root, '.fastyoke', 'lock.pid'), 'utf8').trim();
    expect(pid).toBe(String(process.pid));
    // App still responds.
    expect(app.server.listening).toBe(true);
  });

  it('releases the lock on shutdown', async () => {
    const handle = await bootDev();
    expect(existsSync(join(root, '.fastyoke', 'lock.pid'))).toBe(true);
    await handle.shutdown();
    // Filter handle out of the cleanup loop so the afterEach
    // doesn't double-shutdown (idempotent in code, just keeping the
    // test arithmetic clean).
    activeHandles = activeHandles.filter((h) => h !== handle);
    expect(existsSync(join(root, '.fastyoke', 'lock.pid'))).toBe(false);
  });

  it('throws DevConfigError when .fastyoke/ is missing', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'fastyoke-no-init-'));
    try {
      await expect(
        runDev({ root: empty, port: randomPort(), logger: false, noWatch: true }),
      ).rejects.toBeInstanceOf(DevConfigError);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('throws DevConfigError on a malformed config.json', async () => {
    writeFileSync(join(root, '.fastyoke', 'config.json'), '{ not valid json', 'utf8');
    await expect(bootDev()).rejects.toBeInstanceOf(DevConfigError);
  });

  it('boots in under 3 seconds (acceptance criterion #3)', async () => {
    // Re-init fresh project from a brand-new tmpdir to include
    // the DB-create + seed-apply cost on the cold path.
    const cold = mkdtempSync(join(tmpdir(), 'fastyoke-cold-'));
    runInit({ root: cold, silent: true });
    const t0 = Date.now();
    const handle = await runDev({
      root: cold,
      port: randomPort(),
      logger: false,
      noWatch: true,
    });
    const elapsed = Date.now() - t0;
    activeHandles.push(handle);
    expect(elapsed).toBeLessThan(3000);
    rmSync(cold, { recursive: true, force: true });
  });
});
