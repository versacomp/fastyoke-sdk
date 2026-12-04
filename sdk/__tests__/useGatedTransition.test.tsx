import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useGatedTransition, type GatedTransition } from '../react/workflow/useGatedTransition';

const tx = (over: Partial<GatedTransition> = {}): GatedTransition => ({
  event_type: 'approve',
  from: 'InReview',
  to: 'Approved',
  recordLabel: 'WI-072',
  ...over,
});

describe('useGatedTransition', () => {
  it('fires an ungated transition immediately without opening the modal', async () => {
    const submit = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useGatedTransition(submit));
    act(() => result.current.begin(tx({ requires_signature: false })));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ event_type: 'approve' }));
    // no signature passed on the ungated path
    expect(submit.mock.calls[0][1]).toBeUndefined();
    expect(result.current.pending).toBeNull();
  });

  it('opens the modal for a gated transition and does NOT submit until confirmed', () => {
    const submit = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useGatedTransition(submit));
    act(() => result.current.begin(tx({ requires_signature: true })));
    expect(result.current.pending?.event_type).toBe('approve');
    expect(submit).not.toHaveBeenCalled();
  });

  it('confirm submits with the signature and closes on success', async () => {
    const submit = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useGatedTransition(submit));
    act(() => result.current.begin(tx({ requires_signature: true })));
    act(() => result.current.confirm({ password: 'pw', meaning: 'Approved', consent: true }));
    await waitFor(() => expect(result.current.pending).toBeNull());
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: 'approve' }),
      { password: 'pw', meaning: 'Approved', consent: true },
    );
  });

  it('keeps the modal open with an error on a rejected signature (401/422)', async () => {
    const submit = vi.fn().mockResolvedValue({ ok: false, status: 401, error: 'bad password' });
    const { result } = renderHook(() => useGatedTransition(submit));
    act(() => result.current.begin(tx({ requires_signature: true })));
    act(() => result.current.confirm({ password: 'wrong', meaning: 'Approved', consent: true }));
    await waitFor(() => expect(result.current.error).toBe('bad password'));
    expect(result.current.pending).not.toBeNull(); // stays open to retry
  });

  it('cancel closes the modal without firing', () => {
    const submit = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useGatedTransition(submit));
    act(() => result.current.begin(tx({ requires_signature: true })));
    act(() => result.current.cancel());
    expect(result.current.pending).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });
});
