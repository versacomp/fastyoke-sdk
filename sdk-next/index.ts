/**
 * `@fastyoke/next` — Next.js server-side ergonomics for FastYoke.
 *
 * Sister package to `@fastyoke/sdk`; published as a separate npm
 * package with a peer dep on `@fastyoke/sdk@^0.2.0`.
 *
 * Surface (full set documented inline on each export):
 *   - `FastYoke` — the entry-point class. Reads env vars injected
 *     on Vercel install: FASTYOKE_API_KEY,
 *     FASTYOKE_TENANT_ID, FASTYOKE_API_BASE.
 *   - Method handles: `.fsm(name)`, `.entities(name)`, `.files(id)`,
 *     `.publicLink({...})`.
 *   - `.webhook.handler(...)` — Route Handler factory for the
 *     bridge endpoint. Verifies HMAC-SHA-256 against
 *     FASTYOKE_WEBHOOK_SECRET.
 *   - `TierRefusalError` — typed exception for a future tier-gate
 *     refusal feature (forward-compat; this release ships the class
 *     definition but doesn't yet throw it).
 *
 * Server-only. Importing from a Client Component will fail at
 * runtime because `node:crypto` doesn't exist in the browser.
 */

export { FastYoke } from './src/client';
export type {
  FastYokeOptions,
  FsmHandle,
  EntitiesHandle,
  FilesHandle,
  PublicLinkOptions,
  PublicLinkResult,
} from './src/client';

export { createWebhookHandler, verifySignature } from './src/webhook';
export type { FastYokeTransitionEvent, WebhookHandlerOptions } from './src/webhook';

export { TierRefusalError } from './src/errors';
