/**
 * CLI dispatcher — wires the `commander` entry point to each verb.
 *
 * Ships `init`, `dev`, `start`, `token` (and `token rotate`), `reset`.
 *
 * `bin/cli.js` imports `main` from this module after Node sees the
 * shebang and calls into it. Tests can also import `main` and
 * exercise the dispatcher in-process.
 */
import { Command } from 'commander';

import { runDev, DevConfigError, DevLockError } from './dev.js';
import { runInit } from './init.js';
import { runReset } from './reset.js';
import { runStart } from './start.js';
import { runRotate, runToken } from './token.js';

/** Exit like `dev` does: 1 when another server holds the lock, 2 for a project or option problem. */
function exitOnKnownError(e: unknown): never {
  if (e instanceof DevLockError) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
  if (e instanceof DevConfigError) {
    console.error(`error: ${e.message}`);
    process.exit(2);
  }
  throw e;
}

/** Build (but don't parse) the program. Exposed so tests can wire
 *  it against a custom argv array. */
export function buildProgram(): Command {
  const program = new Command();
  program
    .name('fastyoke')
    .description(
      'Local-runtime CLI — boot a FastYoke sidecar against an on-disk SQLite DB.',
    );

  program
    .command('init')
    .description(
      'Scaffold .fastyoke/ in the current project (auth key, config, seed, .gitignore entries).',
    )
    .action(() => {
      runInit();
    });

  program
    .command('dev')
    .description('Boot the sidecar (Ctrl-C to stop).')
    .option('--port <port>', 'Override the port from config.json', (v) => Number.parseInt(v, 10))
    .action(async (opts: { port?: number }) => {
      try {
        await runDev({ port: opts.port, logger: true });
        // runDev returns once the server is listening. The signal
        // handlers it installs keep the process alive; nothing
        // more to do here.
      } catch (e) {
        exitOnKnownError(e);
      }
    });

  program
    .command('start')
    .description(
      'Run the server for production use: no token minted on boot, no seed watching, choice of bind address.',
    )
    .option('--port <port>', 'Override the port from config.json', (v) => Number.parseInt(v, 10))
    .option('--host <host>', 'Address to bind (default 127.0.0.1)')
    .action(async (opts: { port?: number; host?: string }) => {
      try {
        await runStart({ port: opts.port, host: opts.host, logger: true });
      } catch (e) {
        exitOnKnownError(e);
      }
    });

  // `--user` is checked by runToken rather than declared required:
  // commander checks a parent's required options for its subcommands
  // too, which would make `token rotate` demand a --user.
  const token = program
    .command('token')
    .description('Print a new token for a client of `fastyoke start` (requires --user).')
    .option('--user <id>', 'Who the token is for; the event log records it as the actor')
    .option('--role <role>', 'admin, editor or viewer', 'viewer')
    .option('--expires <lifetime>', 'Lifetime: 90d, 12h, 30m, or seconds', '30d')
    .action(async (opts: { user?: string; role: string; expires: string }) => {
      try {
        process.stdout.write(`${await runToken(opts)}\n`);
      } catch (e) {
        exitOnKnownError(e);
      }
    });

  token
    .command('rotate')
    .description('Replace the signing key, so every token issued so far stops working.')
    .option('-y, --yes', 'Skip the confirmation prompt')
    .action(async (opts: { yes?: boolean }) => {
      try {
        await runRotate({ yes: opts.yes });
      } catch (e) {
        exitOnKnownError(e);
      }
    });

  program
    .command('reset')
    .description('Wipe the local DB + uploads + token; leaves the auth key in place.')
    .option('-y, --yes', 'Skip the confirmation prompt')
    .action(async (opts: { yes?: boolean }) => {
      await runReset({ yes: opts.yes });
    });

  return program;
}

/** Entry point invoked by `bin/cli.js`. */
export async function main(argv: string[] = process.argv): Promise<void> {
  const program = buildProgram();
  await program.parseAsync(argv);
}
