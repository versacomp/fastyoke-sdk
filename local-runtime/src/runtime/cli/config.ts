/**
 * `.fastyoke/config.json` — typed via zod so a hand-edited config
 * with a wrong key fails fast at `dev` boot with a clear message
 * (not a runtime crash inside the server factory).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';

export const ConfigSchema = z.object({
  /** Sidecar port. Defaults to 8787; can be overridden by the CLI
   *  `--port` flag (which takes precedence over the file). */
  port: z.number().int().positive().max(65535).default(8787),
  /** Reserved: LLM backend selector. Recognised values are
   *  forward-declared; only `'local-stub'` is wired today. */
  llm: z.enum(['none', 'local-stub', 'openai', 'anthropic']).default('local-stub'),
  /** Reserved: per-connector outbound mode for stub connectors. The
   *  shape is forward-declared so an early `init` doesn't have to
   *  bump versions later; it is ignored today. */
  connectors: z
    .record(z.enum(['noop', 'record', 'replay']))
    .optional()
    .default({}),
});

export type Config = z.infer<typeof ConfigSchema>;

export function defaultConfig(): Config {
  return ConfigSchema.parse({});
}

/** Parse + validate `config.json`. Throws a zod error with the
 *  failing path on a malformed file. */
export function loadConfig(path: string): Config {
  const raw = readFileSync(path, 'utf8');
  const data: unknown = JSON.parse(raw);
  return ConfigSchema.parse(data);
}

/** Write a config back to disk, pretty-formatted. */
export function writeConfig(path: string, config: Config): void {
  writeFileSync(path, JSON.stringify(config, null, 2) + '\n', 'utf8');
}
