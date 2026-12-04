/**
 * Per-project JWT signing key — generated once at `init`, never
 * shipped, never bundled. Production validators reject local tokens
 * regardless (via the `iss: fastyoke-local` claim — see `jwt.ts`),
 * but treating the local key like a real secret keeps the discipline
 * around it correct.
 *
 * `generateKey` creates a fresh 32-byte random key at the given
 * path with mode 0600, refusing to overwrite an existing file
 * (a regenerated key would silently invalidate any minted tokens
 * already in `.fastyoke/token`, which could mask a leaked-key
 * incident on the developer's machine).
 *
 * `rotateKey` is the deliberate exception: `fastyoke token rotate`
 * replaces the key so every token signed with the old one stops
 * verifying.
 *
 * `loadKey` reads the key back; throws `KeyMissingError` if the
 * file isn't there. The CLI's `dev` command catches that and
 * surfaces a clear "run `npx fastyoke init` first" message.
 */
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

/** Length of the HS256 signing key, in bytes. 32 bytes = 256 bits
 *  matches the algorithm's full strength. */
const KEY_BYTES = 32;

/** Filesystem permissions for the key file: owner read/write only. */
const KEY_MODE = 0o600;

/** Thrown by `loadKey` when the key file is absent. The runtime
 *  catches this in the CLI boot path. */
export class KeyMissingError extends Error {
  constructor(path: string) {
    super(
      `Local-runtime JWT signing key not found at ${path}. ` +
        'Run `npx fastyoke init` to generate one.',
    );
    this.name = 'KeyMissingError';
  }
}

/**
 * Generate and persist a fresh signing key. Idempotent **only** in
 * the sense that calling `generateKey` against an existing path is a
 * no-op (we do not regenerate); the function returns the existing
 * key bytes in that case so the caller has a single happy path.
 *
 * Set `force: true` to overwrite — only used by tests that
 * deliberately want a fresh key on every run.
 */
export function generateKey(
  path: string,
  opts: { force?: boolean } = {},
): Buffer {
  if (existsSync(path) && !opts.force) {
    return loadKey(path);
  }
  const key = randomBytes(KEY_BYTES);
  // `writeFileSync` writes with the umask-applied default mode on
  // first creation, so apply 0600 explicitly afterwards. On systems
  // where chmod is a no-op (Windows under WSL config tweaks) we
  // accept the risk — the file is still local-only.
  writeFileSync(path, key);
  try {
    chmodSync(path, KEY_MODE);
  } catch {
    // chmod failure is non-fatal on platforms that don't support
    // POSIX modes. The key bytes are written either way.
  }
  return key;
}

/**
 * Read a previously-generated key from disk. Throws `KeyMissingError`
 * if the file does not exist. Other read errors (permissions,
 * truncated file) propagate as-is — they're recoverable by deleting
 * the file and re-running `init`, but that's a deliberate decision
 * the operator needs to make, not something the runtime should
 * paper over.
 */
export function loadKey(path: string): Buffer {
  if (!existsSync(path)) {
    throw new KeyMissingError(path);
  }
  const buf = readFileSync(path);
  if (buf.length !== KEY_BYTES) {
    // A truncated or corrupted key file would silently sign tokens
    // a downstream verifier rejects. Fail loud so the operator
    // notices on the next `dev` boot.
    throw new Error(
      `Local-runtime key at ${path} is ${buf.length} bytes — expected ${KEY_BYTES}. ` +
        'Delete the file and re-run `npx fastyoke init`.',
    );
  }
  return buf;
}

/**
 * Replace the key at `path` with a fresh one. The new key is written to a
 * sibling file with mode 0600 and renamed over the old one, so a crash
 * leaves either the old key or the new one, never a truncated file.
 * Throws `KeyMissingError` when there is no key to replace.
 */
export function rotateKey(path: string): Buffer {
  if (!existsSync(path)) {
    throw new KeyMissingError(path);
  }
  const key = randomBytes(KEY_BYTES);
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, key, { mode: KEY_MODE });
    try {
      chmodSync(tmp, KEY_MODE);
    } catch {
      // As in generateKey: non-POSIX platforms.
    }
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
  return key;
}
