/**
 * Shim so the `tsc`-driven `.d.ts` pass in tsup can resolve `.vue` SFC
 * imports. Each `.vue` file exports a Vue `DefineComponent` typed loosely
 * (the real prop types are emitted into the per-component bundle by
 * unplugin-vue at build time; the published `dist/index.d.ts` only needs
 * to know "this is a Vue component" to re-export it from the barrel).
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}
