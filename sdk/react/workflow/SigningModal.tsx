import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { z } from 'zod';

export interface SignatureSummary {
  event: string;
  from: string;
  to: string;
  recordLabel: string;
}
export interface SignatureInput {
  password: string;
  meaning: string;
  consent: boolean;
}

export interface SigningModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: SignatureSummary;
  onConfirm: (input: SignatureInput) => void;
  submitting: boolean;
  error?: string;
}

const SignatureInputSchema = z.object({
  password: z.string().min(1),
  meaning: z.string().trim().min(1),
  consent: z.literal(true),
});

const DISCLOSURE =
  'By signing I certify this action under 21 CFR Part 11. My electronic signature is the legally binding equivalent of my handwritten signature.';

/**
 * Part 11 electronic-signature capture. Lives in the SDK (not the app) so the
 * SDK's own `WorkflowSection` can open it without importing app code, and app
 * surfaces reuse it via `@fastyoke/sdk`. Built directly on Radix Dialog — the
 * Radix primitive owns the focus trap, Escape dismissal, and aria wiring.
 *
 * The modal does NOT POST — it validates `{ password, meaning, consent }` with
 * zod and calls `onConfirm` with the parsed input; the caller owns the request
 * and passes `submitting`/`error` back in, so it is reusable across trigger
 * sites.
 */
export function SigningModal({
  open,
  onOpenChange,
  summary,
  onConfirm,
  submitting,
  error,
}: SigningModalProps) {
  const [password, setPassword] = useState('');
  const [meaning, setMeaning] = useState('');
  const [consent, setConsent] = useState(false);
  const parsed = SignatureInputSchema.safeParse({ password, meaning, consent });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[90vh] w-full flex-col overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl focus:outline-none dark:bg-gray-900 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[85vh] sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg">
          <Dialog.Title className="mb-1 text-base font-semibold text-gray-900 dark:text-gray-100">
            Electronic signature required
          </Dialog.Title>
          <Dialog.Description className="mb-3 text-sm text-gray-600 dark:text-gray-300">
            {summary.event}:{' '}
            <span className="font-mono">
              {summary.from} → {summary.to}
            </span>{' '}
            on <span className="font-medium">{summary.recordLabel}</span>
          </Dialog.Description>
          <label className="block text-sm">
            <span className="text-gray-500">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded border px-2 py-1"
              autoComplete="current-password"
              autoFocus
            />
          </label>
          <label className="mt-3 block text-sm">
            <span className="text-gray-500">Meaning of signature</span>
            <input
              type="text"
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="e.g. Approved by QA"
              className="mt-1 w-full rounded border px-2 py-1"
            />
          </label>
          <label className="mt-3 flex items-start gap-2 text-xs text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5"
              aria-label="I certify"
            />
            <span>{DISCLOSURE}</span>
          </label>
          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="rounded px-3 py-1"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => parsed.success && onConfirm(parsed.data)}
              disabled={!parsed.success || submitting}
              className="rounded bg-blue-600 px-3 py-1 text-white disabled:opacity-50"
            >
              {submitting ? 'Signing…' : 'Sign'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
