/**
 * tsup — produces the publishable artifacts for `@fastyoke/sdk-vue`.
 *
 * Inputs  : `src/index.ts` (the single public entry point).
 * Outputs : `dist/index.js` (ESM), `dist/index.cjs` (CJS),
 *           `dist/index.d.ts` (types), linked source maps.
 *
 * unplugin-vue/esbuild compiles single-file components (.vue) on the
 * way through. Picked over the Vue-2-only `esbuild-vue` after the F.2
 * scaffold spike. vue + @fastyoke/sdk-core are externalised — consumers
 * bring their own via peer-dep resolution.
 *
 * Layout note: like sdk-core (Phase F.1), sources nest under `src/` to
 * keep `components/` + `composables/` + `internal/` + `__tests__/`
 * siblings clearly separated.
 */
import { defineConfig } from 'tsup';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vue from 'unplugin-vue/esbuild';
import type { Plugin } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * unplugin-vue emits `<style scoped>` blocks as virtual CSS imports
 * (`File.vue?vue&type=style&...&lang.css`). tsup's built-in postcss
 * plugin matches `\.css$` and tries to read these as real files, which
 * fails because they're virtual. We register an earlier esbuild plugin
 * that resolves the virtual path as external for the bundler, so the
 * styles are dropped from the publishable artifact — consumers theme
 * via the `--fy-*` CSS variable hooks each component exposes, not via
 * styles shipped from this package (mirrors the React SDK approach).
 */
const dropVueVirtualStyles: Plugin = {
  name: 'drop-vue-virtual-styles',
  setup(build) {
    build.onResolve({ filter: /\?vue&type=style/ }, (args) => ({
      path: args.path,
      external: true,
    }));
  },
};

export default defineConfig({
  entry: [resolve(here, 'src/index.ts')],
  outDir: resolve(here, 'dist'),
  format: ['esm', 'cjs'],
  // .d.ts emission is delegated to vue-tsc (see `build` script in
  // package.json). The rollup-dts engine tsup ships can't resolve the
  // `default` export of a `.vue` SFC; vue-tsc speaks SFC natively.
  dts: false,
  clean: true,
  treeshake: true,
  sourcemap: false,
  target: 'es2020',
  splitting: false,
  external: ['vue', '@fastyoke/sdk-core'],
  esbuildPlugins: [dropVueVirtualStyles, vue()],
});
