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
 * no per-token revocation. `fastyoke token rotate` revokes them all at once
 * by replacing the key.
 */
import { existsSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';

import { mintToken } from '../auth/jwt.js';
import { loadKey, rotateKey } from '../auth/key.js';
import type { Role } from '../auth/scopes.js';
import { acquireLock, DevConfigError, releaseLock } from './dev.js';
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

export interface RotateOptions {
  /** Override the cwd for tests. */
  root?: string;
  /** Skip the confirmation prompt. */
  yes?: boolean;
  /** Hide the human-facing log. Tests pass true. */
  silent?: boolean;
}

/**
 * `npx fastyoke token rotate` — replace `.fastyoke/auth.key`, so every
 * token issued so far stops verifying: the way to cut off a leaked token,
 * since tokens can't be revoked one at a time.
 *
 * Refuses while a server runs for the project: it holds the old key in
 * memory and would keep accepting old tokens until restarted. Holds the
 * server lock while it rotates so none can start mid-way. Deletes the
 * admin token `dev` wrote, which the new key no longer verifies.
 *
 * Returns false when the operator declines the prompt.
 */
export async function runRotate(opts: RotateOptions = {}): Promise<boolean> {
  const paths = projectPaths(opts.root);
  const log = opts.silent ? () => undefined : console.log;
  if (!existsSync(paths.authKey)) {
    throw new DevConfigError(
      `${paths.authKey} not found. Run \`npx fastyoke init\` first.`,
    );
  }

  acquireLock(paths.lockPid);
  try {
    if (!opts.yes) {
      const ok = await confirm(
        `This replaces ${paths.authKey}. Every token issued so far stops working, ` +
          'including the ones your clients hold. Continue? [y/N] ',
      );
      if (!ok) {
        log('Aborted.');
        return false;
      }
    }
    rotateKey(paths.authKey);
    rmSync(paths.token, { force: true });
  } finally {
    releaseLock(paths.lockPid);
  }

  log(`Rotated ${paths.authKey}. Every token issued before now is invalid.`);
  log('Next: mint new tokens with `npx fastyoke token --user <id>`, or run `npx fastyoke dev` for a fresh admin token.');
  return true;
}

async function confirm(prompt: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await new Promise<string>((resolve) => {
      rl.question(prompt, (a) => resolve(a));
    });
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}
