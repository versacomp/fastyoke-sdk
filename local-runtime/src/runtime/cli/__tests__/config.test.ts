/**
 * Config schema — zod parse + defaults + a malformed-file canary.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConfigSchema, defaultConfig, loadConfig, writeConfig } from '../config';

let tmp: string;
let configPath: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'fastyoke-cfg-test-'));
  configPath = join(tmp, 'config.json');
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('config', () => {
  it('defaultConfig fills in the M1 defaults', () => {
    const cfg = defaultConfig();
    expect(cfg.port).toBe(8787);
    expect(cfg.llm).toBe('local-stub');
    expect(cfg.connectors).toEqual({});
  });

  it('writeConfig + loadConfig round-trip', () => {
    const written = ConfigSchema.parse({ port: 9999, llm: 'openai' });
    writeConfig(configPath, written);
    const read = loadConfig(configPath);
    expect(read.port).toBe(9999);
    expect(read.llm).toBe('openai');
  });

  it('rejects out-of-range ports', () => {
    expect(() =>
      ConfigSchema.parse({ port: 70000 }),
    ).toThrow();
    expect(() =>
      ConfigSchema.parse({ port: -1 }),
    ).toThrow();
  });

  it('rejects an unknown llm backend', () => {
    expect(() =>
      ConfigSchema.parse({ llm: 'magic' }),
    ).toThrow();
  });

  it('loadConfig surfaces a malformed JSON file via a parse error', () => {
    writeFileSync(configPath, '{ not valid');
    expect(() => loadConfig(configPath)).toThrow();
  });
});
