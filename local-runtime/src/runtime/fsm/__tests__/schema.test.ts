import { describe, it, expect } from 'vitest';

import { parseSchema, findTransition, knownStates } from '../schema.js';

const raw = { initial_state: 'open', transitions: [
  { event: 'start', from: 'open', to: 'active' },
  { event: 'ping', from: 'active', to: 'active' },              // self-loop
  { event: 'close', from: 'active', to: 'done', guard: { '>': [{ var: 'priority' }, 3] } },
]};

describe('fsm schema', () => {
  it('finds a matching edge', () => {
    expect(findTransition(parseSchema(raw), 'open', 'start')?.to).toBe('active');
  });
  it('supports self-loops', () => {
    expect(findTransition(parseSchema(raw), 'active', 'ping')?.to).toBe('active');
  });
  it('returns undefined for no edge', () => {
    expect(findTransition(parseSchema(raw), 'open', 'close')).toBeUndefined();
  });
  it('collects known states', () => {
    expect([...knownStates(parseSchema(raw))].sort()).toEqual(['active', 'done', 'open']);
  });
  it('includes an orphan state declared in `states` as an array, not referenced by any transition', () => {
    const withOrphan = { ...raw, states: ['open', 'active', 'done', 'archived'] };
    expect([...knownStates(parseSchema(withOrphan))].sort()).toEqual([
      'active',
      'archived',
      'done',
      'open',
    ]);
  });
  it('includes an orphan state declared in `states` as an object, not referenced by any transition', () => {
    const withOrphan = {
      ...raw,
      states: { open: {}, active: {}, done: {}, archived: {} },
    };
    expect([...knownStates(parseSchema(withOrphan))].sort()).toEqual([
      'active',
      'archived',
      'done',
      'open',
    ]);
  });
});
