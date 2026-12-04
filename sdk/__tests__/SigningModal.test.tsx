import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SigningModal } from '../react/workflow/SigningModal';

const summary = { event: 'approve', from: 'InReview', to: 'Approved', recordLabel: 'SOP-014' };

describe('SigningModal', () => {
  it('disables Sign until password + meaning + consent are valid, then calls onConfirm', () => {
    const onConfirm = vi.fn();
    render(
      <SigningModal
        open
        onOpenChange={() => {}}
        summary={summary}
        onConfirm={onConfirm}
        submitting={false}
      />,
    );
    const sign = screen.getByRole('button', { name: /^sign$/i });
    expect(sign).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pw' } });
    fireEvent.change(screen.getByLabelText(/meaning/i), { target: { value: 'Approved by QA' } });
    expect(sign).toBeDisabled(); // consent still unchecked
    fireEvent.click(screen.getByLabelText(/certify/i));
    expect(sign).toBeEnabled();
    fireEvent.click(sign);
    expect(onConfirm).toHaveBeenCalledWith({ password: 'pw', meaning: 'Approved by QA', consent: true });
  });

  it('wires the ceremony summary as the dialog accessible description (a11y)', () => {
    render(
      <SigningModal
        open
        onOpenChange={() => {}}
        summary={summary}
        onConfirm={vi.fn()}
        submitting={false}
      />,
    );
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(/SOP-014/);
  });

  it('renders a server error', () => {
    render(
      <SigningModal
        open
        onOpenChange={() => {}}
        summary={summary}
        onConfirm={vi.fn()}
        submitting={false}
        error="password does not match"
      />,
    );
    expect(screen.getByText(/password does not match/i)).toBeInTheDocument();
  });
});
