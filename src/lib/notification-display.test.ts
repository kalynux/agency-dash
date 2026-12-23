/**
 * The notification deep-link vocabulary (api-doc/notifications/deep-links.md).
 *
 * The backend pins its half with `npm run test:notification-deeplinks`, whose
 * last assertion is that its own document still lists these eight. This is our
 * half: every label it can send, and exactly one route each.
 *
 * Four of the eight used to resolve. The other four — `shipments/:id`,
 * `tickets/:id`, `vendor-connections/:id`, `cod/deposits/:id` — were prefixed
 * blindly onto `/dashboard/`, matched no route, and were swallowed by the
 * catch-all to the Overview: not a 404, a silent wrong page.
 */
import { describe, it, expect } from 'vitest';
import { Bell, Gauge, Receipt, Truck } from 'lucide-react';
import { resolveDeepLink, notificationHref, notificationVisual } from './notification-display';

const ID = '665f1f77bcf86cd799439011';

describe('resolveDeepLink', () => {
  it('resolves all eight agency labels', () => {
    expect(resolveDeepLink(`shipments/${ID}`)).toBe(`/dashboard/shipments?open=${ID}`);
    expect(resolveDeepLink(`tickets/${ID}`)).toBe(`/dashboard/tickets?open=${ID}`);
    expect(resolveDeepLink(`vendor-connections/${ID}`)).toBe(
      `/dashboard/vendors/connections?open=${ID}`,
    );
    expect(resolveDeepLink(`cod/deposits/${ID}`)).toBe(`/dashboard/cash/deposits?open=${ID}`);
    expect(resolveDeepLink(`stock-requests/${ID}`)).toBe(
      `/dashboard/inventory/requests?open=${ID}`,
    );
    expect(resolveDeepLink(`agents/${ID}`)).toBe(`/dashboard/agents/${ID}`);
    expect(resolveDeepLink('plans')).toBe('/dashboard/account/billing');
    expect(resolveDeepLink('settings/storage')).toBe('/dashboard/media');
  });

  it('keeps `settings/storage` a label rather than reading `storage` as an id', () => {
    // Why the whole path is tried before splitting at the last slash. Getting
    // this backwards sends a storage alert to the settings screen with a
    // meaningless `?open=storage`.
    expect(resolveDeepLink('settings/storage')).toBe('/dashboard/media');
    expect(resolveDeepLink('settings/policies')).toBeNull();
  });

  it('carries a CONTRACT id on `agents`, landing on the tab slot', () => {
    // `Agents.tsx` sniffs a contract id in `:tab` on purpose. Noted because a
    // future `agents/:agentId` route would silently capture this.
    expect(resolveDeepLink(`agents/${ID}`)).toBe(`/dashboard/agents/${ID}`);
  });

  it('finds the id by position, not by shape', () => {
    // Rule 3 is "at most one id, always last" and says nothing about ObjectIds.
    // Pattern-matching 24 hex characters instead would drop the button the day
    // an id looks different.
    expect(resolveDeepLink('shipments/7')).toBe('/dashboard/shipments?open=7');
    expect(resolveDeepLink('tickets/TCK-2026-1')).toBe('/dashboard/tickets?open=TCK-2026-1');
  });

  it('tolerates the shapes a URL arrives in', () => {
    expect(resolveDeepLink(`/shipments/${ID}`)).toBe(`/dashboard/shipments?open=${ID}`);
    expect(resolveDeepLink(`/dashboard/shipments/${ID}`)).toBe(`/dashboard/shipments?open=${ID}`);
    expect(resolveDeepLink(`shipments/${ID}/`)).toBe(`/dashboard/shipments?open=${ID}`);
    expect(resolveDeepLink(`//dashboard//shipments/${ID}`)).toBe(
      `/dashboard/shipments?open=${ID}`,
    );
    expect(resolveDeepLink(`shipments/${ID}?utm=x`)).toBe(`/dashboard/shipments?open=${ID}`);
  });

  it('returns null for an unknown label rather than inventing a destination', () => {
    // Rule 5. This is what lets the backend add a label before we ship a case
    // for it: the worst outcome is a notification that does not navigate.
    expect(resolveDeepLink('bookings/1')).toBeNull();
    expect(resolveDeepLink('products/1')).toBeNull();
    expect(resolveDeepLink('')).toBeNull();
    expect(resolveDeepLink('/')).toBeNull();
    expect(resolveDeepLink('dashboard')).toBeNull();
  });

  it('resolves an idless label to its landing screen', () => {
    // The backend never sends these bare, but a person editing a URL might.
    expect(resolveDeepLink('shipments')).toBe('/dashboard/shipments');
    expect(resolveDeepLink('agents')).toBe('/dashboard/agents/connections');
  });
});

describe('notificationHref', () => {
  it('falls back to the inbox, which is always true', () => {
    // The notification the user tapped is on it — unlike any screen we could
    // guess at from a label we do not know.
    expect(notificationHref(null)).toBe('/dashboard/notifications');
    expect(notificationHref({ label: 'View', path: '' })).toBe('/dashboard/notifications');
    expect(notificationHref({ label: 'View', path: 'bookings/1' })).toBe(
      '/dashboard/notifications',
    );
  });

  it('routes a known action to its screen', () => {
    expect(notificationHref({ label: 'View shipment', path: `shipments/${ID}` })).toBe(
      `/dashboard/shipments?open=${ID}`,
    );
  });
});

// 2026-10-02 — the ninth label. `cod.limit.pinned` / `.released` send it.
describe('cod/limit', () => {
  it('lands on the Cash → Summary limit gauge', () => {
    expect(resolveDeepLink('cod/limit')).toBe('/dashboard/cash/summary');
    expect(resolveDeepLink('/dashboard/cod/limit')).toBe('/dashboard/cash/summary');
    expect(notificationHref({ label: 'View limit', path: 'cod/limit' })).toBe(
      '/dashboard/cash/summary',
    );
  });

  it('does not disturb the labels that share its prefix or its neighbours', () => {
    // Same first segment: `limit` must not become a deposit id, and a deposit
    // id must not be read as an idless label.
    expect(resolveDeepLink('cod/deposits/x')).toBe('/dashboard/cash/deposits?open=x');
    expect(resolveDeepLink('shipments/x')).toBe('/dashboard/shipments?open=x');
    // `cod` alone is not a label.
    expect(resolveDeepLink('cod')).toBeNull();
  });
});

describe('notificationVisual — 2026-10-02 types', () => {
  it('gives delivery-fee proposals their own icon and colour', () => {
    for (const type of [
      'delivery_fee_proposal.approved',
      'delivery_fee_proposal.rejected',
      'delivery_fee_proposal.agent_proposed',
      'delivery_fee_proposal.agent_edited',
    ]) {
      const v = notificationVisual(type);
      expect(v.icon).toBe(Receipt);
      expect(v.icon).not.toBe(Bell);
    }
  });

  it('opens the shipment for the payer proposal types (ADR-A12, 2026-10-14)', () => {
    const id = '66fc0000000000000000aaaa';
    for (const type of [
      'delivery_fee_proposal.payer_proposed',
      'delivery_fee_proposal.payer_edited',
      'delivery_fee_proposal.payer_withdrawn',
      'delivery_fee_proposal.payer_paid',
    ]) {
      expect(notificationVisual(type).icon).toBe(Receipt);
      expect(notificationHref({ label: 'View', path: `shipments/${id}` }, type)).toBe(
        `/dashboard/shipments?open=${id}`,
      );
    }
  });

  it('reads every codLimitUpdates type as one stream, not routine shipment traffic', () => {
    for (const type of [
      'shipment.cod_limit.forced',
      'shipment.assignment.cod_limit_blocked',
      'connection.cod_terms_changed',
      'cod.limit.pinned',
      'cod.limit.released',
    ]) {
      expect(notificationVisual(type).icon).toBe(Gauge);
    }
    // The types they replace keep the shipment look.
    expect(notificationVisual('shipment.assigned').icon).toBe(Truck);
    expect(notificationVisual('shipment.assignment.unfilled').icon).toBe(Truck);
  });
});

// 2026-10-04 — ADR-A11. A customer asks for one price on several parcels. The
// button is the shared `shipments/{firstShipmentId}` label, but the request is
// answered on its own screen.
describe('combined_delivery_request.received', () => {
  const type = 'combined_delivery_request.received';

  it('opens the combined-requests screen, pointing at the request holding that parcel', () => {
    expect(notificationHref({ label: 'View shipment', path: `shipments/${ID}` }, type)).toBe(
      `/dashboard/shipments/combined-requests?shipment=${ID}`,
    );
    expect(notificationHref(null, type)).toBe('/dashboard/shipments/combined-requests');
  });

  it('still opens the parcel when the type is not known (an older push payload)', () => {
    expect(notificationHref({ label: 'View shipment', path: `shipments/${ID}` })).toBe(
      `/dashboard/shipments?open=${ID}`,
    );
  });

  it('reads as a fee negotiation, not shipment traffic', () => {
    expect(notificationVisual(type).icon).toBe(Receipt);
  });
});

// 2026-10-04 — the tenth label (ADR-A10). `account.closure_requested` sends it.
describe('account/closure', () => {
  it('lands on the closure screen, not on an Account tab', () => {
    expect(resolveDeepLink('account/closure')).toBe('/dashboard/account/closure');
    // The emailed button: `{AGENCY_APP_URL}/account/closure`.
    expect(resolveDeepLink('/account/closure')).toBe('/dashboard/account/closure');
    expect(resolveDeepLink('/dashboard/account/closure')).toBe('/dashboard/account/closure');
    expect(notificationHref({ label: 'Review request', path: 'account/closure' })).toBe(
      '/dashboard/account/closure',
    );
  });

  it('is not read as `account` carrying an id', () => {
    expect(resolveDeepLink('account')).toBeNull();
    expect(resolveDeepLink('account/x')).toBeNull();
  });

  it('gives the request its own look, and leaves the counterparty notices in their streams', () => {
    expect(notificationVisual('account.closure_requested').icon).not.toBe(
      notificationVisual('connection.ended_by_closure').icon,
    );
    expect(notificationVisual('connection.ended_by_closure').icon).toBe(
      notificationVisual('connection.approved').icon,
    );
    expect(notificationVisual('agent_contract.ended_by_closure').icon).toBe(
      notificationVisual('agent_contract.approved').icon,
    );
  });
});

// 2026-12-23 — the eleventh label. `team.invitation_accepted` / `.invitation_declined`.
describe('team', () => {
  it('lands on the Team screen, members tab', () => {
    expect(resolveDeepLink('team')).toBe('/dashboard/team/members');
    // The emailed button: `{AGENCY_APP_URL}/team`.
    expect(resolveDeepLink('/team')).toBe('/dashboard/team/members');
    expect(
      notificationHref({ label: 'Open team', path: 'team' }, 'team.invitation_accepted'),
    ).toBe('/dashboard/team/members');
  });

  it('is not confused with the invitation page', () => {
    expect(resolveDeepLink('team-invitation')).toBeNull();
  });

  it('has its own look, the same for accepted and declined', () => {
    expect(notificationVisual('team.invitation_accepted').icon).toBe(
      notificationVisual('team.invitation_declined').icon,
    );
    expect(notificationVisual('team.invitation_accepted').icon).not.toBe(notificationVisual('other').icon);
  });
});