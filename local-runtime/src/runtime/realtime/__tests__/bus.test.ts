/**
 * `RealtimeBus.broadcast` isolation.
 *
 * `broadcast()` runs after the DB transaction has already committed
 * (see `routes/jobs.ts`), so a throwing listener — e.g. a socket
 * racing disconnect — must not propagate out of `broadcast` (which
 * would surface as a 500 despite the state change having succeeded)
 * and must not stop delivery to the remaining listeners.
 */
import { describe, expect, it, vi } from 'vitest';

import { RealtimeBus, type TransitionRealtimeEvent } from '../bus';

const EVT: TransitionRealtimeEvent = {
  kind: 'transition',
  tenant_id: 'local',
  job_id: 'j1',
  schema_id: 's1',
  event_type: 'start',
  from_state: 'open',
  to_state: 'active',
};

describe('RealtimeBus.broadcast', () => {
  it('delivers to remaining listeners and does not throw when one listener throws', () => {
    const bus = new RealtimeBus();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const before = vi.fn();
    const throwing = vi.fn(() => {
      throw new Error('socket already closed');
    });
    const after = vi.fn();

    bus.subscribe(before);
    bus.subscribe(throwing);
    bus.subscribe(after);

    expect(() => bus.broadcast(EVT)).not.toThrow();

    expect(before).toHaveBeenCalledWith(EVT);
    expect(throwing).toHaveBeenCalledWith(EVT);
    expect(after).toHaveBeenCalledWith(EVT);

    errorSpy.mockRestore();
  });
});
