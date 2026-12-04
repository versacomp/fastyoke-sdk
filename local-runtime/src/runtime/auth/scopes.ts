/**
 * Role → scope map for the local runtime's RBAC middleware.
 *
 * Production has dozens of fine-grained scopes (`users.read`,
 * `users.update`, `entities.delete`, …). The local runtime only
 * needs to cover what the current surfaces actually gate on, which is a
 * tractable subset. New scopes are added here when the route that
 * needs them lands.
 *
 * Roles are the same three the seed installs (admin / editor /
 * viewer). The mapping is **inclusive** — admin gets every scope
 * editor gets, editor gets every scope viewer gets. The wildcard
 * `*` matches anything; `entities.*` matches any scope starting
 * with `entities.`.
 *
 * Keep this file small. If it grows past a couple dozen entries
 * we're probably mirroring more of production than we need to.
 */

export type Role = 'admin' | 'editor' | 'viewer';

/**
 * Scope strings the local runtime gates on. Centralised here so
 * route handlers reference a constant rather than a string literal
 * (the typo `entites.read` shouldn't grant access by accident).
 */
export const SCOPES = {
  ENTITIES_READ: 'entities.read',
  ENTITIES_WRITE: 'entities.write',
  ENTITIES_DELETE: 'entities.delete',
  USERS_READ: 'users.read',
  USERS_WRITE: 'users.write',
  ME_READ: 'me.read',
  // FSM transitions + public forms. Colon-delimited (`workflow:read`,
  // not `workflow.read`) to match the platform's scope naming for
  // this surface exactly.
  WORKFLOW_READ: 'workflow:read',
  WORKFLOW_EXECUTE: 'workflow:execute',
  WORKFLOW_ADMIN: 'workflow:admin',
  FORMS_READ: 'forms:read',
} as const;

export type Scope = (typeof SCOPES)[keyof typeof SCOPES];

/**
 * Patterns allowed for each role. `'*'` means "every scope";
 * `'<prefix>.*'` means "every scope whose key starts with
 * `<prefix>.`"; anything else is an exact match.
 */
const ROLE_PATTERNS: Record<Role, readonly string[]> = {
  admin: ['*'],
  editor: ['entities.*', 'me.read', 'users.read', 'workflow:read', 'workflow:execute', 'forms:read'],
  viewer: ['*.read', 'me.read', 'workflow:read', 'forms:read'],
};

/**
 * True iff the role's pattern set covers the requested scope.
 *
 * Exposed for testing; route handlers usually go through
 * `requireScope` middleware instead.
 */
export function roleHasScope(role: Role, scope: Scope | string): boolean {
  const patterns = ROLE_PATTERNS[role];
  if (!patterns) return false;
  for (const p of patterns) {
    if (p === '*') return true;
    // `<prefix>.*` matches anything starting with `<prefix>.`. We
    // anchor on the literal `.` so `entities.*` doesn't accidentally
    // match `entitiesxread` were such a scope ever introduced.
    if (p.endsWith('.*')) {
      const prefix = p.slice(0, -1); // includes the trailing dot
      if (scope.startsWith(prefix)) return true;
      continue;
    }
    // `*.read` (or `*.write`) matches anything ending with `.read`.
    if (p.startsWith('*.')) {
      const suffix = p.slice(1); // includes the leading dot
      if (scope.endsWith(suffix)) return true;
      continue;
    }
    if (p === scope) return true;
  }
  return false;
}

/**
 * Enumerate every scope a role can use. Backs
 * `GET /api/v1/me/permissions`.
 *
 * Wildcards are expanded against the registered `SCOPES` constants —
 * scopes a route never gates on don't show up.
 */
export function scopesForRole(role: Role): Scope[] {
  return Object.values(SCOPES).filter((scope) => roleHasScope(role, scope));
}
