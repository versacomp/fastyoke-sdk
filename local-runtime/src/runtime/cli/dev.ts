/**
 * `npx fastyoke dev` and `npx fastyoke start` — boot the sidecar.
 *
 * `runServer` is the boot path both share; `runDev` and `runStart` (in
 * start.ts) set its options. `dev` is for building: it mints a fresh admin
 * token on every boot and re-applies seed.json on save. `start` is for
 * running: it leaves tokens to `fastyoke token`, applies the seed once, and
 * can bind an address other than loopback.
 *
 * Order of operations:
 *   1. Load `.fastyoke/config.json` (typed via zod; clear error on
 *      malformed file).
 *   2. Acquire the pidfile lock — refuse to start if another `dev`
 *      is already running against the same project.
 *   3. Open / create the DB; apply the bundled schema if empty.
 *   4. Apply `seed.json` (idempotent — dev edits survive).
 *   5. Load the signing key. `dev` only: mint a fresh admin token and
 *      write it to `.fastyoke/token`, mode 0600.
 *   6. Stand up the Fastify app via `createServer`, listen on the
 *      configured port and host.
 *   7. `dev` only: watch `seed.json` for additive diffs (debounced) —
 *      new rows land in the DB without a restart.
 *   8. On SIGINT / SIGTERM, release the lock and exit cleanly.
 */
import {
  chmodSync,
  existsSync,
  readFileSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from 'node:fs';
import type { FSWatcher } from 'node:fs';
import type { FastifyInstance } from 'fastify';

import { loadKey } from '../auth/key.js';
import { mintToken } from '../auth/jwt.js';
import { openDb } from '../db/open.js';
import { applySeed, type Seed } from '../db/seed.js';
import { createServer } from '../server.js';
import { loadConfig, type Config } from './config.js';
import { projectPaths } from './paths.js';

export interface ServerOptions extends DevOptions {
  /** Address to bind. Defaults to loopback, `127.0.0.1`. */
  host?: string;
  /** Mint an admin token on boot and write it to `.fastyoke/token`.
   *  `dev` does; `start` does not. Defaults to true. */
  writeToken?: boolean;
}

export interface DevOptions {
  /** Override the cwd for tests. */
  root?: string;
  /** Override the port from config. */
  port?: number;
  /** Pass to Fastify's logger — false for tests, true (or a Pino
   *  config object) when run from a real terminal. */
  logger?: boolean | Record<string, unknown>;
  /** Disable seed.json watching. Tests + ci use this to keep the
   *  process strictly one-shot. */
  noWatch?: boolean;
  /** Stop after listen() returns; used by the boot-time SLA test. */
  exitAfterReady?: boolean;
}

export interface DevHandle {
  /** The running Fastify instance. Tests use `.inject()` on it. */
  app: FastifyInstance;
  /** Resolved port the server is listening on. */
  port: number;
  /** Tears down everything: closes app, releases the lock, closes
   *  the DB, removes the watcher. Idempotent. */
  shutdown: () => Promise<void>;
}

export class DevLockError extends Error {
  constructor(pid: number, path: string) {
    super(
      `Another fastyoke server is already running for this project ` +
        `(pid ${pid}, lock ${path}). ` +
        'Stop it first, or delete the lock file if the process is gone.',
    );
    this.name = 'DevLockError';
  }
}

export class DevConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DevConfigError';
  }
}

export async function runDev(opts: DevOptions = {}): Promise<DevHandle> {
  return runServer(opts);
}

export async function runServer(opts: ServerOptions = {}): Promise<DevHandle> {
  const paths = projectPaths(opts.root);

  if (!existsSync(paths.dir)) {
    throw new DevConfigError(
      `.fastyoke/ not found at ${paths.dir}. Run \`npx fastyoke init\` first.`,
    );
  }

  // 1 — config
  let config: Config;
  try {
    config = loadConfig(paths.configJson);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new DevConfigError(
      `Failed to parse ${paths.configJson}: ${msg}`,
    );
  }
  const port = opts.port ?? config.port;

  // 2 — lock
  acquireLock(paths.lockPid);

  // 3 — DB (may have been created on a prior run; openDb is idempotent)
  const db = openDb({ path: paths.db });

  // 4 — seed (apply if seed.json exists; missing file is non-fatal —
  //     a project may want to maintain an empty seed)
  applySeedIfPresent(paths.seedJson, db);

  // 5 — key + token
  const key = loadKey(paths.authKey);
  if (opts.writeToken ?? true) {
    const token = await mintToken(key, {
      userId: 'user-local',
      role: 'admin',
    });
    writeFileSync(paths.token, token, 'utf8');
    try {
      chmodSync(paths.token, 0o600);
    } catch {
      /* non-POSIX platforms */
    }
  }

  // 6 — server
  const app = await createServer({ db, key, logger: opts.logger ?? false });
  let address: string;
  try {
    address = await app.listen({ port, host: opts.host ?? '127.0.0.1' });
  } catch (e) {
    // A port in use or an unbindable host must not leave the lock or the DB behind.
    await app.close();
    db.close();
    releaseLock(paths.lockPid);
    throw e;
  }
  if (!opts.logger) {
    console.log(`[fastyoke] ready on ${address}`);
  }

  // 7 — seed watcher
  let watcher: FSWatcher | undefined;
  if (!opts.noWatch && existsSync(paths.seedJson)) {
    watcher = watchSeed(paths.seedJson, db);
  }

  // 8 — signal handlers + shutdown
  let stopped = false;
  const shutdown = async (): Promise<void> => {
    if (stopped) return;
    stopped = true;
    if (watcher) watcher.close();
    await app.close();
    db.close();
    releaseLock(paths.lockPid);
  };
  const onSig = (sig: NodeJS.Signals): void => {
    if (!opts.logger) console.log(`\n[fastyoke] received ${sig}, shutting down...`);
    void shutdown().then(() => process.exit(0));
  };
  process.once('SIGINT', onSig);
  process.once('SIGTERM', onSig);

  return { app, port, shutdown };
}

// ---------------------------------------------------------------------
// Lock — pidfile-based mutual exclusion against multiple `dev`
// processes hitting the same project. `process.kill(pid, 0)` is the
// portable "is this process alive" probe; ESRCH means gone, EPERM
// means alive-but-not-ours-to-signal (still counts as alive).
// ---------------------------------------------------------------------

export function acquireLock(path: string): void {
  if (existsSync(path)) {
    const pid = Number.parseInt(readFileSync(path, 'utf8').trim(), 10);
    if (Number.isFinite(pid) && isProcessAlive(pid)) {
      throw new DevLockError(pid, path);
    }
    // Stale lock — owning process is gone. Quietly overwrite.
  }
  writeFileSync(path, String(process.pid), 'utf8');
}

export function releaseLock(path: string): void {
  if (!existsSync(path)) return;
  try {
    const pid = Number.parseInt(readFileSync(path, 'utf8').trim(), 10);
    // Defence: only delete our own lock, not somebody else's stale
    // file that landed there during shutdown.
    if (Number.isFinite(pid) && pid === process.pid) {
      rmSync(path, { force: true });
    }
  } catch {
    /* swallow — shutting down is best-effort */
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EPERM') return true;
    return false;
  }
}

// ---------------------------------------------------------------------
// Seed watching — debounced re-apply on save. Dev edits in the DB
// survive (applySeed uses INSERT OR IGNORE).
// ---------------------------------------------------------------------

function applySeedIfPresent(seedPath: string, db: ReturnType<typeof openDb>): void {
  if (!existsSync(seedPath)) return;
  const raw = readFileSync(seedPath, 'utf8');
  const parsed = JSON.parse(raw) as Seed;
  applySeed(db, parsed);
}

function watchSeed(seedPath: string, db: ReturnType<typeof openDb>): FSWatcher {
  let lastMtime = statSync(seedPath).mtimeMs;
  let timer: NodeJS.Timeout | null = null;
  const watcher = watch(seedPath, () => {
    // Debounce — editors often emit several events per save.
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      try {
        const st = statSync(seedPath);
        if (st.mtimeMs === lastMtime) return;
        lastMtime = st.mtimeMs;
        const raw = readFileSync(seedPath, 'utf8');
        const parsed = JSON.parse(raw) as Seed;
        applySeed(db, parsed);
        console.log(`[fastyoke] re-applied ${seedPath}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[fastyoke] seed re-apply failed: ${msg}`);
      }
    }, 150);
  });
  return watcher;
}
