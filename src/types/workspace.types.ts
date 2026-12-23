// Team accounts — workspaces, the sign-in steps and the session's team context.
// Contract: api-doc/auth/workspaces.md (and FRONTEND-CHANGELOG-team-accounts.md).

import type { AgencyAuthSession, AuthTokens } from '@/types/api';
import type { FileRef } from '@/types/file.types';

/** Opaque — `own:agency`, `team:<memberId>`, … Never build one; use what the API sent. */
export type WorkspaceId = string;

/** Which app a workspace lives in. Only `agency` is entered here; the rest are handed off. */
export type WorkspaceApp = 'customer' | 'vendor' | 'agency' | 'agent';

/**
 * Why a listed workspace cannot be entered now. A closed set server-side; an
 * unknown value is rendered as unavailable with no reason.
 *
 *  - `suspended` — the seat itself is suspended;
 *  - `business_suspended` — the platform suspended the business;
 *  - `business_unavailable` — an administrator suspended the business OWNER's
 *    personal account, which locks the whole team out until reinstated (O-26).
 */
export type WorkspaceUnavailableReason = 'suspended' | 'business_suspended' | 'business_unavailable';

export const WORKSPACE_UNAVAILABLE_REASONS: readonly WorkspaceUnavailableReason[] = [
  'suspended',
  'business_suspended',
  'business_unavailable',
];

export interface Workspace {
  id: WorkspaceId;
  kind: 'own' | 'team';
  /** The role a session in this workspace carries. */
  role: string;
  app: WorkspaceApp;
  /** Vendor / agency workspaces only — the Store or Magazin name and logo. */
  businessId?: string;
  businessName?: string;
  logo?: FileRef | null;
  /** Team workspaces only, already in the member's language. */
  roleLabels?: string[];
  available: boolean;
  /** Present only when `available` is false. */
  reason?: WorkspaceUnavailableReason | string;
  /** Only on `GET /api/me/workspaces`: the session's own workspace. */
  current?: boolean;
}

export interface WorkspaceList {
  current: WorkspaceId;
  workspaces: Workspace[];
}

/** Where a chosen workspace lives when it is not this app. `url` is null when the server has no address for it. */
export interface Handoff {
  app: WorkspaceApp | string;
  url: string | null;
}

/** A session, as login / workspace / switch / handoff-redeem deliver it. */
export type WorkspaceSession = AgencyAuthSession & {
  /** Present on the workspace endpoints; absent on a plain login. */
  workspaceId?: WorkspaceId;
  tokens?: AuthTokens;
};

/** The three answers of `POST …/login` (and of `…/workspace` / `…/switch-workspace`). */
export type SignInResult =
  | { step: 'signed_in'; session: WorkspaceSession }
  | {
      step: 'choose_workspace';
      ticket: string;
      /** Seconds. 300 today, and the ticket works once. */
      ticketExpiresIn: number;
      workspaces: Workspace[];
    }
  | { step: 'handoff'; handoff: Handoff };

/** The wire shape behind {@link SignInResult}: a session body with no `step`, or a step body. */
export interface SignInWireBody {
  step?: 'signed_in' | 'choose_workspace' | 'handoff';
  ticket?: string;
  ticketExpiresIn?: number;
  workspaces?: Workspace[];
  handoff?: Handoff;
}

/**
 * `GET /api/me/team-context` — what THIS session may do inside its business.
 * Drives navigation and buttons; the server still refuses on every route.
 *
 * An owner gets `isOwner: true` and every permission of the business type.
 */
export interface TeamContext {
  workspaceId: WorkspaceId;
  isOwner: boolean;
  roleLabels: string[];
  permissions: string[];
  scope: {
    all: boolean;
    locations?: { kind: string; id: string }[];
    includeUnlocated?: boolean;
  };
  topics: string[];
}

/**
 * The agency permission that opens the file library — list, details, rename,
 * delete (owner decision O-25). Uploading and `GET /api/files/storage` need none.
 * See api-doc/agency/storage.md § Team members.
 */
export const MEDIA_LIBRARY_PERMISSION = 'magazin.edit';

/**
 * The agency permission catalog (api-doc/agency/team.md; the backend's
 * `AGENCY_PERMISSIONS`). Only what this app checks is named here — the team
 * screen always reads the grantable list from `GET /api/agency/team/permissions`.
 *
 * `OWNER_ONLY` is not a key the server knows: it marks what no grant can open
 * (the team screen, payout setup, identity verification, closing the agency,
 * the notification switches). `can(OWNER_ONLY)` is true for the owner only.
 */
export const PERMISSION = {
  shipmentsRead: 'shipments.read',
  shipmentsDispatch: 'shipments.dispatch',
  trackingView: 'tracking.view',
  agentsRead: 'agents.read',
  agentsManage: 'agents.manage',
  inventoryManage: 'inventory.manage',
  vendorsManage: 'vendors.manage',
  magazinEdit: 'magazin.edit',
  reviewsReply: 'reviews.reply',
  ticketsManage: 'tickets.manage',
  analyticsRead: 'analytics.read',
  codManage: 'cod.manage',
  moneyRead: 'money.read',
  billingManage: 'billing.manage',
  payoutsRequest: 'payouts.request',
} as const;

export const OWNER_ONLY = 'owner';

/** Like `OWNER_ONLY`, the other way round: a staff session's own screens (its seat). */
export const STAFF_ONLY = 'staff';
