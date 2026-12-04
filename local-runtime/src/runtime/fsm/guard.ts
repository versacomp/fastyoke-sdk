import jsonLogic from 'json-logic-js';

/**
 * Thrown when a guard cannot be evaluated by the local runtime — either
 * because it declares a non-declarative evaluator (WASM) that this runtime
 * does not host, or because JSONLogic itself rejected the rule (e.g. an
 * operator it does not recognize). Guards must never silently pass when
 * they cannot be evaluated.
 */
export class GuardUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GuardUnsupportedError';
  }
}

const WASM_MARKER_KEYS = ['wasm', 'wasm_ref', 'module'] as const;

/**
 * Evaluate a declarative JSONLogic guard against transition data.
 *
 * - No guard (undefined/null) always passes.
 * - Guards that carry a WASM marker key are rejected — the local runtime
 *   has no WASM evaluator, so these must never be treated as a silent pass.
 * - Any other evaluation failure (e.g. an unrecognized operator) is also
 *   rejected rather than allowed to pass silently.
 */
export function evaluateGuard(
  guard: Record<string, unknown> | undefined,
  data: Record<string, unknown>,
): boolean {
  if (!guard) {
    return true;
  }

  if (WASM_MARKER_KEYS.some((key) => key in guard)) {
    throw new GuardUnsupportedError(
      'guard requires the WASM evaluator, unavailable in local runtime',
    );
  }

  try {
    return Boolean(jsonLogic.apply(guard, data));
  } catch (error) {
    throw new GuardUnsupportedError(
      `guard could not be evaluated: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
