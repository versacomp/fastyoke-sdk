/**
 * Sidecar server factory.
 *
 * `createServer({ db, key })` builds a Fastify app, wires the auth
 * pre-handler, mounts every route plugin (`/api/v1/tenant/entities/*`,
 * `/api/v1/tenant/jobs/*`, `/api/v1/public/forms/*`, `/api/v1/me/permissions`,
 * `/api/v1/ws`), and returns the configured instance.
 *
 * The factory does **not** call `listen()` — that's the CLI's job.
 * Keeping the factory listen-free lets tests use
 * `app.inject()` for fast in-process requests with no port binding.
 * The one exception is the WebSocket route: `app.inject()` cannot
 * upgrade a connection, so exercising `/api/v1/ws` end-to-end needs a
 * real `listen({ port: 0 })` — see `server.sp-b.test.ts`.
 *
 * Error responses follow the production shape: `{ error: string,
 * code?: string }`. The default Fastify error handler is replaced
 * so unhandled throws are surfaced as 500s with the same shape
 * instead of Fastify's verbose default.
 */
import type Database from 'better-sqlite3';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

import { authPreHandler } from './auth/middleware.js';
import entitiesRoutes from './routes/entities.js';
import formsRoutes from './routes/forms.js';
import jobsRoutes from './routes/jobs.js';
import meRoutes from './routes/me.js';
import wsRoutes from './routes/ws.js';
import { RealtimeBus } from './realtime/bus.js';

// Augment FastifyInstance so `app.decorate('realtimeBus', bus)` below
// is visible to consumers (tests) without an `as` cast.
declare module 'fastify' {
  interface FastifyInstance {
    realtimeBus: RealtimeBus;
  }
}

export interface CreateServerOptions {
  /** Already-opened DB. The factory does not own the lifecycle —
   *  caller closes it when the process exits. */
  db: Database.Database;
  /** HS256 signing key loaded by `auth/key.ts`. */
  key: Buffer;
  /** Pass through to Fastify's `logger` option. `false` is the test
   *  default; CLI boots with a pino logger. */
  logger?: boolean | Record<string, unknown>;
}

export async function createServer(
  opts: CreateServerOptions,
): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false });

  // Replace the default error handler so unhandled throws follow
  // the shape the SDK expects (`{ error }` body) instead of
  // Fastify's verbose `{ statusCode, error, message }`. Validation
  // errors from zod's parse() throw ZodError; we surface those as
  // 400s with the first issue's path + message so the SDK consumer
  // gets actionable feedback without leaking a stack trace.
  app.setErrorHandler(async (err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const path = first?.path?.join('.') ?? '';
      const msg = first?.message ?? 'invalid_request';
      return reply.code(400).send({ error: path ? `${path}: ${msg}` : msg });
    }
    const statusCode =
      typeof (err as FastifyError).statusCode === 'number'
        ? (err as FastifyError).statusCode!
        : 500;
    if (statusCode >= 500) {
      req.log.error({ err }, 'unhandled error');
    }
    return reply.code(statusCode).send({
      error: err.message || 'internal_error',
    });
  });

  // Every route runs auth except the public-forms surface
  // (`isPublicPath`, bypassed inside `authPreHandler` itself) and the
  // WebSocket upgrade (`/api/v1/ws`, exempted just below) — the WS
  // route authenticates via a `token` query param instead of a
  // Bearer header, since browsers cannot set custom headers on a
  // WebSocket handshake. If the global preHandler ran on the upgrade
  // request it would 401 before `wsRoutes` ever saw the connection,
  // so the hook must skip that one path specifically and nothing
  // else.
  const globalAuth = authPreHandler(opts.key);
  app.addHook('preHandler', async (req, reply) => {
    if (req.url.split('?', 1)[0] === '/api/v1/ws') {
      return;
    }
    await globalAuth.call(app, req, reply, () => {
      // authPreHandler is implemented as an async function and never
      // calls `done` — this satisfies the wider `preHandlerHookHandler`
      // call signature only.
    });
  });

  // One bus shared by the jobs transition/cancel handlers (which
  // broadcast on it) and the WebSocket route (which subscribes each
  // connected socket to it) — they must be the same instance or
  // transitions fired over HTTP never reach connected clients.
  const bus = new RealtimeBus();

  await app.register(entitiesRoutes, { db: opts.db });
  await app.register(meRoutes);
  await app.register(jobsRoutes, { db: opts.db, bus });
  await app.register(formsRoutes, { db: opts.db, bus });
  await app.register(wsRoutes, { key: opts.key, bus });

  app.decorate('realtimeBus', bus);

  await app.ready();
  return app;
}
