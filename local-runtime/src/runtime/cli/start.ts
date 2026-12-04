/**
 * `npx fastyoke start` — run the sidecar as a long-lived server.
 *
 * The same engine and boot path as `dev` (see dev.ts), with the
 * development conveniences taken out:
 *   - no token is minted on boot: clients hold tokens from
 *     `fastyoke token`, so a restart doesn't invalidate them;
 *   - seed.json is applied once at boot, not watched;
 *   - `--host` can bind an address other than loopback.
 *
 * It is still one process over one SQLite file: one node, one tenant.
 * The server speaks plain HTTP, so anything beyond loopback belongs
 * behind a TLS-terminating proxy.
 */
import { runServer, type DevHandle } from './dev.js';

export interface StartOptions {
  /** Override the cwd for tests. */
  root?: string;
  /** Override the port from config. */
  port?: number;
  /** Address to bind. Defaults to `127.0.0.1`. */
  host?: string;
  logger?: boolean | Record<string, unknown>;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export async function runStart(opts: StartOptions = {}): Promise<DevHandle> {
  const host = opts.host ?? '127.0.0.1';
  if (!LOOPBACK.has(host)) {
    console.warn(
      `[fastyoke] listening on ${host}: this server speaks plain HTTP. ` +
        'Put a TLS-terminating proxy in front of it before it faces a network.',
    );
  }
  return runServer({
    root: opts.root,
    port: opts.port,
    host,
    logger: opts.logger,
    writeToken: false,
    noWatch: true,
  });
}
