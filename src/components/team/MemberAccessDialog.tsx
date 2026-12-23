import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Info, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { getApiErrorMessage, getErrorCode } from '@/lib/errors';
import { useLanguage } from '@/i18n/useLanguage';
import { teamService } from '@/services/team.service';
import type {
  TeamCustomRole,
  TeamInviteChannel,
  TeamMember,
  TeamScope,
} from '@/types/team.types';
import type { TeamSetup } from './useTeamSetup';
import { RoleEditorDialog } from './RoleEditorDialog';
import {
  MONEY_READ,
  coveredTopics,
  permissionsOf,
  presetDescription,
  presetLabel,
  roleFromKey,
  roleKey,
  topicLabel,
} from './team-labels';

/** 1–5 roles per member (backend `MIN/MAX_ROLES_PER_MEMBER`). */
const MAX_ROLES = 5;
const ACCOUNTANT = 'accountant';

interface MemberAccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  setup: TeamSetup;
  /** Editing this member's access; absent = a new invitation. */
  member?: TeamMember | null;
  onDone: () => void;
}

export function MemberAccessDialog(props: MemberAccessDialogProps) {
  if (!props.open) return null;
  return <MemberAccessForm key={props.member?.id ?? 'invite'} {...props} />;
}

function MemberAccessForm({ open, onOpenChange, setup, member, onDone }: MemberAccessDialogProps) {
  const { t } = useTranslation(['team', 'common']);
  const { language } = useLanguage();
  const { roles, catalog, locations } = setup;
  const editing = !!member;

  const [channel, setChannel] = useState<TeamInviteChannel>('email');
  const [address, setAddress] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<string[]>(() => (member?.roles ?? []).map(roleKey));
  const [allDepots, setAllDepots] = useState<boolean>(member ? member.scope.all : true);
  const [depots, setDepots] = useState<Set<string>>(
    () => new Set((member?.scope.locations ?? []).map((l) => l.id)),
  );
  const [extraTopics, setExtraTopics] = useState<Set<string>>(() => new Set(member?.extraTopics ?? []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moneyRoleOpen, setMoneyRoleOpen] = useState(false);

  const granted = useMemo(() => permissionsOf(selectedRoles, roles), [selectedRoles, roles]);
  const covered = useMemo(() => coveredTopics(granted, catalog), [granted, catalog]);
  const optionalTopics = (catalog?.topics ?? []).filter((topic) => !covered.has(topic.key));

  // O-1: Accountant holds no money. Suggest adding `money.read` by name —
  // which, through this API, means a role of the agency's own that holds it.
  const showAccountantHint = selectedRoles.includes(`preset:${ACCOUNTANT}`) && !granted.has(MONEY_READ);
  const existingMoneyRole = roles?.custom.find(
    (r) => r.permissions.includes(MONEY_READ) && !selectedRoles.includes(`custom:${r.id}`),
  );

  const toggleRole = (key: string, on: boolean) => {
    setSelectedRoles((prev) => {
      if (on) return prev.includes(key) || prev.length >= MAX_ROLES ? prev : [...prev, key];
      return prev.filter((k) => k !== key);
    });
  };

  const toggleSet = (setter: typeof setDepots, key: string, on: boolean) => {
    setter((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const scope: TeamScope = allDepots
    ? { all: true }
    : {
        all: false,
        locations: locations
          .filter((l) => depots.has(l.id))
          .map((l) => ({ kind: 'agency_depot' as const, id: l.id, agencyId: l.agency_id })),
      };

  const scopeValid = allDepots || depots.size > 0;
  const addressValid = editing || address.trim().length >= 3;
  const canSubmit = selectedRoles.length > 0 && scopeValid && addressValid && !saving;

  // Topics a role covers are dropped from the extras: they arrive anyway.
  const extras = [...extraTopics].filter((key) => !covered.has(key));

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    const roleList = selectedRoles.map(roleFromKey);
    try {
      if (member) {
        await teamService.updateMember(member.id, { roles: roleList, scope, extraTopics: extras });
        toast.success(t('access.updated'));
      } else {
        const result = await teamService.invite({
          channel,
          address: address.trim(),
          roles: roleList,
          scope,
          extraTopics: extras,
        });
        if (result.delivery === 'failed') toast.warning(t('access.deliveryFailed'));
        else toast.success(t('access.invited'));
      }
      onDone();
      onOpenChange(false);
    } catch (err) {
      // WhatsApp invitations wait on Meta's template approval: nothing was
      // created, so move the owner to email rather than leave them stuck.
      if (getErrorCode(err) === 'TEAM_WHATSAPP_INVITE_UNAVAILABLE') {
        setChannel('email');
        setAddress('');
      }
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onMoneyRoleSaved = (role: TeamCustomRole) => {
    void setup.refreshRoles();
    toggleRole(`custom:${role.id}`, true);
  };

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      disableClose={saving}
      title={editing ? t('access.editTitle') : t('access.inviteTitle')}
      description={editing ? t('access.editDescription') : t('access.inviteDescription')}
      desktopClassName="sm:max-w-2xl"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {t('common:actions.cancel')}
          </Button>
          <Button onClick={submit} disabled={!canSubmit}>
            {saving && <Spinner className="me-2 size-4" />}
            {editing ? t('access.save') : t('access.send')}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {!editing && (
          <section className="space-y-3">
            <Label>{t('access.channel')}</Label>
            <ChoiceChips
              label={t('access.channel')}
              value={channel}
              onChange={(next) => {
                setChannel(next);
                setAddress('');
              }}
              options={[
                { value: 'email', label: t('access.channels.email') },
                { value: 'whatsapp', label: t('access.channels.whatsapp') },
              ]}
            />
            <div className="space-y-1.5">
              <Label htmlFor="team-invite-address">
                {channel === 'email' ? t('access.emailLabel') : t('access.phoneLabel')}
              </Label>
              <Input
                id="team-invite-address"
                type={channel === 'email' ? 'email' : 'tel'}
                inputMode={channel === 'email' ? 'email' : 'tel'}
                autoComplete="off"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={channel === 'email' ? 'ada@example.com' : '+237 6…'}
              />
              <p className="text-xs text-muted-foreground">{t('access.addressHint')}</p>
            </div>
          </section>
        )}

        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label>{t('access.roles')}</Label>
            <span className="text-xs text-muted-foreground">
              {t('access.rolesCount', { count: selectedRoles.length, max: MAX_ROLES })}
            </span>
          </div>
          <ul className="divide-y rounded-xl border">
            {(roles?.presets ?? []).map((preset) => {
              const key = `preset:${preset.key}`;
              const checked = selectedRoles.includes(key);
              return (
                <RoleOption
                  key={key}
                  id={`team-role-${preset.key}`}
                  checked={checked}
                  disabled={!checked && selectedRoles.length >= MAX_ROLES}
                  onChange={(on) => toggleRole(key, on)}
                  title={presetLabel(preset, language)}
                  description={presetDescription(t, preset)}
                />
              );
            })}
            {(roles?.custom ?? []).map((role) => {
              const key = `custom:${role.id}`;
              const checked = selectedRoles.includes(key);
              return (
                <RoleOption
                  key={key}
                  id={`team-role-${role.id}`}
                  checked={checked}
                  disabled={!checked && selectedRoles.length >= MAX_ROLES}
                  onChange={(on) => toggleRole(key, on)}
                  title={role.name}
                  description={role.description ?? undefined}
                  badge={t('roles.custom')}
                />
              );
            })}
          </ul>

          {showAccountantHint && (
            <div className="flex gap-3 rounded-xl border border-gold-400/50 bg-gold-50/70 p-3 text-sm dark:border-gold-500/25 dark:bg-gold-500/10">
              <Wallet className="mt-0.5 size-4 shrink-0 text-gold-700 dark:text-gold-400" />
              <div className="space-y-2">
                <p>{t('access.accountantHint')}</p>
                {existingMoneyRole ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleRole(`custom:${existingMoneyRole.id}`, true)}
                    disabled={selectedRoles.length >= MAX_ROLES}
                  >
                    {t('access.accountantAddRole', { name: existingMoneyRole.name })}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setMoneyRoleOpen(true)}
                    disabled={selectedRoles.length >= MAX_ROLES}
                  >
                    {t('access.accountantCreateRole')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <Label>{t('access.depots')}</Label>
          <p className="text-xs text-muted-foreground">{t('access.depotsHint')}</p>
          <ChoiceChips
            label={t('access.depots')}
            value={allDepots ? 'all' : 'some'}
            onChange={(next) => setAllDepots(next === 'all')}
            options={[
              { value: 'all', label: t('access.allDepots') },
              { value: 'some', label: t('access.someDepots') },
            ]}
          />
          {!allDepots &&
            (locations.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('access.noDepots')}</p>
            ) : (
              <ul className="divide-y rounded-xl border">
                {locations.map((location) => {
                  const id = `team-depot-${location.id}`;
                  return (
                    <li key={location.id} className="flex items-start gap-3 p-3">
                      <Checkbox
                        id={id}
                        checked={depots.has(location.id)}
                        onCheckedChange={(v) => toggleSet(setDepots, location.id, v === true)}
                        className="mt-0.5"
                      />
                      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-sm">
                        <span className="block font-medium">{location.label || t('access.unnamedDepot')}</span>
                        {(location.city || location.region) && (
                          <span className="block text-xs text-muted-foreground">
                            {[location.city, location.region].filter(Boolean).join(', ')}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            ))}
        </section>

        {optionalTopics.length > 0 && selectedRoles.length > 0 && (
          <section className="space-y-2">
            <Label>{t('access.extraTopics')}</Label>
            <p className="text-xs text-muted-foreground">{t('access.extraTopicsHint')}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {optionalTopics.map((topic) => {
                const id = `team-topic-${topic.key}`;
                return (
                  <li key={topic.key} className="flex items-center gap-2">
                    <Checkbox
                      id={id}
                      checked={extraTopics.has(topic.key)}
                      onCheckedChange={(v) => toggleSet(setExtraTopics, topic.key, v === true)}
                    />
                    <label htmlFor={id} className="cursor-pointer text-sm">
                      {topicLabel(t, topic)}
                      {topic.financial && (
                        <Badge variant="outline" className="ms-2">
                          {t('roles.financial')}
                        </Badge>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {!editing && (
          <p className="flex gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            {t('access.linkNote')}
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <RoleEditorDialog
        open={moneyRoleOpen}
        onOpenChange={setMoneyRoleOpen}
        catalog={catalog}
        initial={{
          name: t('access.moneyRoleName'),
          description: t('access.moneyRoleDescription'),
          permissions: [MONEY_READ],
        }}
        onSaved={onMoneyRoleSaved}
      />
    </ResponsiveModal>
  );
}

function RoleOption({
  id,
  checked,
  disabled,
  onChange,
  title,
  description,
  badge,
}: {
  id: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  title: string;
  description?: string;
  badge?: string;
}) {
  return (
    <li className="flex items-start gap-3 p-3">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(v) => onChange(v === true)}
        className="mt-0.5"
      />
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {title}
          {badge && <Badge variant="secondary">{badge}</Badge>}
        </span>
        {description && <span className="block text-xs text-muted-foreground">{description}</span>}
      </label>
    </li>
  );
}
