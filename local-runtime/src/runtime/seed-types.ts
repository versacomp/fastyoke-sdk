/**
 * Seed types — re-exported from `db/seed.ts` so consumers can import
 * the public seed shape from a stable path (`fastyoke`)
 * without reaching into `runtime/db/*`. The canonical authority is
 * still `schemas/seed.schema.json` (validated by the parity test in
 * `__tests__/seed-schema.test.ts`).
 */
export type {
  Seed,
  SeedTenant,
  SeedUser,
  SeedEntityKind,
  SeedEntityRecord,
  SeedFsmSchema,
  SeedFormDefinition,
  SeedFormInviteToken,
  SeedJob,
} from './db/seed.js';
