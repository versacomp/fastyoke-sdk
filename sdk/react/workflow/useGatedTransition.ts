import { useCallback, useState } from 'react';
import type { SignatureInput } from './SigningModal';

/** A transition the user is trying to fire, plus whether it needs a signature. */
export interface GatedTransition {
  event_type: string;
  from: string;
  to: string;
  requires_signature?: boolean;
  /** Human label for the record being signed, shown in the modal summary. */
  recordLabel: string;
  /**
   * Job id the transition acts on. Single-job surfaces know it from closure and
   * may omit it; multi-job surfaces (e.g. the Kanban board, which fires from any
   * card) set it so their `submit` can read it back off the pending transition.
   */
  jobId?: string;
}

/** Result of a surface's transition POST, so the hook can drive the modal. */
export interface TransitionOutcome {
  ok: boolean;
  status?: number;
  error?: string;
}

export interface UseGatedTransition {
  /** The pending gated transition while the signing modal is open, else null. */
  pending: GatedTransition | null;
  /** True while a signed submission is in flight (drives the modal button). */
  submitting: boolean;
  /** Modal error — kept open on 401/422 so the signer can correct + retry. */
  error: string | undefined;
  /** Route a transition: opens the signing modal when gated, else fires now. */
  begin: (t: GatedTransition) => void;
  /** SigningModal `onConfirm` — re-submits the pending transition, signed. */
  confirm: (signature: SignatureInput) => void;
  /** Close the modal without firing. */
  cancel: () => void;
}

/**
 * Centralizes the 21 CFR Part 11 signing ceremony so every transition-firing
 * surface (WorkflowSection, ActionButtonRenderer, JobBoard, FsmJobPanel,
 * CapVerifyAction, …) enforces the `requires_signature` gate identically —
 * there is no longer a per-surface copy that can silently forget it.
 *
 * The caller owns the actual POST + its own reconciliation (optimistic UI,
 * board commit, reload, status) via a single `submit(transition, signature?)`
 * that returns the {@link TransitionOutcome}. This hook owns only the modal
 * state machine: open-when-gated, keep-open-on-401/422, close-on-success.
 *
 * Route EVERY transition trigger through `begin()` — an ungated event fires
 * immediately; a gated one opens the modal and defers until it is signed.
 */
export function useGatedTransition(
  submit: (t: GatedTransition, signature?: SignatureInput) => Promise<TransitionOutcome>,
): UseGatedTransition {
  const [pending, setPending] = useState<GatedTransition | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const begin = useCallback(
    (t: GatedTransition) => {
      if (t.requires_signature) {
        setError(undefined);
        setPending(t);
        return;
      }
      void submit(t);
    },
    [submit],
  );

  const confirm = useCallback(
    (signature: SignatureInput) => {
      if (!pending) return;
      void (async () => {
        setSubmitting(true);
        setError(undefined);
        const outcome = await submit(pending, signature);
        setSubmitting(false);
        if (!outcome.ok) {
          setError(signingMessage(outcome));
          return;
        }
        setPending(null);
      })();
    },
    [pending, submit],
  );

  const cancel = useCallback(() => setPending(null), []);

  return { pending, submitting, error, begin, confirm, cancel };
}

/**
 * Turn a failed signing outcome into something the signer can act on.
 *
 * The backend's error codes are machine-readable, so showing them raw puts
 * `signature_rejected` in front of a QA reviewer. `signature_rejected` is the
 * one worth naming: it means the signing credential was refused, the session
 * is fine, and the fix is to retype the password — so the modal stays open and
 * says exactly that. Everything else passes through as the server wrote it.
 *
 * With no message at all, say what the signer should do rather than echoing a
 * status code they can't act on. (This package is the shared SDK, so it can't
 * reach into the app's `src/apiError.ts` helpers for the phrasing.)
 */
function signingMessage(outcome: TransitionOutcome): string {
  if (outcome.error === 'signature_rejected') {
    return "That password didn't match. Re-enter it to sign.";
  }
  if (outcome.error) return outcome.error;
  return outcome.status === 401
    ? "That password didn't match. Re-enter it to sign."
    : 'Could not sign this transition. Try again.';
}
