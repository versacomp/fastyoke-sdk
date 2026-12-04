import { describe, it, expect } from 'vitest';
import { evaluateGuard, GuardUnsupportedError } from '../guard.js';

describe('guard eval', () => {
  it('no guard → true', () => expect(evaluateGuard(undefined, {})).toBe(true));
  it('declarative true', () =>
    expect(evaluateGuard({ '>': [{ var: 'priority' }, 3] }, { priority: 5 })).toBe(true));
  it('declarative false', () =>
    expect(evaluateGuard({ '>': [{ var: 'priority' }, 3] }, { priority: 1 })).toBe(false));
  it('unsupported (wasm marker) throws', () => {
    expect(() => evaluateGuard({ wasm: 'blob-ref' } as any, {})).toThrow(GuardUnsupportedError);
  });
});
