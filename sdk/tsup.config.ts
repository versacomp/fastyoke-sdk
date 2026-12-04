/**
 * tsup — produces the publishable artifacts for `@fastyoke/sdk`.
 *
 * Inputs  : `index.ts` (the single public entry point).
 * Outputs : `dist/index.js` (ESM), `dist/index.cjs` (CJS),
 *           `dist/index.d.ts` (types), linked source maps.
 *
 * Externals: React family only. Peer deps — consumers bring their
 * own, and at runtime extensions resolve them via the host's import
 * map. zod is NOT external: it's an internal validation dep and we
 * prefer one self-contained tarball over asking every consumer to
 * install it.
 *
 * FsmViewer canvas deps (reactflow + elkjs) are force-BUNDLED via
 * `noExternal`, not shipped as consumer-installed peers. The barrel
 * transitively reaches the canvas (reactflow is a static import,
 * elkjs a dynamic one inside fsmLayout), and a bundler resolves the
 * whole reachable graph — so leaving them external breaks
 * `vite build` for EVERY consumer, canvas or not (the timeline-only
 * scaffold included). `splitting: true` keeps the bundled canvas +
 * its heavy deps in a separately-emitted lazy chunk that
 * timeline-only consumers never load at initial paint, while
 * `injectStyle` inlines reactflow's required base stylesheet
 * (`reactflow/dist/style.css`, the SDK's only CSS import) into that
 * chunk so consumers install and import nothing.
 *
 * Paths are resolved relative to THIS CONFIG FILE, not
 * `process.cwd()`. That way the same config works whether you run
 * tsup from `frontend/` (via `npm run build:sdk`) or from
 * `frontend/sdk/` (via `npm run build`).
 */
import { defineConfig } from 'tsup';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  entry: [resolve(here, 'index.ts')],
  outDir: resolve(here, 'dist'),
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  treeshake: true,
  sourcemap: false,
  target: 'es2020',
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react-router', 'react-router-dom'],
  // Force-bundle the FsmViewer canvas deps instead of externalising
  // them — see the header note. tsup externalises peerDependencies by
  // default, so this override is what actually pulls them into the
  // tarball; it also guards against a future stray peer/dep entry.
  noExternal: ['reactflow', 'elkjs'],
  // Inline reactflow's base stylesheet into the JS chunk so a bundled
  // reactflow needs no separate CSS import from the consumer.
  injectStyle: true,
  // Emit the lazily-imported canvas (+ its bundled reactflow/elkjs)
  // as its own chunk so timeline-only consumers don't ship it at
  // initial paint. Required for elkjs to be bundled at all: it's a
  // dynamic import, and esbuild can only relocate a dynamic import
  // into a chunk when splitting is on.
  splitting: true,
});
