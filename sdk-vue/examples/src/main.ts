import { createApp } from 'vue';
import { createFastYokeClient } from '@fastyoke/sdk-core';
import { FastYokePlugin } from '@fastyoke/sdk-vue';
import App from './App.vue';

const client = createFastYokeClient({
  tenantId: 'demo-tenant',
  baseUrl: (import.meta as { env?: Record<string, string> }).env?.VITE_FASTYOKE_BASE_URL ?? 'http://localhost:3000',
  fetcher: fetch.bind(globalThis),
});

createApp(App).use(FastYokePlugin, { client }).mount('#app');
