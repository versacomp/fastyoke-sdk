/**
 * `npx fastyoke token` — mint a token for a client of `fastyoke start`.
 *
 * Signs with the project's `.fastyoke/auth.key`, like the admin token
 * `dev` writes, but with the role, user and lifetime the caller picks,
 * and prints it instead of writing a file. The user id is the token's
 * `sub`: it is the actor the event log records for an admin override,
 * so give each person or service its own.
 *
 * Every token signed with the key stays valid until it expires; there is
 * no per-token revocation. Keep lifetimes short enough to live with that.
 */
import { existsSync } from 'node:fs';

import { mintToken } from '../auth/jwt.js';
import { loadKey } from '../auth/key.js';
import type { Role } from '../auth/scopes.js';
import { DevConfigError } from './dev.js';
import { projectPaths } from './paths.js';

export const TOKEN_ROLES: readonly Role[] = ['admin', 'editor', 'viewer'];

export interface TokenOptions {
  /** Override the cwd for tests. */
  root?: string;
  role?: string;
  /** The token's `sub`. */
  user?: string;
  /** A lifetime: `90d`, `12h`, `30m`, or seconds. */
  expires?: string;
}

const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

/** `90d` → 7776000. A bare number is seconds. Throws on anything else. */
export function parseLifetime(text: string): number {
  const m = /^(\d+)([smhd]?)$/.exec(text.trim());
  const seconds = m ? Number(m[1]) * UNIT_SECONDS[m[2] || 's']! : NaN;
  if (!Number.isSafeInteger(seconds) || seconds <= 0) {
    throw new DevConfigError(
      `--expires ${JSON.stringify(text)}: give a positive lifetime such as 90d, 12h, 30m or 3600`,
    );
  }
  return seconds;
}

export async function runToken(opts: TokenOptions = {}): Promise<string> {
  const paths = projectPaths(opts.root);
  if (!existsSync(paths.authKey)) {
    throw new DevConfigError(
      `${paths.authKey} not found. Run \`npx fastyoke init\` first.`,
    );
  }
  const role = (opts.role ?? 'viewer') as Role;
  if (!TOKEN_ROLES.includes(role)) {
    throw new DevConfigError(`--role ${JSON.stringify(opts.role)}: use one of ${TOKEN_ROLES.join(', ')}`);
  }
  const user = opts.user?.trim();
  if (!user) {
    throw new DevConfigError('--user is required: the id the event log records for this token');
  }
  return mintToken(loadKey(paths.authKey), {
    userId: user,
    role,
    expiresInSec: parseLifetime(opts.expires ?? '30d'),
  });
}
