/**
 * JWT mint + verify. Uses a fresh random key per test so cross-test
 * contamination is impossible.
 */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  InvalidTokenError,
  LOCAL_ISSUER,
  LOCAL_TENANT_ID,
  mintToken,
  verifyToken,
} from '../jwt';

function freshKey(): Buffer {
  return randomBytes(32);
}

describe('mintToken + verifyToken', () => {
  it('round-trips: a token I just minted verifies cleanly', async () => {
    const key = freshKey();
    const token = await mintToken(key, { userId: 'user-1', role: 'admin' });
    const claims = await verifyToken(key, token);
    expect(claims.sub).toBe('user-1');
    expect(claims.role).toBe('admin');
    expect(claims.tenant_id).toBe(LOCAL_TENANT_ID);
    expect(claims.iss).toBe(LOCAL_ISSUER);
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it('default expiry is 24h ahead of iat', async () => {
    const key = freshKey();
    const token = await mintToken(key, { userId: 'u', role: 'admin' });
    const claims = await verifyToken(key, token);
    const delta = claims.exp - claims.iat;
    expect(delta).toBe(24 * 60 * 60);
  });

  it('rejects a token signed with a different key', async () => {
    const aKey = freshKey();
    const bKey = freshKey();
    const token = await mintToken(aKey, { userId: 'u', role: 'admin' });
    await expect(verifyToken(bKey, token)).rejects.toThrow(InvalidTokenError);
  });

  it('rejects a token whose iss claim is wrong — defence against a leaked production token reaching the local validator', async () => {
    // Build a token signed by the local key but with a forged iss
    // claim. jose's verifier should reject it because we passed
    // `issuer: 'fastyoke-local'` into jwtVerify.
    const key = freshKey();
    const { SignJWT } = await import('jose');
    const forged = await new SignJWT({ tenant_id: LOCAL_TENANT_ID, role: 'admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u')
      .setIssuer('production')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);
    await expect(verifyToken(key, forged)).rejects.toThrow(InvalidTokenError);
  });

  it('rejects a token whose tenant_id claim is not "local"', async () => {
    const key = freshKey();
    const { SignJWT } = await import('jose');
    const forged = await new SignJWT({ tenant_id: 'other-tenant', role: 'admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u')
      .setIssuer(LOCAL_ISSUER)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);
    await expect(verifyToken(key, forged)).rejects.toThrow(/tenant_id mismatch/);
  });

  it('rejects an expired token', async () => {
    const key = freshKey();
    // Mint with a 1-second expiry, then wait 1.2s and verify.
    const token = await mintToken(key, { userId: 'u', role: 'admin', expiresInSec: 1 });
    await new Promise((r) => setTimeout(r, 1200));
    await expect(verifyToken(key, token)).rejects.toThrow(InvalidTokenError);
  });

  it('rejects a malformed token outright', async () => {
    const key = freshKey();
    await expect(verifyToken(key, 'not.a.jwt')).rejects.toThrow(InvalidTokenError);
  });

  it('rejects an unknown role on mint', async () => {
    const key = freshKey();
    await expect(
      // @ts-expect-error — deliberately wrong role
      mintToken(key, { userId: 'u', role: 'superadmin' }),
    ).rejects.toThrow(/Unknown role/);
  });

  it('rejects a forged token carrying an unknown role on verify', async () => {
    const key = freshKey();
    const { SignJWT } = await import('jose');
    const forged = await new SignJWT({ tenant_id: LOCAL_TENANT_ID, role: 'superadmin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u')
      .setIssuer(LOCAL_ISSUER)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);
    await expect(verifyToken(key, forged)).rejects.toThrow(/unknown role/);
  });
});
