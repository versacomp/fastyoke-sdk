/**
 * fastyoke — entry point.
 */

/** Surface version, distinct from the `package.json` runtime version. */
export const RUNTIME_API_VERSION = '1' as const;

// Data layer.
export { openDb, SCHEMA_PATH, type OpenOptions } from './runtime/db/open.js';
export {
  applySeed,
  type Seed,
  type SeedTenant,
  type SeedUser,
  type SeedEntityKind,
  type SeedEntityRecord,
  type SeedFsmSchema,
  type SeedFormDefinition,
  type SeedFormInviteToken,
  type SeedJob,
} from './runtime/db/seed.js';

// Stable re-export path for the Seed shape (avoid reaching into
// `db/seed.js`'s internal location).
export type {
  Seed as LocalSeed,
  SeedTenant as LocalSeedTenant,
  SeedUser as LocalSeedUser,
  SeedEntityKind as LocalSeedEntityKind,
  SeedEntityRecord as LocalSeedEntityRecord,
  SeedFsmSchema as LocalSeedFsmSchema,
  SeedFormDefinition as LocalSeedFormDefinition,
  SeedFormInviteToken as LocalSeedFormInviteToken,
  SeedJob as LocalSeedJob,
} from './runtime/seed-types.js';

// Auth primitives.
export { generateKey, loadKey, KeyMissingError } from './runtime/auth/key.js';
export {
  mintToken,
  verifyToken,
  InvalidTokenError,
  LOCAL_ISSUER,
  LOCAL_TENANT_ID,
  type LocalJwtClaims,
  type MintOptions,
} from './runtime/auth/jwt.js';
export {
  authPreHandler,
  requireScope,
} from './runtime/auth/middleware.js';
export {
  roleHasScope,
  scopesForRole,
  SCOPES,
  type Role,
  type Scope,
} from './runtime/auth/scopes.js';

// Sidecar factory.
export {
  createServer,
  type CreateServerOptions,
} from './runtime/server.js';

// CLI verbs, exported so consumers can wire init/dev/reset
// into their own tooling (e.g. a project-specific script that boots
// the sidecar against a custom seed path). The `bin/cli.js` entry
// invokes `main` directly.
export { main as cliMain, buildProgram } from './runtime/cli/index.js';
export { runInit, type InitOptions, type InitResult } from './runtime/cli/init.js';
export {
  runDev,
  DevLockError,
  DevConfigError,
  type DevOptions,
  type DevHandle,
} from './runtime/cli/dev.js';
export { runReset, type ResetOptions } from './runtime/cli/reset.js';
export {
  ConfigSchema,
  defaultConfig,
  loadConfig,
  writeConfig,
  type Config,
} from './runtime/cli/config.js';
export { projectPaths } from './runtime/cli/paths.js';
