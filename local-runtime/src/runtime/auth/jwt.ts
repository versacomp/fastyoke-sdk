/**
 * Local-runtime JWT mint + verify.
 *
 * Uses HS256 with the per-project key from `key.ts`. Every minted
 * token carries `iss: fastyoke-local` so a hosted FastYoke instance
 * rejects it on sight. A 24-hour expiry is the default; tests
 * override via `expiresInSec`.
 *
 * Verification is strict:
 *   - signature must match (handled by `jose`)
 *   - `iss` must equal `fastyoke-local`
 *   - `exp` must be in the future (handled by `jose`)
 *   - `role` must be one of the three known roles
 *
 * Anything else throws `InvalidTokenError` with a hint about what
 * went wrong. The Fastify middleware turns that into a 401 with
 * the same hint in the response body.
 */
import { jwtVerify, SignJWT } from 'jose';

import type { Role } from './scopes.js';

/** Discriminator that lets production validators reject local
 *  tokens regardless of key compromise. Defence in depth — a token
 *  signed with a leaked local key still fails the issuer check on
 *  the production side. */
export const LOCAL_ISSUER = 'fastyoke-local' as const;

/** Single tenant id for local mode. */
export const LOCAL_TENANT_ID = 'local' as const;

const DEFAULT_EXPIRES_IN_SEC = 60 * 60 * 24; // 24h

const VALID_ROLES = new Set<Role>(['admin', 'editor', 'viewer']);

/** Decoded claim shape — what `verifyToken` returns. */
export interface LocalJwtClaims {
  /** User id (`sub` in JWT terms). */
  sub: string;
  /** Tenant id — always `'local'` in local mode. */
  tenant_id: typeof LOCAL_TENANT_ID;
  role: Role;
  /** Issuer; constant `fastyoke-local`. */
  iss: typeof LOCAL_ISSUER;
  /** Issued-at timestamp (seconds since epoch). */
  iat: number;
  /** Expiry timestamp (seconds since epoch). */
  exp: number;
}

export interface MintOptions {
  /** User id — becomes the `sub` claim. */
  userId: string;
  role: Role;
  /** Override the 24h default. Used by tests. */
  expiresInSec?: number;
}

/** Thrown when verification fails. The middleware re-shapes this
 *  into a 401 JSON response. */
export class InvalidTokenError extends Error {
  constructor(public reason: string) {
    super(`Invalid local token: ${reason}`);
    this.name = 'InvalidTokenError';
  }
}

/**
 * Mint a token signed with the supplied key. The key is loaded
 * separately via `loadKey()` so this module stays IO-free and easy
 * to test.
 */
export async function mintToken(key: Buffer, opts: MintOptions): Promise<string> {
  if (!VALID_ROLES.has(opts.role)) {
    throw new Error(`Unknown role: ${opts.role}`);
  }
  const expiresInSec = opts.expiresInSec ?? DEFAULT_EXPIRES_IN_SEC;
  return await new SignJWT({
    tenant_id: LOCAL_TENANT_ID,
    role: opts.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(opts.userId)
    .setIssuer(LOCAL_ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSec}s`)
    .sign(key);
}

/**
 * Verify and decode. Returns the typed claims; throws
 * `InvalidTokenError` with a precise reason on any failure.
 *
 * Issuer is verified by `jose` (faster than reading the payload
 * ourselves), but we re-check the role + tenant_id in our own code
 * because the claim shape is project-specific.
 */
export async function verifyToken(
  key: Buffer,
  token: string,
): Promise<LocalJwtClaims> {
  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, key, {
      issuer: LOCAL_ISSUER,
      algorithms: ['HS256'],
    });
    payload = verified.payload as Record<string, unknown>;
  } catch (e) {
    // jose throws specific subclasses (JWTExpired, JWSSignatureVerificationFailed,
    // …). The reason isn't always actionable, so collapse to a typed error and
    // forward the message — middleware emits it under `error` in the 401 body.
    const msg = e instanceof Error ? e.message : String(e);
    throw new InvalidTokenError(msg);
  }

  if (payload['tenant_id'] !== LOCAL_TENANT_ID) {
    throw new InvalidTokenError('tenant_id mismatch');
  }
  const role = payload['role'];
  if (typeof role !== 'string' || !VALID_ROLES.has(role as Role)) {
    throw new InvalidTokenError(`unknown role: ${String(role)}`);
  }
  if (typeof payload['sub'] !== 'string') {
    throw new InvalidTokenError('missing sub');
  }
  if (typeof payload['exp'] !== 'number' || typeof payload['iat'] !== 'number') {
    throw new InvalidTokenError('missing iat or exp');
  }
  return {
    sub: payload['sub'],
    tenant_id: LOCAL_TENANT_ID,
    role: role as Role,
    iss: LOCAL_ISSUER,
    iat: payload['iat'],
    exp: payload['exp'],
  };
}
