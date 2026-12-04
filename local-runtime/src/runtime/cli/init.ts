/**
 * `npx fastyoke init` — first-run scaffolding for a project.
 *
 * Idempotent: re-running on an initialised project is a no-op + a
 * one-line note. Creates `.fastyoke/` with mode 0700, generates the
 * JWT signing key, writes a default config.json and a starter
 * seed.json, and edits the project's .gitignore so secrets don't
 * leak into git.
 *
 * Does NOT install `fastyoke` as a dep — the assumption
 * is the dev already did `npm i fastyoke` before
 * invoking init. (Plan open-question #2.)
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { generateKey } from '../auth/key.js';
import { defaultConfig, writeConfig } from './config.js';
import { projectPaths } from './paths.js';

const STARTER_SEED = `{
  "tenant": { "id": "local", "name": "Local Project" },
  "users": [
    { "email": "local@fastyoke.dev", "role": "admin" }
  ],
  "entity_kinds": [
    {
      "name": "customer",
      "schema": {
        "fields": [
          { "key": "name", "type": "string" },
          { "key": "tier", "type": "string" }
        ]
      }
    },
    {
      "name": "Ticket",
      "schema": {
        "fields": [
          { "key": "title", "type": "string" },
          { "key": "priority", "type": "number" }
        ]
      }
    }
  ],
  "entity_records": {
    "customer": [
      { "id": "cust_acme", "data_payload": { "name": "Acme Co.", "tier": "pro" } },
      { "id": "cust_pied", "data_payload": { "name": "Pied Piper", "tier": "hobby" } }
    ],
    "Ticket": [
      { "id": "tick_1", "data_payload": { "title": "Welcome to FastYoke", "priority": 1 } }
    ]
  },
  "fsm_schemas": [
    {
      "id": "sch-ticket-flow",
      "name": "ticket-flow",
      "entity_name": "Ticket",
      "schema_json": {
        "initial_state": "open",
        "transitions": [
          { "event": "start", "from": "open", "to": "active" },
          { "event": "close", "from": "active", "to": "done" }
        ]
      }
    }
  ],
  "jobs": [
    {
      "id": "job-tick_1",
      "schema_id": "sch-ticket-flow",
      "current_state": "open",
      "context_record_id": "tick_1"
    }
  ],
  "form_definitions": [
    {
      "id": "fd-feedback",
      "name": "feedback",
      "slug": "feedback",
      "spawn_schema_id": "sch-ticket-flow",
      "fields_schema_json": {
        "fields": [
          { "key": "message", "type": "string", "required": true }
        ]
      }
    }
  ],
  "form_invite_tokens": [
    {
      "token": "demo",
      "form_definition_id": "fd-feedback"
    }
  ]
}
`;

/** Entries to add to .gitignore on init. `auth.key` carries the
 *  JWT signing key, `local.db` is the SQLite file, `uploads/` is
 *  per-project file attachments, `token` is the minted JWT,
 *  `lock.pid` is the dev-server PID lock. `seed.json` deliberately
 *  stays tracked — it's part of the project's source of truth. */
const GITIGNORE_ENTRIES = [
  '.fastyoke/auth.key',
  '.fastyoke/local.db',
  '.fastyoke/local.db-*',
  '.fastyoke/uploads/',
  '.fastyoke/token',
  '.fastyoke/lock.pid',
];

const GITIGNORE_HEADER = '# Added by fastyoke';

export interface InitOptions {
  /** Override the cwd for tests. */
  root?: string;
  /** Forwarded to the human-facing log. */
  silent?: boolean;
}

export interface InitResult {
  paths: ReturnType<typeof projectPaths>;
  created: boolean;
}

export function runInit(opts: InitOptions = {}): InitResult {
  const paths = projectPaths(opts.root);
  const log = opts.silent ? () => undefined : console.log;

  if (existsSync(paths.dir)) {
    log(`.fastyoke/ already exists at ${paths.dir}. Nothing to do.`);
    return { paths, created: false };
  }

  // 1. .fastyoke/ at mode 0700.
  mkdirSync(paths.dir, { recursive: true });
  try {
    chmodSync(paths.dir, 0o700);
  } catch {
    /* chmod is a no-op on Windows; the path is still per-user. */
  }
  mkdirSync(paths.uploads, { recursive: true });

  // 2. Per-project JWT signing key.
  generateKey(paths.authKey);

  // 3. Default config + a starter seed the dev can edit.
  writeConfig(paths.configJson, defaultConfig());
  writeFileSync(paths.seedJson, STARTER_SEED, 'utf8');

  // 4. Append gitignore entries.
  updateGitignore(paths.gitignore);

  log(`Initialised .fastyoke/ at ${paths.dir}`);
  log(`Next: \`npx fastyoke dev\` to boot the sidecar on port ${defaultConfig().port}.`);
  log('License: this package is shipped under the MIT license. See LICENSE for details.');

  return { paths, created: true };
}

/** Add the FastYoke ignore block to .gitignore, idempotent. */
function updateGitignore(path: string): void {
  let existing = '';
  if (existsSync(path)) {
    existing = readFileSync(path, 'utf8');
  }
  if (existing.includes(GITIGNORE_HEADER)) return;

  const trailingNewline = existing.length === 0 || existing.endsWith('\n') ? '' : '\n';
  const block = `${trailingNewline}\n${GITIGNORE_HEADER}\n${GITIGNORE_ENTRIES.join('\n')}\n`;
  writeFileSync(path, existing + block, 'utf8');
}
