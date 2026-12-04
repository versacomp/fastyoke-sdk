// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { makeMockFetcher, makeConfig, parseQs } from './helpers';
import { PublicBookingClient, BookingClient } from '../src/client/booking';

describe('PublicBookingClient', () => {
  it('reserve posts the public body and returns the outcome', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { json: { reservation_record_id: 'r1', state: 'Requested', manage_token: 'm1', deposit_required: true, deposit_amount: 25 } },
    ]);
    const c = new PublicBookingClient({ fetcher });
    const out = await c.reserve('portal-1', {
      resourceId: 'res-1', customerName: 'Ada', start: '2026-09-20T10:00:00Z', end: '2026-09-20T11:00:00Z', quantity: 1,
    });
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toContain('/public/booking/portal-1/reserve');
    expect(requests[0].body).toEqual({
      resource_id: 'res-1', customer_name: 'Ada', start: '2026-09-20T10:00:00Z', end: '2026-09-20T11:00:00Z', quantity: 1,
    });
    expect(out.manage_token).toBe('m1');
  });

  it('availability builds the query without tenant scoping', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: [] }]);
    const c = new PublicBookingClient({ fetcher });
    await c.getAvailability('portal-1', { from: '2026-09-20T00:00:00Z', to: '2026-09-21T00:00:00Z', resourceId: 'res-1' });
    const qs = parseQs(requests[0].url);
    expect(qs.from).toBe('2026-09-20T00:00:00Z');
    expect(qs.resource_id).toBe('res-1');
    expect(qs.tenant_id).toBeUndefined();
  });

  it('cancel POSTs the manage token', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: { cancelled: true } }]);
    const c = new PublicBookingClient({ fetcher });
    const out = await c.cancel('m1');
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toContain('/public/booking/manage/m1/cancel');
    expect(out.cancelled).toBe(true);
  });
});

describe('BookingClient (authed)', () => {
  it('book posts tenant_id + fields', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { json: { reservation_record_id: 'r1', job_id: 'j1', state: 'Confirmed', deposit_required: false, deposit_amount: 0, deposit_status: 'none' } },
    ]);
    const c = new BookingClient(makeConfig(fetcher));
    await c.book({ resourceId: 'res-1', start: '2026-09-20T10:00:00Z', end: '2026-09-20T11:00:00Z', quantity: 2 });
    expect(requests[0].url).toContain('/tenant/reservations/book');
    expect(requests[0].body).toEqual({
      tenant_id: 'tenant-1', resource_id: 'res-1', start: '2026-09-20T10:00:00Z', end: '2026-09-20T11:00:00Z', quantity: 2,
    });
  });

  it('availability sends tenant_id in the query', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: [] }]);
    const c = new BookingClient(makeConfig(fetcher));
    await c.availability({ from: '2026-09-20T00:00:00Z', to: '2026-09-21T00:00:00Z' });
    const qs = parseQs(requests[0].url);
    expect(qs.tenant_id).toBe('tenant-1');
    expect(qs.from).toBe('2026-09-20T00:00:00Z');
  });

  it('mintPortalToken returns the token', async () => {
    const { fetcher } = makeMockFetcher([{ json: { token: 'ptok' } }]);
    const c = new BookingClient(makeConfig(fetcher));
    expect((await c.mintPortalToken()).token).toBe('ptok');
  });
});
