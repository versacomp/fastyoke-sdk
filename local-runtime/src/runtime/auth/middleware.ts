/**
 * Fastify auth middleware — `preHandler` hook + per-route `requireScope`.
 *
 * The flow:
 *   1. `authPreHandler(key)` extracts the `Authorization: Bearer …`
 *      header, calls `verifyToken`, attaches the decoded claims to
 *      `request.user`. Missing or invalid token → 401.
 *   2. Route handlers (or per-route hooks) call `requireScope('foo')`
 *      to gate on RBAC. The role on `request.user` is checked against
 *      the scope map in `scopes.ts`. Denied → 403.
 *
 * The two hooks are split so an entire route plugin can register
 * `authPreHandler` once, then individual routes layer their own
 * `requireScope` on top — same pattern Fastify uses for `preHandler`
 * arrays.
 */
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';

import { InvalidTokenError, verifyToken, type LocalJwtClaims } from './jwt.js';
import { roleHasScope, type Scope } from './scopes.js';

// Augment the Fastify request type with our `user` field. Consumers
// importing this module pick up the type automatically; consumers
// that don't import this module never see it, which is what we want
// for the public SDK side.
declare module 'fastify' {
  interface FastifyRequest {
    user?: LocalJwtClaims;
  }
}

/** Public, unauthenticated routes — the end-customer-facing form
 *  surface (`GET /api/v1/public/forms/:token` and
 *  `POST /api/v1/public/forms/:token/submit`). Deliberately anchored
 *  to `/public/forms/` rather than all of `/api/v1/public` so a
 *  future addition under `/api/v1/public/*` doesn't silently inherit
 *  the auth bypass. */
export function isPublicPath(_method: string, url: string): boolean {
  // `url` may carry a query string; strip it before matching so
  // `?foo=bar` doesn't defeat the anchor. `method` is accepted for
  // symmetry with callers that branch on verb, but every public-forms
  // path is public regardless of method today.
  const path = url.split('?', 1)[0] ?? url;
  return /^\/api\/v1\/public\/forms\//.test(path);
}

/** Build a `preHandler` hook bound to a specific signing key. The
 *  key is read once at sidecar boot and never changes for the
 *  process's lifetime — see `key.ts` for the why. */
export function authPreHandler(key: Buffer): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (isPublicPath(request.method, request.url)) {
      return;
    }
    const header = request.headers['authorization'];
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      await reply.code(401).send({ error: 'missing or malformed Authorization header' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (token.length === 0) {
      await reply.code(401).send({ error: 'empty bearer token' });
      return;
    }
    try {
      const claims = await verifyToken(key, token);
      request.user = claims;
    } catch (e) {
      const reason = e instanceof InvalidTokenError ? e.reason : 'verify failed';
      await reply.code(401).send({ error: reason });
    }
  };
}

/** Gate a single route on a scope. Use as a per-route `preHandler`
 *  after `authPreHandler` has run. */
export function requireScope(scope: Scope | string): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = request.user;
    if (!user) {
      // The auth pre-handler should have ensured `user` is set —
      // landing here means a route declared `requireScope` but
      // skipped `authPreHandler` upstream. Treat as 401, not 403,
      // because the request really is unauthenticated.
      await reply.code(401).send({ error: 'unauthenticated' });
      return;
    }
    if (!roleHasScope(user.role, scope)) {
      await reply.code(403).send({
        error: `role '${user.role}' lacks scope '${scope}'`,
      });
    }
  };
}
