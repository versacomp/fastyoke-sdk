/**
 * Key generation + load. Uses a per-test tmp file so we don't
 * collide with a real `.fastyoke/auth.key`.
 */
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateKey, KeyMissingError, loadKey, rotateKey } from '../key';

let tmp: string;
let path: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'fastyoke-local-key-test-'));
  path = join(tmp, 'auth.key');
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('generateKey', () => {
  it('creates a 32-byte key at the given path', () => {
    const key = generateKey(path);
    expect(key.length).toBe(32);
    expect(existsSync(path)).toBe(true);
  });

  it('writes with mode 0600 (owner read/write only)', () => {
    generateKey(path);
    const mode = statSync(path).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it('returns the existing key on second call, does not regenerate', () => {
    const a = generateKey(path);
    const b = generateKey(path);
    expect(b.equals(a)).toBe(true);
  });

  it('regenerates when force=true', () => {
    const a = generateKey(path);
    const b = generateKey(path, { force: true });
    expect(b.equals(a)).toBe(false);
    expect(b.length).toBe(32);
  });

  it('keys are random — two fresh generations differ', () => {
    const a = generateKey(path);
    const otherPath = join(tmp, 'other.key');
    const b = generateKey(otherPath);
    expect(a.equals(b)).toBe(false);
  });
});

describe('loadKey', () => {
  it('reads back what generateKey wrote', () => {
    const written = generateKey(path);
    const read = loadKey(path);
    expect(read.equals(written)).toBe(true);
  });

  it('throws KeyMissingError when the file does not exist', () => {
    expect(() => loadKey(path)).toThrow(KeyMissingError);
  });

  it('error message points at the init command', () => {
    try {
      loadKey(path);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(KeyMissingError);
      expect((e as KeyMissingError).message).toMatch(/npx fastyoke init/);
    }
  });

  it('throws when the file is the wrong size — defence against silent corruption', () => {
    // A truncated key file would silently sign tokens a downstream
    // verifier rejects. We want the boot path to fail loud instead.
    writeFileSync(path, Buffer.from('too short'));
    expect(() => loadKey(path)).toThrow(/expected 32/);
  });
});

describe('rotateKey', () => {
  it('replaces the key with a fresh one that loadKey reads back', () => {
    const before = generateKey(path);
    const after = rotateKey(path);
    expect(after.equals(before)).toBe(false);
    expect(loadKey(path).equals(after)).toBe(true);
  });

  it('throws KeyMissingError when there is no key to replace', () => {
    expect(() => rotateKey(path)).toThrow(KeyMissingError);
    expect(existsSync(path)).toBe(false);
  });
});
