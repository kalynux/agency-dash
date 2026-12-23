import {
  LayoutDashboard,
  Truck,
  Boxes,
  Bell,
  Ticket,
  Users,
  Banknote,
  UserCog,
  User,
  MapPin,
  Shield,
  ShieldCheck,
  Wallet,
  Settings,
  ScrollText,
  SlidersHorizontal,
  Store,
  Handshake,
  Search,
  Radio,
  Gauge,
  HandCoins,
  Send,
  AlertTriangle,
  CreditCard,
  Receipt,
  BarChart3,
  Image,
  ClipboardList,
  FileText,
  Star,
  History,
  Package,
  Scale,
  Gift,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { MEDIA_LIBRARY_PERMISSION, OWNER_ONLY, PERMISSION as P } from '@/types/workspace.types';

/**
 * Single source of truth for the dashboard navigation.
 *
 * Every menu and submenu is a real route (absolute `/dashboard/...` path).
 * Consumed by the desktop Sidebar, MobileTabBar and MobileMoreDrawer.
 *
 * Labels are translation keys, not copy — this table is module-scope data
 * evaluated once at import, so it cannot hold a translated string (it would
 * freeze in whatever language was active at boot). Consumers resolve it at
 * render with `tx(t, item.labelKey)`.
 */

export type NavBadge =
  | 'shipments'
  | 'notifications'
  | 'vendorConnections'
  | 'agentContracts'
  | 'stockRequests'
  | 'feeProposals';

export interface NavChild {
  /** `nav:` namespace key, resolved at render. */
  labelKey: string;
  icon: LucideIcon;
  path: string;
  badge?: NavBadge;
  disabled?: boolean;
  /** Team accounts: hidden from a staff session without this permission key. */
  permission?: string;
}

export interface NavItem {
  /** `nav:` namespace key, resolved at render. */
  labelKey: string;
  icon: LucideIcon;
  /** Absolute route. For a parent with children this is its default child route. */
  path: string;
  badge?: NavBadge;
  disabled?: boolean;
  /**
   * Team accounts: hidden from a staff session that lacks this permission key
   * (`GET /api/me/team-context` → `permissions`). Owners hold every key. The
   * server still refuses the route; this only keeps a dead end out of the menu.
   */
  permission?: string;
  children?: NavChild[];
}

/**
 * The entries a session may see: items and children whose `permission` it
 * holds, and parents that still have a child left. `can` comes from
 * `useTeamContext()`; for an owner it is always true, so nothing changes.
 */
export function visibleNav(items: NavItem[], can: (permission: string) => boolean): NavItem[] {
  const out: NavItem[] = [];
  for (const item of items) {
    if (item.permission && !can(item.permission)) continue;
    if (!item.children?.length) {
      out.push(item);
      continue;
    }
    const children = item.children.filter((c) => !c.permission || can(c.permission));
    if (children.length === 0) continue;
    out.push(children.length === item.children.length ? item : { ...item, children, path: children[0].path });
  }
  return out;
}

// ─── Top group (scrolls) ──────────────────────────────────────────────────────

export const PRIMARY_NAV: NavItem[] = [
  { labelKey: 'nav:primary.overview', path: '/dashboard', icon: LayoutDashboard },
  { labelKey: 'nav:primary.shipments', path: '/dashboard/shipments', icon: Truck, badge: 'shipments', permission: P.shipmentsRead },
  // Fees the vendor or the customer proposed (ADR-A12). Badged: a pending one
  // holds that parcel's pickup until we answer. Its own top-level route, not
  // `/dashboard/shipments/…`, so the prefix match doesn't light Shipments too.
  { labelKey: 'nav:primary.feeProposals', path: '/dashboard/fee-proposals', icon: Scale, badge: 'feeProposals', permission: P.shipmentsRead },
  { labelKey: 'nav:primary.tracking', path: '/dashboard/tracking', icon: Radio, permission: P.trackingView },
  // Sits next to the shipment surfaces on purpose: storage-based stock is what
  // those shipments are picked from. The requests child is the agency half of the
  // two-signature stock flow — a SKU's quantity cannot move without an answer
  // there, so it badges.
  {
    labelKey: 'nav:primary.inventory',
    path: '/dashboard/inventory',
    icon: Boxes,
    badge: 'stockRequests',
    children: [
      { labelKey: 'nav:primary.inventoryStock', path: '/dashboard/inventory/stock', icon: Boxes, permission: P.inventoryManage },
      {
        labelKey: 'nav:primary.inventoryRequests',
        path: '/dashboard/inventory/requests',
        icon: ClipboardList,
        badge: 'stockRequests',
        permission: P.inventoryManage,
      },
      // The monthly rent record for the shelves above. No badge: nothing chases
      // an open statement on either side, so a count here would imply an
      // obligation the platform does not actually track.
      {
        labelKey: 'nav:primary.inventoryStatements',
        path: '/dashboard/inventory/statements',
        icon: FileText,
        // Storage invoices sit with the vendor relationship server-side.
        permission: P.vendorsManage,
      },
    ],
  },
  // The file library — list, details, rename, delete — needs `magazin.edit` for
  // a team member (O-25); uploading from a form never does.
  { labelKey: 'nav:primary.media', path: '/dashboard/media', icon: Image, permission: MEDIA_LIBRARY_PERMISSION },
  { labelKey: 'nav:primary.transactions', path: '/dashboard/transactions', icon: Receipt, permission: P.moneyRead },
  // What was actually credited over a period — earnings, outcomes, COD cash
  // (kept apart: it is a liability, not income), per-agent and payouts.
  { labelKey: 'nav:primary.analytics', path: '/dashboard/analytics', icon: BarChart3, permission: P.analyticsRead },
  {
    labelKey: 'nav:primary.cash',
    path: '/dashboard/cash',
    icon: Banknote,
    permission: P.codManage,
    children: [
      { labelKey: 'nav:primary.cashSummary', path: '/dashboard/cash/summary', icon: Gauge },
      { labelKey: 'nav:primary.cashDeposits', path: '/dashboard/cash/deposits', icon: HandCoins },
      { labelKey: 'nav:primary.cashRemittances', path: '/dashboard/cash/remittances', icon: Send },
      { labelKey: 'nav:primary.cashDiscrepancies', path: '/dashboard/cash/discrepancies', icon: AlertTriangle },
    ],
  },
  { labelKey: 'nav:primary.notifications', path: '/dashboard/notifications', icon: Bell, badge: 'notifications' },
  { labelKey: 'nav:primary.tickets', path: '/dashboard/tickets', icon: Ticket, permission: P.ticketsManage },
  {
    labelKey: 'nav:primary.agents',
    path: '/dashboard/agents',
    icon: Users,
    badge: 'agentContracts',
    children: [
      { labelKey: 'nav:primary.agentsConnections', path: '/dashboard/agents/connections', icon: Handshake, permission: P.agentsRead },
      { labelKey: 'nav:primary.agentsBrowse', path: '/dashboard/agents/browse', icon: Search, permission: P.agentsManage },
      // No badge: the membership log is a record, not an inbox — nothing chases
      // an unread entry, and a count here would imply an obligation the platform
      // does not track. Same reasoning as the Inventory statements tab.
      { labelKey: 'nav:primary.agentsHistory', path: '/dashboard/agents/history', icon: History, permission: P.agentsRead },
      // The delivery reviews this agency has WRITTEN, about its own agents' runs
      // — an employer's supervision record, which is why it sits under Agents
      // rather than under Shipments. No badge for the same reason as History: a
      // held review is waiting on a moderator, never on the agency, so a count
      // would imply an action that does not exist.
      { labelKey: 'nav:primary.agentsReviews', path: '/dashboard/agents/reviews', icon: Star, permission: P.reviewsReply },
    ],
  },
  {
    labelKey: 'nav:primary.vendors',
    path: '/dashboard/vendors',
    icon: Store,
    badge: 'vendorConnections',
    permission: P.vendorsManage,
    children: [
      { labelKey: 'nav:primary.vendorsConnections', path: '/dashboard/vendors/connections', icon: Handshake },
      { labelKey: 'nav:primary.vendorsBrowse', path: '/dashboard/vendors/browse', icon: Search },
      { labelKey: 'nav:primary.vendorsProducts', path: '/dashboard/vendors/products', icon: Package },
    ],
  },
  // Team accounts (api-doc/agency/team.md): the owner's own screen — every
  // route under /api/agency/team is owner-only, whatever a member was granted.
  {
    labelKey: 'nav:primary.team',
    path: '/dashboard/team',
    icon: UsersRound,
    permission: OWNER_ONLY,
    children: [
      { labelKey: 'nav:primary.teamMembers', path: '/dashboard/team/members', icon: UsersRound },
      { labelKey: 'nav:primary.teamRoles', path: '/dashboard/team/roles', icon: Shield },
      { labelKey: 'nav:primary.teamActivity', path: '/dashboard/team/activity', icon: History },
    ],
  },
];

// ─── Bottom group (pinned above Platform Status) ──────────────────────────────

export const FOOTER_NAV: NavItem[] = [
  {
    labelKey: 'nav:footer.account',
    path: '/dashboard/account',
    icon: UserCog,
    children: [
      // For a team member this is their own seat, not the agency's profile
      // (see Account → TeamSeatSettings).
      { labelKey: 'nav:footer.accountProfile', path: '/dashboard/account/profile', icon: User },
      { labelKey: 'nav:footer.accountStore', path: '/dashboard/account/store', icon: Store, permission: P.magazinEdit },
      { labelKey: 'nav:footer.accountLocations', path: '/dashboard/account/locations', icon: MapPin, permission: P.magazinEdit },
      // Identity verification (KYC). Sits after Locations because the reviewers'
      // rules key off whether the agency has a depot address on file at all.
      { labelKey: 'nav:footer.accountVerification', path: '/dashboard/account/verification', icon: ShieldCheck, permission: OWNER_ONLY },
      { labelKey: 'nav:footer.accountSecurity', path: '/dashboard/account/security', icon: Shield },
      { labelKey: 'nav:footer.accountBilling', path: '/dashboard/account/billing', icon: CreditCard, permission: P.billingManage },
      { labelKey: 'nav:footer.accountPayout', path: '/dashboard/account/payout', icon: Wallet, permission: P.moneyRead },
      // Beside Payout, and never merged with it: a partner's referral balance is
      // separate money with its own withdrawal and its own minimum.
      // The agency's partner balance; a staff session would file under the
      // person's own role instead (workspaces.md § Personal routes).
      { labelKey: 'nav:footer.accountReferrals', path: '/dashboard/account/referrals', icon: Gift, permission: OWNER_ONLY },
    ],
  },
  {
    labelKey: 'nav:footer.settings',
    path: '/dashboard/settings',
    icon: Settings,
    children: [
      // `policies` is an owner-only field of PATCH /agency/profile, and the
      // notification switches are owner-only (staff opt in on their seat).
      { labelKey: 'nav:footer.settingsPolicies', path: '/dashboard/settings/policies', icon: ScrollText, permission: OWNER_ONLY },
      { labelKey: 'nav:footer.settingsNotifications', path: '/dashboard/settings/notifications', icon: Bell, permission: OWNER_ONLY },
      { labelKey: 'nav:footer.settingsPreferences', path: '/dashboard/settings/preferences', icon: SlidersHorizontal },
    ],
  },
];

export const ALL_NAV: NavItem[] = [...PRIMARY_NAV, ...FOOTER_NAV];

/**
 * The bottom tab bar's destinations, left to right.
 *
 * The bar itself is hand-built in `MobileTabBar` because each button carries its
 * own icon, badge and label; this is the one thing about it that a second piece
 * of code needs — the ORDER — and it is what swiping between sections steps
 * through. Keep it in step with the buttons: a swipe that lands somewhere the
 * bar does not highlight is worse than no swipe at all.
 *
 * The FAB is absent on purpose. It opens a sheet of quick actions rather than
 * going anywhere, so there is nothing to swipe to.
 */
export const MOBILE_TAB_PATHS = [
  '/dashboard',
  '/dashboard/shipments',
  '/dashboard/account/payout',
] as const;

// ─── Route → menu lookup ──────────────────────────────────────────────────────

export interface NavTrail {
  parent: NavItem;
  /** Absent when the route is a top-level menu with no submenu of its own. */
  child?: NavChild;
}

/**
 * The menu (and submenu) a route belongs to — what a page header renders as its
 * breadcrumb, so the crumb always reads exactly like the sidebar entry the user
 * clicked.
 *
 * Longest match wins, so `/dashboard/account/profile` resolves to the Profile
 * child rather than to its Account parent. Only an entry that *has* children
 * matches by prefix; otherwise Overview (`/dashboard`) would swallow every route
 * in the app. A deep link below a leaf (`…/agents/connections/{id}`) still
 * resolves, because the leaf it hangs off is a child of one that has children.
 */
export function findNavTrail(pathname: string): NavTrail | null {
  const path = pathname.replace(/\/+$/, '') || '/dashboard';

  let best: NavTrail | null = null;
  let bestLength = -1;
  const consider = (candidate: string, byPrefix: boolean, trail: NavTrail) => {
    const hit = path === candidate || (byPrefix && path.startsWith(`${candidate}/`));
    if (hit && candidate.length > bestLength) {
      bestLength = candidate.length;
      best = trail;
    }
  };

  for (const parent of ALL_NAV) {
    const children = parent.children ?? [];
    for (const child of children) consider(child.path, true, { parent, child });
    consider(parent.path, children.length > 0, { parent });
  }
  return best;
}

// ─── Route → permission ───────────────────────────────────────────────────────

/** Routes that are not a menu entry but need a key all the same. */
const EXTRA_ROUTE_PERMISSIONS: ReadonlyArray<readonly [string, string]> = [
  // An administrator's closure request is answered by the owner only.
  ['/dashboard/account/closure', OWNER_ONLY],
  ['/dashboard/shipments/combined-requests', P.shipmentsRead],
];

/**
 * The key a route needs, if any: the submenu's own, else its menu's. What the
 * dashboard's route gate, the bottom tab bar and the quick actions check, so a
 * deep link, a bookmark and a tap all meet the same answer the sidebar gives.
 */
export function requiredPermissionFor(pathname: string): string | undefined {
  const path = pathname.replace(/\/+$/, '');
  for (const [route, permission] of EXTRA_ROUTE_PERMISSIONS) {
    if (path === route || path.startsWith(`${route}/`)) return permission;
  }
  const trail = findNavTrail(path);
  if (!trail) return undefined;
  return trail.child?.permission ?? trail.parent.permission;
}

/** Whether a session with `can` may open `pathname` (see `requiredPermissionFor`). */
export function canOpen(pathname: string, can: (permission: string) => boolean): boolean {
  const permission = requiredPermissionFor(pathname);
  return !permission || can(permission);
}
