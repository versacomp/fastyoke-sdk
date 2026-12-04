/**
 * Webhook handler factory.
 *
 * Returns a `(Request) => Promise<Response>` suitable for a Next.js
 * App Router Route Handler:
 *
 *   // app/api/fastyoke/webhook/route.ts
 *   import { FastYoke } from '@fastyoke/next';
 *   const yoke = new FastYoke();
 *   export const POST = yoke.webhook.handler({
 *     onTransition: async (event) => { ... },
 *   });
 *
 * Wire format:
 *   - Header `X-FastYoke-Signature: sha256=<lowercase-hex>` —
 *     HMAC-SHA-256 of the raw request body, secret is
 *     `FASTYOKE_WEBHOOK_SECRET` (injected automatically on install).
 *   - Body is the JSON envelope the FSM bridge dispatcher emits.
 *
 * Failure modes:
 *   400 — body isn't valid JSON.
 *   401 — signature missing OR invalid (constant-time compared,
 *         no body distinction so a 401 is the only signal).
 *   500 — `FASTYOKE_WEBHOOK_SECRET` unset (config error), or
 *         user code threw inside `onTransition` (body is a
 *         redacted "{ error: 'handler failed' }" — full trace
 *         goes to the function logs via console.error).
 *   200 — signature ok, body parsed, handler ran without throwing.
 *
 * Vercel's function timeout (default 6s) is the upper bound. The
 * handler doesn't enforce its own timeout — surfacing as 500 if
 * the user's code runs over is the platform's job, not ours.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Typed event passed to `onTransition`. Mirrors the JSON the
 * FSM bridge dispatcher emits. The FSM bridge owns the upstream
 * shape; this module mirrors it as a stable consumer contract.
 */
export interface FastYokeTransitionEvent {
  /** Stable id Vercel can use for idempotency on its side. */
  event_id: string;
  /** Job id the transition fired against. */
  job_id: string;
  /** State the job left. `null` for the bootstrap `__created__` row. */
  from_state: string | null;
  /** State the job arrived at. */
  to_state: string;
  /** Event type that fired the transition. */
  event_type: string;
  /** ISO timestamp the transition landed at. */
  timestamp: string;
  /**
   * Free-form per-event payload. The FSM action_queue pipeline
   * may attach arbitrary JSON (template-compiled at dispatch).
   */
  payload?: unknown;
}

export interface WebhookHandlerOptions {
  /** Called once per verified delivery. May be sync or async. */
  onTransition: (event: FastYokeTransitionEvent) => void | Promise<void>;
  /**
   * Override `FASTYOKE_WEBHOOK_SECRET` lookup. Tests use this;
   * production typically leaves it undefined and lets the env
   * var supply the secret.
   */
  secret?: string;
}

const SIGNATURE_HEADER = 'x-fastyoke-signature';
const SIGNATURE_PREFIX = 'sha256=';

/**
 * Build the route handler. The returned closure is reusable
 * across many requests — it captures the user's `onTransition`
 * + the env-var read for the signing secret, but no per-request
 * state.
 */
export function createWebhookHandler(
  options: WebhookHandlerOptions,
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const secret = options.secret ?? process.env.FASTYOKE_WEBHOOK_SECRET;
    if (!secret) {
      console.error(
        '[@fastyoke/next] FASTYOKE_WEBHOOK_SECRET is not set. The handler refuses ' +
          'every request until the env var lands. The install step injects this ' +
          'on Vercel automatically; for local dev, copy it from the install ' +
          'interstitial.',
      );
      return jsonResponse(500, { error: 'webhook secret not configured' });
    }

    const provided = req.headers.get(SIGNATURE_HEADER);
    if (!provided || !provided.startsWith(SIGNATURE_PREFIX)) {
      return jsonResponse(401, { error: 'missing or malformed signature' });
    }

    // Read the raw body BEFORE JSON parse — the signature covers
    // the byte-for-byte payload, not a re-serialized round-trip.
    const bodyText = await req.text();

    if (!verifySignature(secret, bodyText, provided.slice(SIGNATURE_PREFIX.length))) {
      return jsonResponse(401, { error: 'invalid signature' });
    }

    let event: FastYokeTransitionEvent;
    try {
      event = JSON.parse(bodyText) as FastYokeTransitionEvent;
    } catch (err) {
      return jsonResponse(400, {
        error: `invalid JSON body: ${err instanceof Error ? err.message : 'parse error'}`,
      });
    }

    try {
      await options.onTransition(event);
    } catch (err) {
      // Full trace to the function logs; redacted body to the
      // network. Vercel surfaces console.error in the dashboard.
      console.error('[@fastyoke/next] onTransition threw:', err);
      return jsonResponse(500, { error: 'handler failed' });
    }

    return jsonResponse(200, { ok: true });
  };
}

/**
 * Constant-time signature compare. Decodes the hex header,
 * recomputes HMAC-SHA-256 over the body, compares with
 * `timingSafeEqual`. Any error path returns false rather than
 * throwing — the caller turns it into a 401.
 */
export function verifySignature(secret: string, body: string, signatureHex: string): boolean {
  const expected = createHmac('sha256', secret).update(body, 'utf8').digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(signatureHex, 'hex');
  } catch {
    return false;
  }
  if (provided.length !== expected.length) {
    // timingSafeEqual demands equal-length inputs; a length
    // mismatch is the same as a sig mismatch from the caller's
    // perspective.
    return false;
  }
  try {
    return timingSafeEqual(provided, expected);
  } catch {
    return false;
  }
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
