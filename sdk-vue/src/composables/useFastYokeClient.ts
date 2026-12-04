import { inject } from 'vue';
import type { FastYokeClient } from '@fastyoke/sdk-core';
import { FASTYOKE_CLIENT_KEY, type FastYokeInjected } from '../plugin';

/**
 * Returns the raw FastYokeClient handle. Throws if the FastYokePlugin
 * was never installed — that error is the single source of truth so
 * every other composable can call this once and forget about the
 * inject contract.
 */
export function useFastYokeClient(): FastYokeClient {
  const injected = inject<FastYokeInjected | undefined>(FASTYOKE_CLIENT_KEY);
  if (!injected) {
    throw new Error(
      "[sdk-vue] useFastYokeClient() called outside of <FastYokePlugin>. Did you forget `app.use(FastYokePlugin, { client })`?",
    );
  }
  return injected.client;
}

/** @internal — used by composables that need to know if SSR-safe realtime is disabled. */
export function useFastYokeInjected(): FastYokeInjected {
  const injected = inject<FastYokeInjected | undefined>(FASTYOKE_CLIENT_KEY);
  if (!injected) {
    throw new Error(
      "[sdk-vue] composable called outside of <FastYokePlugin>. Did you forget `app.use(FastYokePlugin, { client })`?",
    );
  }
  return injected;
}
