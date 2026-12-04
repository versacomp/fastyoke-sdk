/**
 * `npx fastyoke start` and `npx fastyoke token` — the production pair.
 *
 * `start` boots the same server as `dev` without minting a token or
 * watching the seed; `token` mints the tokens its clients hold.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DevConfigError, DevLockError, runDev } from '../dev';
import { runInit } from '../init';
import { runStart } from '../start';
import { parseLifetime, runRotate, runToken } from '../token';

let root: string;
let handles: Array<{ shutdown: () => Promise<void> }> = [];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fastyoke-start-test-'));
  runInit({ root, silent: true });
});

afterEach(async () => {
  for (const h of handles) await h.shutdown();
  handles = [];
  rmSync(root, { recursive: true, force: true });
});

const randomPort = () => 30000 + Math.floor(Math.random() * 20000);

async function boot(opts: Parameters<typeof runStart>[0] = {}) {
  const handle = await runStart({ root, port: randomPort(), logger: false, ...opts });
  handles.push(handle);
  return handle;
}

function decode(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('runStart', () => {
  it('serves a client holding a token from `fastyoke token`', async () => {
    const { app } = await boot();
    const token = await runToken({ root, user: 'ops@example.com', role: 'editor' });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/me/permissions',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ user_id: 'ops@example.com', role: 'editor' });
  });

  it('mints no token on boot, so a restart leaves existing clients alone', async () => {
    rmSync(join(root, '.fastyoke', 'token'), { force: true });
    await boot();
    expect(existsSync(join(root, '.fastyoke', 'token'))).toBe(false);
  });

  it('binds the host it is given', async () => {
    const { app } = await boot({ host: '127.0.0.1' });
    const address = app.server.address();
    expect(typeof address === 'object' && address?.address).toBe('127.0.0.1');
  });

  it('shares the lock with dev: one server per project', async () => {
    const port = randomPort();
    handles.push(await runDev({ root, port, logger: false, noWatch: true }));
    await expect(boot()).rejects.toBeInstanceOf(DevLockError);
  });

  it('releases the lock when it cannot bind, so the next start succeeds', async () => {
    // Hold the port with a plain server so the bind itself fails. The lock
    // names this process, which is alive, so a leaked lock would refuse
    // the retry with DevLockError.
    const port = randomPort();
    const { createServer } = await import('node:net');
    const holder = createServer().listen(port, '127.0.0.1');
    await new Promise((r) => holder.once('listening', r));
    await expect(runStart({ root, port, logger: false })).rejects.toThrow(/EADDRINUSE/);
    await new Promise((r) => holder.close(r));
    await boot({ port });
  });

  it('applies the seed once at boot', async () => {
    const { app } = await boot();
    const token = await runToken({ root, user: 'reader', role: 'viewer' });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tenant/jobs?tenant_id=local',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('runToken', () => {
  it('signs the role, user and lifetime asked for', async () => {
    const claims = decode(await runToken({ root, user: 'svc-dispatch', role: 'admin', expires: '12h' }));
    expect(claims).toMatchObject({ sub: 'svc-dispatch', role: 'admin', tenant_id: 'local', iss: 'fastyoke-local' });
    expect((claims.exp as number) - (claims.iat as number)).toBe(12 * 3600);
  });

  it('defaults to a viewer token for 30 days', async () => {
    const claims = decode(await runToken({ root, user: 'reader' }));
    expect(claims.role).toBe('viewer');
    expect((claims.exp as number) - (claims.iat as number)).toBe(30 * 86400);
  });

  it('requires a user and a known role', async () => {
    await expect(runToken({ root, user: ' ' })).rejects.toBeInstanceOf(DevConfigError);
    await expect(runToken({ root, user: 'x', role: 'owner' })).rejects.toBeInstanceOf(DevConfigError);
  });

  it('needs an initialised project', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'fastyoke-token-empty-'));
    try {
      await expect(runToken({ root: empty, user: 'x' })).rejects.toThrow(/fastyoke init/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

describe('parseLifetime', () => {
  it('reads days, hours, minutes and bare seconds', () => {
    expect(parseLifetime('90d')).toBe(90 * 86400);
    expect(parseLifetime('12h')).toBe(43200);
    expect(parseLifetime('30m')).toBe(1800);
    expect(parseLifetime('3600')).toBe(3600);
  });

  it('rejects zero, negatives and other units', () => {
    for (const bad of ['0', '-5', '1w', 'soon', '']) {
      expect(() => parseLifetime(bad)).toThrow(DevConfigError);
    }
  });
});

describe('runRotate', () => {
  const keyPath = () => join(root, '.fastyoke', 'auth.key');

  async function status(app: Awaited<ReturnType<typeof boot>>['app'], token: string): Promise<number> {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/me/permissions',
      headers: { authorization: `Bearer ${token}` },
    });
    return res.statusCode;
  }

  it('invalidates every token issued before it, and new ones work', async () => {
    const old = await runToken({ root, user: 'ops', role: 'admin' });
    expect(await runRotate({ root, yes: true, silent: true })).toBe(true);
    const fresh = await runToken({ root, user: 'ops', role: 'admin' });
    const { app } = await boot();
    expect(await status(app, old)).toBe(401);
    expect(await status(app, fresh)).toBe(200);
  });

  it('writes a new 32-byte key, mode 0600, with no temp file left over', async () => {
    const before = readFileSync(keyPath());
    await runRotate({ root, yes: true, silent: true });
    const after = readFileSync(keyPath());
    expect(after).toHaveLength(32);
    expect(after.equals(before)).toBe(false);
    if (process.platform !== 'win32') expect(statSync(keyPath()).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(root, '.fastyoke')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('refuses while a server runs for the project, and leaves the key alone', async () => {
    const before = readFileSync(keyPath());
    await boot();
    await expect(runRotate({ root, yes: true, silent: true })).rejects.toBeInstanceOf(DevLockError);
    expect(readFileSync(keyPath()).equals(before)).toBe(true);
  });

  it("deletes dev's admin token, which the new key no longer verifies", async () => {
    writeFileSync(join(root, '.fastyoke', 'token'), 'stale');
    await runRotate({ root, yes: true, silent: true });
    expect(existsSync(join(root, '.fastyoke', 'token'))).toBe(false);
  });

  it('releases the lock, so a server can start right after', async () => {
    await runRotate({ root, yes: true, silent: true });
    expect(existsSync(join(root, '.fastyoke', 'lock.pid'))).toBe(false);
    await boot();
  });

  it('needs an initialised project', async () => {
    rmSync(keyPath());
    await expect(runRotate({ root, yes: true, silent: true })).rejects.toThrow(/fastyoke init/);
  });
});
