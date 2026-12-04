/**
 * FastYokePlugin — single Vue 3 plugin that provides the
 * `FastYokeClient` (from sdk-core) under a stable inject key.
 *
 * Usage:
 *   const client = createFastYokeClient({ tenantId, fetcher, baseUrl });
 *   createApp(App).use(FastYokePlugin, { client });
 *
 * Every composable in sdk-vue calls `inject(FASTYOKE_CLIENT_KEY)`.
 * If the key is missing, the composable throws a clear error — that
 * way callers see "did you forget to install FastYokePlugin?" at
 * useEntity() call time rather than a cryptic null-reference.
 *
 * `ssrSafeRealtime` defaults to true, which means the plugin install
 * itself does NOT open any realtime sockets — composables guard
 * their own onMounted hooks via `isBrowser()`. Set to false on
 * environments where the realtime client should never engage even
 * after hydration (`@fastyoke/sdk-nuxt` sets this in its server-side
 * module).
 */

import type { InjectionKey, Plugin } from 'vue';
import type { FastYokeClient } from '@fastyoke/sdk-core';

export interface FastYokePluginOptions {
  client: FastYokeClient;
  ssrSafeRealtime?: boolean;
}

export interface FastYokeInjected {
  client: FastYokeClient;
  ssrSafeRealtime: boolean;
}

export const FASTYOKE_CLIENT_KEY: InjectionKey<FastYokeInjected> = Symbol(
  'fastyoke.client',
);

export const FastYokePlugin: Plugin<FastYokePluginOptions> = {
  install(app, options) {
    if (!options || !options.client) {
      throw new Error(
        '[FastYokePlugin] options.client is required — pass the value from createFastYokeClient().',
      );
    }
    app.provide(FASTYOKE_CLIENT_KEY, {
      client: options.client,
      ssrSafeRealtime: options.ssrSafeRealtime ?? true,
    });
  },
};
