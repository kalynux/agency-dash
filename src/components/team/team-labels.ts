// Labels for the team screen. The server sends English labels for permissions
// and an English (or `?lang=`) label for roles; this app has its own copy for
// the agency catalog and falls back to the server's words for anything new.

import type { AnyTFunction } from '@/i18n/tx';
import { tx } from '@/i18n/tx';
import type {
  TeamCatalog,
  TeamCustomRole,
  TeamMember,
  TeamPermission,
  TeamPreset,
  TeamRoleAssignment,
  TeamRoles,
  TeamTopic,
} from '@/types/team.types';

type Lang = 'en' | 'fr' | 'pt' | 'es' | 'ar';

export function presetLabel(preset: TeamPreset, language: string): string {
  return preset.labels[language as Lang] ?? preset.labels.en ?? preset.key;
}

/** `team:` namespace keys — `t` must come from `useTranslation('team')`. */
export function permissionLabel(t: AnyTFunction, permission: Pick<TeamPermission, 'key' | 'label'>): string {
  return tx(t, `permissions.${permission.key}.label`, { defaultValue: permission.label || permission.key });
}

export function permissionDescription(t: AnyTFunction, permission: Pick<TeamPermission, 'key' | 'description'>): string {
  return tx(t, `permissions.${permission.key}.description`, { defaultValue: permission.description ?? '' });
}

export function topicLabel(t: AnyTFunction, topic: Pick<TeamTopic, 'key'>): string {
  return tx(t, `topics.${topic.key}`, { defaultValue: topic.key });
}

export function presetDescription(t: AnyTFunction, preset: TeamPreset): string {
  return tx(t, `presets.${preset.key}.description`, { defaultValue: preset.description });
}

/** Stable identity of a role assignment, for checkbox state. */
export function roleKey(role: TeamRoleAssignment): string {
  return role.kind === 'preset' ? `preset:${role.key}` : `custom:${role.roleId}`;
}

export function roleFromKey(key: string): TeamRoleAssignment {
  const [kind, id] = key.split(':');
  return kind === 'preset' ? { kind: 'preset', key: id } : { kind: 'custom', roleId: id };
}

/** Every permission the chosen roles grant together. */
export function permissionsOf(roleKeys: readonly string[], roles: TeamRoles | null): Set<string> {
  const out = new Set<string>();
  if (!roles) return out;
  for (const key of roleKeys) {
    const role = roleFromKey(key);
    const found: TeamPreset | TeamCustomRole | undefined =
      role.kind === 'preset'
        ? roles.presets.find((p) => p.key === role.key)
        : roles.custom.find((c) => c.id === role.roleId);
    for (const p of found?.permissions ?? []) out.add(p);
  }
  return out;
}

/** The notification topics a set of permissions already covers. */
export function coveredTopics(permissions: Set<string>, catalog: TeamCatalog | null): Set<string> {
  const out = new Set<string>();
  for (const topic of catalog?.topics ?? []) {
    if (permissions.has(topic.permission)) out.add(topic.key);
  }
  return out;
}

/** What the member list shows as the person: their name, else the invited address. */
export function memberName(member: TeamMember): string {
  return member.displayName?.trim() || member.invite?.address || '—';
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * The status to show: an invitation past its date is its own state for the
 * owner ("expired — resend or revoke"), even though the server still says
 * `invited`.
 */
export type MemberDisplayStatus = TeamMember['status'] | 'expired';

export function displayStatus(member: TeamMember): MemberDisplayStatus {
  if (member.status === 'invited' && member.invitationLive === false) return 'expired';
  return member.status;
}

/** `money.read` — the key the Accountant hint suggests (O-1). */
export const MONEY_READ = 'money.read';
