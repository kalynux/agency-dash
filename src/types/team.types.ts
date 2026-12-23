// Team accounts — the owner's team screen, the invitee's page and a staff
// member's own seat. Contract: api-doc/agency/team.md (differences only),
// api-doc/vendor/team.md in the backend repo (the shared API) and
// api-doc/auth/workspaces.md § Invitations / § The staff member's own seats.

import type { FileRef } from '@/types/file.types';
import type { WorkspaceId } from '@/types/workspace.types';

export interface TeamEnvelope<T> {
  success: boolean;
  data: T;
}

export interface TeamPageMeta {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface TeamPaged<T> {
  success: boolean;
  data: T[];
  meta: TeamPageMeta;
}

// ─── Members ──────────────────────────────────────────────────────────────────

export type TeamMemberStatus = 'invited' | 'active' | 'suspended' | 'removed';

/** A role as SENT: a preset by key, or one of the agency's custom roles. */
export type TeamRoleAssignment = { kind: 'preset'; key: string } | { kind: 'custom'; roleId: string };

/** A role as READ on a member: the assignment plus its label. */
export type TeamMemberRole = TeamRoleAssignment & { label?: string };

export interface TeamScopeLocation {
  kind: 'vendor_address' | 'agency_depot';
  id: string;
  /** Required for an `agency_depot` — the agency's own id (`GET /locations` → `agency_id`). */
  agencyId?: string;
}

/**
 * Where a member works. For an agency it limits **depot stock only** —
 * deliveries are never limited by location (Q-3). `all: true` = every depot,
 * now and later. `includeUnlocated` does not exist for an agency (refused).
 */
export interface TeamScope {
  all: boolean;
  locations?: TeamScopeLocation[];
  includeUnlocated?: boolean;
}

export type TeamSuspensionReason = 'owner' | 'plan_quota' | 'admin' | (string & {});

export interface TeamMember {
  id: string;
  status: TeamMemberStatus;
  /** Invitations only: `false` once it expired (still `status: "invited"`). */
  invitationLive: boolean | null;
  displayName: string | null;
  avatar: FileRef | null;
  roles: TeamMemberRole[];
  roleLabels: string[];
  scope: TeamScope;
  scopeSummary: { all: boolean; locations: number; includeUnlocated?: boolean };
  extraTopics: string[];
  /** Whether the person connected WhatsApp / Telegram — the "not connected" hint. */
  channels: { whatsapp: boolean; telegram: boolean } | null;
  invite: {
    channel: TeamInviteChannel;
    address: string;
    expiresAt: string;
    sentAt: string | null;
    resendCount: number;
  } | null;
  joinedAt: string | null;
  suspension: { at: string; reason: TeamSuspensionReason; bySource?: string | null; byName?: string | null } | null;
  ended: { at: string; reason: string; note?: string | null } | null;
  createdAt: string;
}

export interface TeamSeats {
  /** Active + suspended members + invitations that have not expired. */
  used: number;
  members: number;
  pendingInvites: number;
  /** The plan's staff limit; `0` = the plan allows no staff. */
  limit: number;
}

// ─── Catalog ──────────────────────────────────────────────────────────────────

/** `GET /locations` — for an agency, the Magazin depots only. */
export interface TeamLocation {
  kind: 'agency_depot' | 'vendor_address' | 'unlocated';
  id: string;
  agency_id?: string;
  label: string | null;
  city: string | null;
  region: string | null;
}

export interface TeamPermission {
  key: string;
  label: string;
  description: string;
  /** Never in a preset — granted by name through a custom role. */
  financial: boolean;
  locationScoped?: boolean;
  locationRule?: string | null;
  kind?: string;
  coveredTopics: string[];
}

export interface TeamTopic {
  key: string;
  permission: string;
  financial: boolean;
  locationMatch?: boolean | string | null;
}

export interface TeamCatalog {
  permissions: TeamPermission[];
  topics: TeamTopic[];
}

export interface TeamPreset {
  kind: 'preset';
  key: string;
  labels: Partial<Record<'en' | 'fr' | 'pt' | 'es' | 'ar', string>>;
  description: string;
  permissions: string[];
}

export interface TeamCustomRole {
  kind: 'custom';
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  membersCount: number;
}

export interface TeamRoles {
  presets: TeamPreset[];
  custom: TeamCustomRole[];
}

export interface TeamRoleInput {
  name: string;
  description?: string | null;
  permissions: string[];
}

// ─── Invitations (owner side) ─────────────────────────────────────────────────

export type TeamInviteChannel = 'email' | 'whatsapp';

export interface TeamInviteInput {
  channel: TeamInviteChannel;
  address: string;
  roles: TeamRoleAssignment[];
  scope: TeamScope;
  extraTopics?: string[];
}

export interface TeamMemberPatch {
  roles?: TeamRoleAssignment[];
  scope?: TeamScope;
  extraTopics?: string[];
}

export interface TeamInviteResult {
  member: TeamMember;
  /** The invitation exists either way; on `failed`, offer Resend. */
  delivery: 'sent' | 'failed';
}

// ─── Activity ─────────────────────────────────────────────────────────────────

export interface TeamActivityRow {
  id: string;
  kind: 'activity' | 'team_event';
  at: string;
  actor: {
    kind: 'owner' | 'member' | 'admin' | 'system';
    userId: string | null;
    memberId: string | null;
    name: string | null;
  };
  permission: { key: string; label: string } | null;
  activity: {
    method: string;
    route: string;
    targetIds: Record<string, string>;
    location: unknown;
    statusCode: number;
    outcome: 'success' | 'refused' | 'failed';
    requestId?: string | null;
  } | null;
  event: {
    type: string;
    memberId: string | null;
    memberName: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  } | null;
}

export interface TeamActivityQuery {
  memberId?: string;
  permission?: string;
  /** ISO date (`2026-11-01`); at most 90 days apart. */
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface TeamActivityPage {
  success: boolean;
  data: TeamActivityRow[];
  meta: TeamPageMeta & { from: string; to: string };
}

// ─── The invitee's side ───────────────────────────────────────────────────────

export interface TeamInvitationPreview {
  businessType: 'vendor' | 'agency';
  businessName: string;
  logo: FileRef | { id: string; url: string | null } | null;
  roleLabels: string[];
  inviterName: string | null;
  channel: TeamInviteChannel;
  maskedAddress: string;
  expiresAt: string;
  /** true → sign in with that address, then accept; false → create a password. */
  accountExists: boolean;
}

export interface TeamInvitationAccepted {
  workspaceId: WorkspaceId;
  memberId: string;
  businessType: 'vendor' | 'agency';
  businessId: string;
}

export interface TeamInvitationRegistered {
  ticket: string;
  ticketExpiresIn: number;
  workspaceId: WorkspaceId;
}

export interface TeamInvitationRegisterInput {
  password: string;
  displayName: string;
  terms_accepted: true;
}

// ─── A staff member's own seats ───────────────────────────────────────────────

export interface TeamMembership {
  id: string;
  workspaceId: WorkspaceId;
  businessType: 'vendor' | 'agency';
  businessId: string;
  businessName: string;
  logo: FileRef | null;
  status: 'active' | 'suspended';
  roleLabels: string[];
  joinedAt: string | null;
  personal: TeamPersonalSettings;
}

export interface TeamPersonalSettings {
  notificationOptIn: boolean;
  /** `null` = the business's. */
  language: 'en' | 'fr' | 'pt' | 'es' | 'ar' | null;
  /** IANA zone; `null` = the business's. */
  timezone: string | null;
}
