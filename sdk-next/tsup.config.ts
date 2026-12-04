/**
 * tsup — publishable artifacts for `@fastyoke/next`.
 *
 * Inputs  : `index.ts`.
 * Outputs : `dist/index.js` (ESM), `dist/index.cjs` (CJS),
 *           `dist/index.d.ts` (types), linked source maps.
 *
 * Externals: `@fastyoke/sdk` is a peer dependency — the consumer's
 * Next.js install brings the actual module. node:crypto is a Node
 * built-in (always external). zod is NOT used directly here; the
 * SDK already pins it for shared types.
 *
 * Target: Node 18 + Edge runtime — no DOM globals, no React
 * imports. The class wraps the SDK's REST clients which are
 * `fetch`-only and work in both runtimes.
 */
import { defineConfig } from 'tsup';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  entry: [resolve(here, 'index.ts')],
  outDir: resolve(here, 'dist'),
  format: ['esm', 'cjs'],
  // DTS generation needs the Node ambient types (`process`,
  // `Buffer`, `node:crypto`) and the DOM lib for the SDK's
  // `RequestInfo`/`Response`/`fetch` references it pulls in
  // transitively. Inlining the compilerOptions here keeps this
  // build self-contained — the package's own tsconfig.json still
  // serves IDE / `tsc -p sdk-next/tsconfig.json` workflows.
  dts: {
    resolve: true,
    compilerOptions: {
      lib: ['ES2020', 'DOM'],
      types: ['node'],
      moduleResolution: 'bundler',
      skipLibCheck: true,
    },
  },
  clean: true,
  treeshake: true,
  sourcemap: false,
  target: 'es2020',
  external: ['@fastyoke/sdk', 'node:crypto'],
  splitting: false,
});
