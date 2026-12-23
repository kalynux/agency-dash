/**
 * Team accounts: the route gate, the screens a preset reaches, and the copy the
 * team endpoints' refusals resolve to.
 *
 * The route gate (`canOpen`) is what the dashboard, the tab bar and the quick
 * actions all ask, so a deep link meets the same answer as the sidebar.
 */
import { describe, it, expect } from 'vitest';
import { canOpen, requiredPermissionFor, visibleNav, PRIMARY_NAV, FOOTER_NAV } from '@/config/navigation';
import { OWNER_ONLY, PERMISSION } from '@/types/workspace.types';
import { getApiErrorMessage } from '@/lib/errors';
import { ApiError } from '@/types/api';
import { isFullAnalytics, type AgencyAnalyticsMeta } from '@/types/analytics.types';

/** A staff session holding exactly these keys (never OWNER_ONLY). */
const staff = (...keys: string[]) => (permission: string) => keys.includes(permission);
const owner = () => true;

const DISPATCHER = staff(
  PERMISSION.shipmentsRead,
  PERMISSION.shipmentsDispatch,
  PERMISSION.trackingView,
  PERMISSION.agentsRead,
  PERMISSION.ticketsManage,
);
const WAREHOUSE = staff(PERMISSION.inventoryManage, PERMISSION.shipmentsRead);

describe('requiredPermissionFor', () => {
  it.each([
    ['/dashboard/shipments', PERMISSION.shipmentsRead],
    ['/dashboard/shipments/combined-requests', PERMISSION.shipmentsRead],
    ['/dashboard/tracking', PERMISSION.trackingView],
    ['/dashboard/inventory/stock', PERMISSION.inventoryManage],
    ['/dashboard/cash/deposits', PERMISSION.codManage],
    ['/dashboard/agents/browse', PERMISSION.agentsManage],
    ['/dashboard/account/billing', PERMISSION.billingManage],
    ['/dashboard/team/members', OWNER_ONLY],
    ['/dashboard/team/activity/', OWNER_ONLY],
    ['/dashboard/account/closure', OWNER_ONLY],
    ['/dashboard/settings/policies', OWNER_ONLY],
  ])('%s needs %s', (path, permission) => {
    expect(requiredPermissionFor(path)).toBe(permission);
  });

  it('leaves personal screens open to everyone', () => {
    expect(requiredPermissionFor('/dashboard')).toBeUndefined();
    expect(requiredPermissionFor('/dashboard/notifications')).toBeUndefined();
    expect(requiredPermissionFor('/dashboard/account/profile')).toBeUndefined();
    expect(requiredPermissionFor('/dashboard/account/security')).toBeUndefined();
  });
});

describe('canOpen', () => {
  it('lets the owner open everything', () => {
    for (const path of ['/dashboard/team/roles', '/dashboard/account/closure', '/dashboard/cash/summary']) {
      expect(canOpen(path, owner)).toBe(true);
    }
  });

  it('keeps every team member off the team screen and the closure page', () => {
    const everything = staff(...Object.values(PERMISSION));
    expect(canOpen('/dashboard/team/members', everything)).toBe(false);
    expect(canOpen('/dashboard/account/closure', everything)).toBe(false);
  });

  it('opens what a dispatcher holds and nothing else', () => {
    expect(canOpen('/dashboard/shipments', DISPATCHER)).toBe(true);
    expect(canOpen('/dashboard/tracking', DISPATCHER)).toBe(true);
    expect(canOpen('/dashboard/agents/connections', DISPATCHER)).toBe(true);
    expect(canOpen('/dashboard/agents/browse', DISPATCHER)).toBe(false);
    expect(canOpen('/dashboard/cash/summary', DISPATCHER)).toBe(false);
    expect(canOpen('/dashboard/account/payout', DISPATCHER)).toBe(false);
  });

  it('gives a warehouse member the stock and nothing financial', () => {
    expect(canOpen('/dashboard/inventory/requests', WAREHOUSE)).toBe(true);
    expect(canOpen('/dashboard/transactions', WAREHOUSE)).toBe(false);
    expect(canOpen('/dashboard/analytics', WAREHOUSE)).toBe(false);
  });
});

describe('the Team menu', () => {
  const hasTeam = (items: typeof PRIMARY_NAV) => items.some((i) => i.path === '/dashboard/team');

  it('shows to the owner and hides from staff', () => {
    expect(hasTeam(visibleNav(PRIMARY_NAV, owner))).toBe(true);
    expect(hasTeam(visibleNav(PRIMARY_NAV, DISPATCHER))).toBe(false);
  });

  it('keeps the Profile entry for staff (it is their seat)', () => {
    // A trimmed menu takes its first child's path, so find it by its label.
    const account = visibleNav(FOOTER_NAV, WAREHOUSE).find((i) => i.labelKey === 'nav:footer.account');
    expect(account?.children?.some((c) => c.path === '/dashboard/account/profile')).toBe(true);
    expect(account?.children?.some((c) => c.path === '/dashboard/account/verification')).toBe(false);
  });
});

describe('team refusals', () => {
  const err = (code: string, details?: unknown) => new ApiError(409, code, 'raw server text', details);

  it('quotes the seat limit', () => {
    expect(getApiErrorMessage(err('TEAM_SEAT_LIMIT_REACHED', { limit: 3, used: 3 }))).toBe(
      'Your plan allows 3 team seats and 3 are taken. Upgrade the plan or remove someone first.',
    );
  });

  it('names the people holding a depot', () => {
    expect(getApiErrorMessage(err('TEAM_LOCATION_IN_USE', { members: ['Awa', 'Paul'] }))).toMatch(/Awa, Paul/);
    // No names → the code's own copy.
    expect(getApiErrorMessage(err('TEAM_LOCATION_IN_USE', { members: [] }))).toBe(
      'Team members are limited to this depot. Change their locations first.',
    );
  });

  it('counts the members still holding a role', () => {
    expect(getApiErrorMessage(err('TEAM_ROLE_IN_USE', { members: 1 }))).toMatch(/^1 member still holds/);
    expect(getApiErrorMessage(err('TEAM_ROLE_IN_USE', { members: 4 }))).toMatch(/^4 members still hold/);
  });

  it('says which address an invitation wants', () => {
    expect(
      getApiErrorMessage(new ApiError(403, 'TEAM_INVITE_ADDRESS_MISMATCH', '', { hint: 'sign_in_with_invited_phone' })),
    ).toMatch(/another phone number/);
  });
});

describe('isFullAnalytics', () => {
  const full = {
    deliveries: { delivered: 1, returned: 0, failed: 0 },
    cod: {},
    payouts: {},
  } as never;
  const activity = { deliveries: { delivered: 1, returned: 0, failed: 0 } } as never;
  const meta = (view?: 'full' | 'activity') => ({ view }) as AgencyAnalyticsMeta;

  it('reads the full report for the owner and an older server', () => {
    expect(isFullAnalytics(full, meta('full'))).toBe(true);
    expect(isFullAnalytics(full, meta())).toBe(true);
    expect(isFullAnalytics(full, null)).toBe(true);
  });

  it('reads the activity view when the server says so or the money sections are absent', () => {
    expect(isFullAnalytics(full, meta('activity'))).toBe(false);
    expect(isFullAnalytics(activity, meta())).toBe(false);
  });
});
