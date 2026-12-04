#!/usr/bin/env node
/**
 * Post-tsc asset copy.
 *
 * tsc only emits `.ts` → `.js` / `.d.ts`. The runtime needs the
 * bundled `schema.sql` and `__internal_tables.json` to live next to
 * the compiled `open.js` so `new URL('./schema.sql', import.meta.url)`
 * resolves at runtime under `dist/`.
 *
 * Keep this script dependency-free — Node 20+ has `fs.cpSync` which
 * is exactly what we need.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src');
const DIST = join(HERE, '..', 'dist');

if (!existsSync(DIST)) {
  mkdirSync(DIST, { recursive: true });
}

/** Build-time-only files that must NEVER be copied into the published
 *  `dist/`. `__internal_tables.json` is the production-table denylist:
 *  it is read only by `denylist.test.ts` (from `src/`), and it names
 *  internal production tables that must not ship in a public npm
 *  package. It has no runtime consumer — copying it would leak the very
 *  internals it exists to guard. See spec §9 / §20. */
const NEVER_SHIP = new Set(['__internal_tables.json']);

/** Copy every `.sql` and `.json` (except tsconfig.json and build-only
 *  files) from src/ to dist/ preserving directory structure. */
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) {
      // Skip __tests__ — those don't ship.
      if (entry === '__tests__') continue;
      walk(full);
      continue;
    }
    if (NEVER_SHIP.has(entry)) continue;
    if (!/\.(sql|json)$/.test(entry)) continue;
    const rel = relative(SRC, full);
    const out = join(DIST, rel);
    mkdirSync(dirname(out), { recursive: true });
    cpSync(full, out);
    console.log(`copied ${rel}`);
  }
}

walk(SRC);
