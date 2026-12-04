/**
 * In-process realtime broadcast bus.
 *
 * A minimal pub/sub used to fan out transition events to every
 * connected WebSocket client. No external deps — just a `Set` of
 * listener functions. The transition engine calls `broadcast()`
 * after a state change commits; `ws.ts` wires each socket's `send`
 * as a listener via `subscribe()`.
 */

/** Shape of a realtime transition notification. Mirrors the fields
 *  a connected client needs to update its local view without a
 *  follow-up fetch. */
export interface TransitionRealtimeEvent {
  kind: 'transition';
  tenant_id: string;
  job_id: string;
  schema_id: string;
  event_type: string;
  from_state: string;
  to_state: string;
}

/** Listener callback signature. */
export type RealtimeListener = (evt: TransitionRealtimeEvent) => void;

export class RealtimeBus {
  private readonly listeners = new Set<RealtimeListener>();

  /** Register a listener. Returns an unsubscribe function — callers
   *  (e.g. a WebSocket `close` handler) must call it to avoid
   *  leaking listeners for sockets that have disconnected. */
  subscribe(fn: RealtimeListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Notify every current listener. Synchronous — listeners are
   *  expected to be cheap (a WebSocket `send` call). A throwing
   *  listener (e.g. a socket racing disconnect) must not abort
   *  delivery to the remaining listeners or propagate out of
   *  `broadcast` — this runs after the DB transaction has already
   *  committed, so a rethrow would surface as a 500 despite the
   *  state change having succeeded. */
  broadcast(evt: TransitionRealtimeEvent): void {
    for (const fn of this.listeners) {
      try {
        fn(evt);
      } catch (err) {
        console.error('[RealtimeBus] listener threw during broadcast:', err);
      }
    }
  }
}
