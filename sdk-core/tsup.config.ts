/**
 * tsup — produces the publishable artifacts for `@fastyoke/sdk-core`.
 *
 * Inputs  : `src/index.ts` (the single public entry point).
 * Outputs : `dist/index.js` (ESM), `dist/index.cjs` (CJS),
 *           `dist/index.d.ts` (types), linked source maps.
 *
 * No framework externals — sdk-core is framework-agnostic. zod is bundled
 * (single tarball, no peer-install required).
 *
 * Layout note: unlike sister packages `@fastyoke/sdk` and `@fastyoke/next`
 * (which keep `index.ts` at the package root), sdk-core nests sources
 * under `src/` to keep `client/` + `types/` + `__tests__/` siblings
 * clearly separated. Spec lock: Phase F design doc §"Repo layout".
 */
import { defineConfig } from 'tsup';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  entry: [resolve(here, 'src/index.ts')],
  outDir: resolve(here, 'dist'),
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  treeshake: true,
  sourcemap: false,
  target: 'es2020',
  splitting: false,
});
