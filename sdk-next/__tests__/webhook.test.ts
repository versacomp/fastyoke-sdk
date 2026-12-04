// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { createWebhookHandler, verifySignature } from '../index';

const SECRET = 'test-webhook-secret-32-bytes-long-XXXX';

function sign(body: string, secret: string = SECRET): string {
  return createHmac('sha256', secret).update(body, 'utf8').digest('hex');
}

function makeRequest(body: string, signature?: string): Request {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (signature) {
    headers.set('x-fastyoke-signature', signature);
  }
  return new Request('https://app.example.com/api/fastyoke/webhook', {
    method: 'POST',
    headers,
    body,
  });
}

beforeEach(() => {
  // Default each test to a known secret unless they opt out.
  process.env.FASTYOKE_WEBHOOK_SECRET = SECRET;
});

afterEach(() => {
  delete process.env.FASTYOKE_WEBHOOK_SECRET;
});

describe('webhook handler — signature verification', () => {
  it('valid HMAC-SHA256 signature → onTransition called with typed event', async () => {
    const onTransition = vi.fn().mockResolvedValue(undefined);
    const handler = createWebhookHandler({ onTransition });
    const body = JSON.stringify({
      event_id: 'evt-1',
      job_id: 'job-1',
      from_state: 'pending',
      to_state: 'approved',
      event_type: 'approve',
      timestamp: '2026-04-24T12:00:00Z',
      payload: { foo: 'bar' },
    });
    const sig = `sha256=${sign(body)}`;

    const resp = await handler(makeRequest(body, sig));
    expect(resp.status).toBe(200);
    expect(onTransition).toHaveBeenCalledTimes(1);
    const arg = onTransition.mock.calls[0][0];
    expect(arg.event_id).toBe('evt-1');
    expect(arg.from_state).toBe('pending');
    expect(arg.to_state).toBe('approved');
    expect(arg.payload).toEqual({ foo: 'bar' });
  });

  it('wrong signature → 401, onTransition not called', async () => {
    const onTransition = vi.fn();
    const handler = createWebhookHandler({ onTransition });
    const body = JSON.stringify({ event_id: 'evt-bad' });
    const wrongSig = `sha256=${'00'.repeat(32)}`;

    const resp = await handler(makeRequest(body, wrongSig));
    expect(resp.status).toBe(401);
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('missing signature header → 401', async () => {
    const onTransition = vi.fn();
    const handler = createWebhookHandler({ onTransition });
    const resp = await handler(makeRequest('{}', undefined));
    expect(resp.status).toBe(401);
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('missing FASTYOKE_WEBHOOK_SECRET → 500 (config error)', async () => {
    delete process.env.FASTYOKE_WEBHOOK_SECRET;
    const onTransition = vi.fn();
    const handler = createWebhookHandler({ onTransition });
    const body = JSON.stringify({ event_id: 'evt-x' });
    const sig = `sha256=${'aa'.repeat(32)}`;
    const resp = await handler(makeRequest(body, sig));
    expect(resp.status).toBe(500);
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('malformed JSON body → 400', async () => {
    const onTransition = vi.fn();
    const handler = createWebhookHandler({ onTransition });
    const malformed = '{ this is not json';
    const sig = `sha256=${sign(malformed)}`;
    const resp = await handler(makeRequest(malformed, sig));
    expect(resp.status).toBe(400);
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('user-thrown error → 500 with redacted body', async () => {
    const onTransition = vi
      .fn()
      .mockRejectedValue(new Error('database is on fire and credentials are XYZ'));
    const handler = createWebhookHandler({ onTransition });
    const body = JSON.stringify({ event_id: 'evt-err' });
    const sig = `sha256=${sign(body)}`;
    const resp = await handler(makeRequest(body, sig));
    expect(resp.status).toBe(500);
    const text = await resp.text();
    // Body must NOT contain the user's thrown message — that
    // could leak internal detail to whoever triggered the
    // webhook. Trace lands in console.error instead.
    expect(text).not.toContain('credentials are XYZ');
    expect(text).not.toContain('database is on fire');
    expect(text).toContain('handler failed');
  });
});

describe('verifySignature unit', () => {
  it('returns true on a valid signature', () => {
    const body = '{"hello":"world"}';
    const hex = sign(body);
    expect(verifySignature(SECRET, body, hex)).toBe(true);
  });

  it('returns false on a tampered body', () => {
    const hex = sign('{"hello":"world"}');
    expect(verifySignature(SECRET, '{"hello":"WORLD"}', hex)).toBe(false);
  });

  it('returns false on a wrong-length hex string', () => {
    expect(verifySignature(SECRET, 'body', 'deadbeef')).toBe(false);
  });

  it('returns false on a non-hex signature string', () => {
    // Hex decode of 'zz' produces zero bytes (Buffer.from
    // ignores invalid chars rather than throwing) — the
    // length-mismatch guard catches it.
    expect(verifySignature(SECRET, 'body', 'zzzzzz')).toBe(false);
  });
});
