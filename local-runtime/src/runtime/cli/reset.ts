/**
 * `npx fastyoke reset` — wipe the DB + uploads, leave the key,
 * config, and seed in place. Next `dev` rebuilds from `seed.json`.
 *
 * Prompts for confirmation on stdin (`yes/N`); skip with `--yes`.
 * The auth.key is intentionally NOT touched — regenerating it would
 * invalidate any minted token already in `.fastyoke/token`, which
 * would look like a leaked-key incident. If the operator actually
 * wants to rotate the key they should rm it by hand.
 */
import { existsSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';

import { projectPaths } from './paths.js';

export interface ResetOptions {
  /** Override the cwd for tests. */
  root?: string;
  /** Skip the stdin prompt. */
  yes?: boolean;
  /** Hide the human-facing log. Tests pass true; the CLI passes false. */
  silent?: boolean;
}

export async function runReset(opts: ResetOptions = {}): Promise<void> {
  const paths = projectPaths(opts.root);
  const log = opts.silent ? () => undefined : console.log;

  if (!existsSync(paths.dir)) {
    log(`.fastyoke/ not found at ${paths.dir}. Nothing to reset.`);
    return;
  }

  if (!opts.yes) {
    const ok = await confirm(
      `This will delete ${paths.db}, ${paths.uploads}/, and the minted token. ` +
        'Continue? [y/N] ',
    );
    if (!ok) {
      log('Aborted.');
      return;
    }
  }

  // Files SQLite may have created alongside local.db when the
  // sidecar was running (-shm, -wal). Match the glob loosely.
  for (const suffix of ['', '-shm', '-wal', '-journal']) {
    const path = paths.db + suffix;
    rmSync(path, { force: true });
  }
  rmSync(paths.uploads, { recursive: true, force: true });
  rmSync(paths.token, { force: true });
  rmSync(paths.lockPid, { force: true });

  log('Reset complete.');
  log('Next: `npx fastyoke dev` to rebuild from seed.json.');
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
