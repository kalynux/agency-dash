import { api } from './api';
import type {
  TeamActivityPage,
  TeamActivityQuery,
  TeamCatalog,
  TeamCustomRole,
  TeamEnvelope,
  TeamInvitationAccepted,
  TeamInvitationPreview,
  TeamInvitationRegistered,
  TeamInvitationRegisterInput,
  TeamInviteInput,
  TeamInviteResult,
  TeamLocation,
  TeamMember,
  TeamMemberPatch,
  TeamMemberStatus,
  TeamMembership,
  TeamPaged,
  TeamPersonalSettings,
  TeamRoleInput,
  TeamRoles,
  TeamSeats,
} from '@/types/team.types';

/**
 * The agency owner's team screen — `/api/agency/team/*`, owner only (a staff
 * session gets `403 AUTH_TEAM_PERMISSION_FORBIDDEN`, `details.required:
 * "owner"`). Same API as the vendor's; see api-doc/agency/team.md.
 */
const BASE = '/agency/team';

function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') q.set(key, String(value));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export const teamService = {
  async listMembers(params: { status?: TeamMemberStatus; page?: number; limit?: number; lang?: string }) {
    return api.get<TeamPaged<TeamMember>>(`${BASE}/members${query(params)}`);
  },

  async seats(): Promise<TeamSeats> {
    return (await api.get<TeamEnvelope<TeamSeats>>(`${BASE}/seats`)).data;
  },

  async locations(): Promise<TeamLocation[]> {
    return (await api.get<TeamEnvelope<TeamLocation[]>>(`${BASE}/locations`)).data;
  },

  async catalog(): Promise<TeamCatalog> {
    return (await api.get<TeamEnvelope<TeamCatalog>>(`${BASE}/permissions`)).data;
  },

  async roles(): Promise<TeamRoles> {
    return (await api.get<TeamEnvelope<TeamRoles>>(`${BASE}/roles`)).data;
  },

  async createRole(input: TeamRoleInput): Promise<TeamCustomRole> {
    return (await api.post<TeamEnvelope<TeamCustomRole>>(`${BASE}/roles`, input)).data;
  },

  async updateRole(id: string, input: Partial<TeamRoleInput>): Promise<TeamCustomRole> {
    return (await api.patch<TeamEnvelope<TeamCustomRole>>(`${BASE}/roles/${id}`, input)).data;
  },

  async deleteRole(id: string): Promise<void> {
    await api.delete(`${BASE}/roles/${id}`);
  },

  async invite(input: TeamInviteInput): Promise<TeamInviteResult> {
    return (await api.post<TeamEnvelope<TeamInviteResult>>(`${BASE}/invitations`, input)).data;
  },

  async resendInvite(id: string): Promise<TeamInviteResult> {
    return (await api.post<TeamEnvelope<TeamInviteResult>>(`${BASE}/invitations/${id}/resend`)).data;
  },

  async revokeInvite(id: string): Promise<TeamMember> {
    return (await api.delete<TeamEnvelope<TeamMember>>(`${BASE}/invitations/${id}`)).data;
  },

  async updateMember(id: string, patch: TeamMemberPatch): Promise<TeamMember> {
    return (await api.patch<TeamEnvelope<TeamMember>>(`${BASE}/members/${id}`, patch)).data;
  },

  async suspend(id: string, reason?: string): Promise<TeamMember> {
    return (await api.post<TeamEnvelope<TeamMember>>(`${BASE}/members/${id}/suspend`, reason ? { reason } : {})).data;
  },

  async reinstate(id: string): Promise<TeamMember> {
    return (await api.post<TeamEnvelope<TeamMember>>(`${BASE}/members/${id}/reinstate`, {})).data;
  },

  async remove(id: string, reason?: string): Promise<TeamMember> {
    return (await api.delete<TeamEnvelope<TeamMember>>(`${BASE}/members/${id}`, reason ? { reason } : {})).data;
  },

  /** Unknown query parameters are a `400` — send only what is set. */
  async activity(params: TeamActivityQuery): Promise<TeamActivityPage> {
    return api.get<TeamActivityPage>(`${BASE}/activity${query({ ...params })}`);
  },
};

/**
 * The invitee's side — `/api/team-invitations/:token/*`. The token is the
 * credential: never log it. Unknown, expired, revoked, declined and used
 * tokens all answer `404 TEAM_INVITE_NOT_FOUND`.
 */
export const teamInvitationService = {
  async preview(token: string, lang?: string): Promise<TeamInvitationPreview> {
    const path = `/team-invitations/${encodeURIComponent(token)}${query({ lang })}`;
    return (await api.get<TeamEnvelope<TeamInvitationPreview>>(path)).data;
  },

  /** Needs a session of the account holding exactly the invited address. */
  async accept(token: string): Promise<TeamInvitationAccepted> {
    const path = `/team-invitations/${encodeURIComponent(token)}/accept`;
    // Tried, not assumed: the visitor may not be signed in to this app, and a
    // refusal must reach the page instead of signing anyone out.
    return (await api.post<TeamEnvelope<TeamInvitationAccepted>>(path, undefined, { keepSession: true })).data;
  },

  /** No session. `terms_accepted: true` is required (O-11). */
  async register(token: string, input: TeamInvitationRegisterInput): Promise<TeamInvitationRegistered> {
    const path = `/team-invitations/${encodeURIComponent(token)}/register`;
    return (await api.post<TeamEnvelope<TeamInvitationRegistered>>(path, input)).data;
  },

  async decline(token: string): Promise<void> {
    await api.post(`/team-invitations/${encodeURIComponent(token)}/decline`);
  },
};

/** A staff member's own seats — any session of the person. */
export const teamMeService = {
  async memberships(): Promise<TeamMembership[]> {
    return (await api.get<TeamEnvelope<TeamMembership[]>>('/me/team-memberships')).data;
  },

  /** Only from a team workspace (else `403 … team_workspace_required`). */
  async updateSettings(patch: Partial<TeamPersonalSettings>): Promise<TeamPersonalSettings> {
    return (await api.patch<TeamEnvelope<TeamPersonalSettings>>('/me/team-settings', patch)).data;
  },

  async leave(membershipId: string): Promise<void> {
    await api.post(`/me/team-memberships/${membershipId}/leave`);
  },
};
