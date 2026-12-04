/**
 * `/api/v1/ws` — realtime transition feed.
 *
 * Registers `@fastify/websocket` and a single upgrade route. Auth is
 * enforced per-connection (there is no `preHandler` chain for
 * upgraded sockets, so the check happens inline): the client passes
 * `token` as a query-string parameter, verified with the same
 * `verifyToken` used for HTTP routes. A missing or invalid token
 * closes the socket with code 1008 (policy violation) before it is
 * subscribed to anything — the bus never sees an unauthenticated
 * listener.
 *
 * On success the socket is subscribed to the bus; every broadcast
 * event is forwarded as JSON until the socket closes, at which point
 * the subscription is torn down.
 */
import fastifyWebsocket, { type WebSocket } from '@fastify/websocket';
import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';

import { InvalidTokenError, verifyToken } from '../auth/jwt.js';
import type { RealtimeBus } from '../realtime/bus.js';

export interface WsRoutesOptions {
  /** HS256 signing key — same key used to mint/verify HTTP bearer
   *  tokens. */
  key: Buffer;
  /** Bus this connection subscribes to for the lifetime of the
   *  socket. */
  bus: RealtimeBus;
}

const WS_POLICY_VIOLATION = 1008;
const WS_INTERNAL_ERROR = 1011;

const wsRoutes: FastifyPluginAsync<WsRoutesOptions> = async (app, opts) => {
  // Idempotent: registering the plugin twice on the same Fastify
  // instance throws, so callers that already registered it
  // elsewhere (e.g. a future combined server) should not double up.
  // This route module owns registration for its own standalone use
  // (tests, and until the server factory wires it in Task 9).
  await app.register(fastifyWebsocket);

  app.get(
    '/api/v1/ws',
    { websocket: true },
    (socket, req: FastifyRequest) => {
      void handleConnection(app, socket, req, opts);
    },
  );
};

async function handleConnection(
  app: FastifyInstance,
  socket: WebSocket,
  req: FastifyRequest,
  opts: WsRoutesOptions,
): Promise<void> {
  const query = req.query as Record<string, unknown>;
  const token = typeof query['token'] === 'string' ? query['token'] : '';
  // `tenant_id` is accepted as a query param for wire-compatibility with
  // the SDK's realtime client, but this runtime is single-tenant
  // (LOCAL_TENANT_ID) so it is never read for isolation purposes.

  // The whole body runs under one try/catch so nothing thrown here (auth
  // failure, bus subscription, etc.) can escape as an unhandled promise
  // rejection — the caller invokes this handler fire-and-forget.
  try {
    try {
      await verifyToken(opts.key, token);
    } catch (e) {
      const reason = e instanceof InvalidTokenError ? e.reason : 'verify failed';
      app.log.warn({ reason }, 'rejected websocket connection: invalid token');
      socket.close(WS_POLICY_VIOLATION, 'invalid token');
      return;
    }

    const off = opts.bus.subscribe((evt) => {
      socket.send(JSON.stringify(evt));
    });
    socket.on('close', off);
  } catch (e) {
    app.log.error({ err: e }, 'unexpected error handling websocket connection');
    try {
      socket.close(WS_INTERNAL_ERROR, 'internal error');
    } catch {
      // socket may already be closed/closing — nothing more to do.
    }
  }
}

export default wsRoutes;
