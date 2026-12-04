/**
 * Path resolution for the `.fastyoke/` directory.
 *
 * Every CLI command works against `process.cwd()` — the project the
 * user invoked `npx fastyoke` from. Centralised here so adding a new
 * file (the eventual `outbox/` for the SMTP stub, `recordings/` for
 * connector replay, …) is one line, not a scatter of joins.
 */
import { join } from 'node:path';

/** Resolve every path the CLI touches inside the given project root. */
export function projectPaths(root: string = process.cwd()): {
  root: string;
  dir: string;
  authKey: string;
  configJson: string;
  seedJson: string;
  db: string;
  uploads: string;
  lockPid: string;
  token: string;
  gitignore: string;
  packageJson: string;
} {
  const dir = join(root, '.fastyoke');
  return {
    root,
    dir,
    authKey: join(dir, 'auth.key'),
    configJson: join(dir, 'config.json'),
    seedJson: join(dir, 'seed.json'),
    db: join(dir, 'local.db'),
    uploads: join(dir, 'uploads'),
    lockPid: join(dir, 'lock.pid'),
    token: join(dir, 'token'),
    gitignore: join(root, '.gitignore'),
    packageJson: join(root, 'package.json'),
  };
}
