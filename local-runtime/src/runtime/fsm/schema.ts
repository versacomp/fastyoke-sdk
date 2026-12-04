/**
 * FSM schema parsing helpers.
 *
 * A workflow's schema JSON (as authored in the FSM designer, stored as text
 * in the database) describes an initial state and a set of transitions.
 * This module parses and validates that shape, and provides pure lookup
 * helpers over it — no I/O, no database access.
 */
import { z } from 'zod';

const transitionSchema = z.object({
  event: z.string(),
  from: z.string(),
  to: z.string(),
  guard: z.record(z.string(), z.unknown()).optional(),
});

const fsmSchemaSchema = z.object({
  initial_state: z.string(),
  transitions: z.array(transitionSchema),
  states: z.union([z.array(z.string()), z.record(z.string(), z.unknown())]).optional(),
});

export type TransitionDef = z.infer<typeof transitionSchema>;
export type FsmSchema = z.infer<typeof fsmSchemaSchema>;

/** Thrown by `parseSchema` when the input is not valid JSON or does not match the FSM schema shape. */
export class SchemaParseError extends Error {
  constructor(public reason: string) {
    super(`Invalid FSM schema: ${reason}`);
    this.name = 'SchemaParseError';
  }
}

/**
 * Parses and validates an FSM schema. Accepts either a JSON string (as
 * stored in the database) or an already-parsed object.
 */
export function parseSchema(schemaJson: string | object): FsmSchema {
  let candidate: unknown;
  if (typeof schemaJson === 'string') {
    try {
      candidate = JSON.parse(schemaJson);
    } catch (err) {
      throw new SchemaParseError(`malformed JSON — ${(err as Error).message}`);
    }
  } else {
    candidate = schemaJson;
  }

  const result = fsmSchemaSchema.safeParse(candidate);
  if (!result.success) {
    throw new SchemaParseError(result.error.message);
  }
  return result.data;
}

/** Finds the transition (if any) matching the given current state and event name. */
export function findTransition(schema: FsmSchema, from: string, event: string): TransitionDef | undefined {
  return schema.transitions.find((t) => t.from === from && t.event === event);
}

/**
 * Collects every state name known to the schema: the initial state, every
 * transition's `from`/`to`, and every state declared in the `states` field
 * (an array of names, or an object keyed by name) — even if that state is
 * not referenced by any transition. Mirrors the production Rust engine's
 * `known_states()` behaviour.
 */
export function knownStates(schema: FsmSchema): Set<string> {
  const states = new Set<string>([schema.initial_state]);
  for (const t of schema.transitions) {
    states.add(t.from);
    states.add(t.to);
  }
  if (Array.isArray(schema.states)) {
    for (const s of schema.states) {
      states.add(s);
    }
  } else if (schema.states) {
    for (const s of Object.keys(schema.states)) {
      states.add(s);
    }
  }
  return states;
}
