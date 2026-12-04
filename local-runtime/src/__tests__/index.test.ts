import { describe, expect, it } from 'vitest';
import { RUNTIME_API_VERSION } from '../index';

// Smoke test for the package entry point. The data layer, transport,
// auth, server and CLI have their own suites under src/runtime/.
describe('fastyoke', () => {
  it('exports a stable runtime API version', () => {
    expect(RUNTIME_API_VERSION).toBe('1');
  });
});
