/**
 * `/api/v1/me/permissions` — returns the scope list for the current
 * user's role. The SDK's `useMePermissions` hook hits this; the
 * surface lets gated UI controls show/hide without the route having
 * to expose any actual user data.
 */
import type { FastifyPluginAsync } from 'fastify';

import { requireScope } from '../auth/middleware.js';
import { scopesForRole, SCOPES } from '../auth/scopes.js';

const meRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    '/api/v1/me/permissions',
    // me.read is broad — every role has it. The gate is here for
    // belt-and-braces; without it an unauthenticated request would
    // still hit the auth pre-handler and 401 first.
    { preHandler: requireScope(SCOPES.ME_READ) },
    async (req, reply) => {
      const role = req.user!.role;
      return reply.send({
        user_id: req.user!.sub,
        role,
        permissions: scopesForRole(role),
      });
    },
  );
};

export default meRoutes;
