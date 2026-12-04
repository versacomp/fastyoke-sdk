/**
 * SSR-safety helpers. Every composable / component import path that
 * touches `window` or `WebSocket` must route through `isBrowser()`,
 * not raw `typeof window` checks (the latter is easy to misuse with
 * `globalThis` aliases).
 */

export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.document !== 'undefined';
}
