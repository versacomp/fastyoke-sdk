/**
 * Role → scope mapping logic. Pure functions, no IO.
 */
import { describe, expect, it } from 'vitest';
import { roleHasScope, SCOPES, scopesForRole } from '../scopes';

describe('roleHasScope', () => {
  it('admin gets every defined scope via wildcard', () => {
    for (const scope of Object.values(SCOPES)) {
      expect(roleHasScope('admin', scope)).toBe(true);
    }
  });

  it('editor gets entities.* but not delete? — actually editor includes the whole prefix', () => {
    // Sanity check of the pattern semantics. `entities.*` is broad
    // by design — editor can delete in M1. M2 may revisit when
    // bulk-delete UX gets wired.
    expect(roleHasScope('editor', SCOPES.ENTITIES_READ)).toBe(true);
    expect(roleHasScope('editor', SCOPES.ENTITIES_WRITE)).toBe(true);
    expect(roleHasScope('editor', SCOPES.ENTITIES_DELETE)).toBe(true);
  });

  it('editor cannot write users', () => {
    expect(roleHasScope('editor', SCOPES.USERS_WRITE)).toBe(false);
  });

  it('editor can read users + me', () => {
    expect(roleHasScope('editor', SCOPES.USERS_READ)).toBe(true);
    expect(roleHasScope('editor', SCOPES.ME_READ)).toBe(true);
  });

  it('viewer can read anything but write nothing', () => {
    expect(roleHasScope('viewer', SCOPES.ENTITIES_READ)).toBe(true);
    expect(roleHasScope('viewer', SCOPES.USERS_READ)).toBe(true);
    expect(roleHasScope('viewer', SCOPES.ME_READ)).toBe(true);

    expect(roleHasScope('viewer', SCOPES.ENTITIES_WRITE)).toBe(false);
    expect(roleHasScope('viewer', SCOPES.ENTITIES_DELETE)).toBe(false);
    expect(roleHasScope('viewer', SCOPES.USERS_WRITE)).toBe(false);
  });

  it('an unknown scope is denied to every role except admin', () => {
    // Defence in depth — accidentally referencing a future scope
    // before the map is updated denies access (closed by default),
    // not the other way around.
    expect(roleHasScope('admin', 'unknown.scope')).toBe(true);
    expect(roleHasScope('editor', 'unknown.scope')).toBe(false);
    expect(roleHasScope('viewer', 'unknown.scope')).toBe(false);
  });

  it('rejects an unknown role outright', () => {
    // @ts-expect-error — deliberately probing the safety net for a
    // string the type system doesn't cover.
    expect(roleHasScope('superadmin', SCOPES.ENTITIES_READ)).toBe(false);
  });

  it('prefix-wildcard anchors on the literal dot', () => {
    // `entities.*` must not match `entitiesxread` if such a thing
    // ever existed — anchoring on the dot prevents the false match.
    expect(roleHasScope('editor', 'entities.foo')).toBe(true);
    expect(roleHasScope('editor', 'entitiesxfoo')).toBe(false);
  });
});

describe('scopesForRole', () => {
  it('enumerates every registered scope for admin', () => {
    const adminScopes = scopesForRole('admin');
    expect(new Set(adminScopes)).toEqual(new Set(Object.values(SCOPES)));
  });

  it('enumerates only the readable scopes for viewer', () => {
    const viewerScopes = scopesForRole('viewer');
    for (const scope of viewerScopes) {
      // Two naming schemes coexist: dot-delimited (`entities.read`)
      // and colon-delimited (`workflow:read`, matching production's
      // FSM/forms scopes). Either suffix marks a read-only scope.
      expect(scope.endsWith('.read') || scope.endsWith(':read')).toBe(true);
    }
  });

  it('enumerates a strict subset for editor — no users.write', () => {
    const editorScopes = scopesForRole('editor');
    expect(editorScopes).not.toContain(SCOPES.USERS_WRITE);
    expect(editorScopes).toContain(SCOPES.ENTITIES_WRITE);
  });

  it('editor can execute workflows and read forms, but is not workflow admin', () => {
    const editorScopes = scopesForRole('editor');
    expect(editorScopes).toContain(SCOPES.WORKFLOW_EXECUTE);
    expect(editorScopes).not.toContain(SCOPES.WORKFLOW_ADMIN);
  });
});
