import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Ban,
  Mail,
  MessageCircle,
  Pencil,
  RotateCcw,
  Send,
  UserMinus,
  UsersRound,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Spinner } from '@/components/ui/spinner';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { ResponsiveActions, type ResponsiveActionItem } from '@/components/common/ResponsiveActions';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/state-views';
import { listSurfaceClass } from '@/components/layout/PageContainer';
import { useResource } from '@/hooks/useResource';
import { useLanguage } from '@/i18n/useLanguage';
import { formatDate } from '@/lib/format';
import { getApiErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { teamService } from '@/services/team.service';
import type { TeamMember, TeamMemberStatus } from '@/types/team.types';
import type { TeamSetup } from './useTeamSetup';
import { MemberAccessDialog } from './MemberAccessDialog';
import { displayStatus, initials, memberName, type MemberDisplayStatus } from './team-labels';

type StatusFilter = 'all' | TeamMemberStatus;
const PAGE_SIZE = 20;

type PendingAction = { kind: 'suspend' | 'remove' | 'revoke'; member: TeamMember };

export function MembersTab({
  setup,
  inviteOpen,
  onInviteOpenChange,
}: {
  setup: TeamSetup;
  inviteOpen: boolean;
  onInviteOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation(['team', 'common']);
  const { language } = useLanguage();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const members = useResource(
    () =>
      teamService.listMembers({
        status: status === 'all' ? undefined : status,
        page,
        limit: PAGE_SIZE,
        lang: language,
      }),
    [status, page, language],
  );

  const refresh = () => {
    void members.refetch();
    void setup.refreshSeats();
  };

  const run = async (member: TeamMember, action: () => Promise<unknown>, done: string) => {
    setBusyId(member.id);
    try {
      await action();
      toast.success(done);
      refresh();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
      // A status that moved underneath us (another tab, the plan): show the truth.
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const resend = async (member: TeamMember) => {
    setBusyId(member.id);
    try {
      const result = await teamService.resendInvite(member.id);
      // The new link exists either way; only the message could not be sent.
      if (result.delivery === 'failed') toast.warning(t('access.deliveryFailed'));
      else toast.success(t('members.resent'));
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusyId(null);
      refresh();
    }
  };

  const reinstate = (member: TeamMember) => run(member, () => teamService.reinstate(member.id), t('members.reinstated'));

  const actionsFor = (member: TeamMember): ResponsiveActionItem[] => {
    const shown = displayStatus(member);
    const items: ResponsiveActionItem[] = [];
    if (shown === 'invited' || shown === 'expired') {
      items.push({
        key: 'resend',
        label: t('members.actions.resend'),
        hint: shown === 'expired' ? t('members.actions.resendExpiredHint') : undefined,
        icon: <Send className="size-4" />,
        disabled: (member.invite?.resendCount ?? 0) >= 5,
        onSelect: () => void resend(member),
      });
      items.push({
        key: 'revoke',
        label: t('members.actions.revoke'),
        icon: <XCircle className="size-4" />,
        destructive: true,
        onSelect: () => setPending({ kind: 'revoke', member }),
      });
      return items;
    }
    if (shown === 'active' || shown === 'suspended') {
      items.push({
        key: 'edit',
        label: t('members.actions.edit'),
        icon: <Pencil className="size-4" />,
        onSelect: () => setEditing(member),
      });
    }
    if (shown === 'active') {
      items.push({
        key: 'suspend',
        label: t('members.actions.suspend'),
        icon: <Ban className="size-4" />,
        onSelect: () => setPending({ kind: 'suspend', member }),
      });
    }
    if (shown === 'suspended') {
      // Only the owner's own suspension can be lifted here; the plan's lifts by
      // itself, Wi-Mall's is Wi-Mall's (409 TEAM_MEMBER_STATUS_CONFLICT otherwise).
      const ownSuspension = member.suspension?.reason === 'owner';
      items.push({
        key: 'reinstate',
        label: t('members.actions.reinstate'),
        hint: ownSuspension ? undefined : t(`members.suspendedBy.${member.suspension?.reason === 'plan_quota' ? 'plan_quota' : 'admin'}`),
        icon: <RotateCcw className="size-4" />,
        disabled: !ownSuspension,
        onSelect: () => void reinstate(member),
      });
    }
    if (shown === 'active' || shown === 'suspended') {
      items.push({
        key: 'remove',
        label: t('members.actions.remove'),
        icon: <UserMinus className="size-4" />,
        destructive: true,
        onSelect: () => setPending({ kind: 'remove', member }),
      });
    }
    return items;
  };

  const rows = members.data?.data ?? [];
  const meta = members.data?.meta;

  return (
    <div className="space-y-4">
      <SeatsCard setup={setup} />

      <ChoiceChips
        label={t('members.filterLabel')}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
        options={(['all', 'active', 'invited', 'suspended', 'removed'] as const).map((value) => ({
          value,
          label: t(`members.filter.${value}`),
        }))}
      />

      {members.isLoading && !members.data ? (
        <ListSkeleton rows={4} />
      ) : members.error ? (
        <ErrorState error={members.error} onRetry={() => void members.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={status === 'all' ? t('members.emptyTitle') : t('members.emptyFiltered')}
          description={status === 'all' ? t('members.emptyBody') : undefined}
        />
      ) : (
        <Card className={cn(listSurfaceClass, 'gap-0 divide-y py-0')}>
          {rows.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              actions={actionsFor(member)}
              busy={busyId === member.id}
            />
          ))}
        </Card>
      )}

      {meta && meta.pages > 1 && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t('common:actions.previous')}
          </Button>
          <span className="text-muted-foreground">{t('members.page', { page: meta.page, pages: meta.pages })}</span>
          <Button variant="outline" size="sm" disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)}>
            {t('common:actions.next')}
          </Button>
        </div>
      )}

      <MemberAccessDialog open={inviteOpen} onOpenChange={onInviteOpenChange} setup={setup} onDone={refresh} />
      <MemberAccessDialog
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        setup={setup}
        member={editing}
        onDone={refresh}
      />
      <ConfirmMemberAction pending={pending} onClose={() => setPending(null)} onDone={refresh} />
    </div>
  );
}

/** Seat usage. Inviting is the page header's action; this card only offers the upgrade. */
function SeatsCard({ setup }: { setup: TeamSetup }) {
  const { t } = useTranslation('team');
  const navigate = useNavigate();
  const seats = setup.seats;
  if (!seats) return null;
  const noPlanSeats = seats.limit === 0;
  const full = !noPlanSeats && seats.used >= seats.limit;
  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-0.5">
        <p className="text-sm font-semibold">
          {noPlanSeats ? t('seats.none') : t('seats.used', { used: seats.used, limit: seats.limit })}
        </p>
        {(noPlanSeats || full || seats.pendingInvites > 0) && (
          <p className="text-xs text-muted-foreground">
            {noPlanSeats
              ? t('seats.noneHint')
              : full
                ? t('seats.fullHint')
                : t('seats.hint', { count: seats.pendingInvites })}
          </p>
        )}
      </div>
      {(noPlanSeats || full) && (
        <Button variant="outline" size="sm" onClick={() => navigate('/dashboard/account/billing')}>
          {t('seats.upgrade')}
        </Button>
      )}
    </Card>
  );
}

const STATUS_STYLE: Record<MemberDisplayStatus, string> = {
  active: 'bg-success/[0.12] text-success',
  invited: 'bg-info-500/10 text-info-700 dark:text-info-500',
  expired: 'bg-muted text-muted-foreground',
  suspended: 'bg-gold-500/15 text-gold-700 dark:text-gold-400',
  removed: 'bg-muted text-muted-foreground',
};

function MemberRow({
  member,
  actions,
  busy,
}: {
  member: TeamMember;
  actions: ResponsiveActionItem[];
  busy: boolean;
}) {
  const { t } = useTranslation('team');
  const name = memberName(member);
  const shown = displayStatus(member);
  const scope = member.scopeSummary ?? { all: member.scope.all, locations: member.scope.locations?.length ?? 0 };

  let detail: string | null = null;
  if (shown === 'invited' && member.invite) {
    detail = t('members.invitedUntil', { date: formatDate(member.invite.expiresAt) });
  } else if (shown === 'expired') {
    detail = t('members.expired');
  } else if (shown === 'suspended' && member.suspension) {
    const known = (['owner', 'plan_quota', 'admin'] as const).find((r) => r === member.suspension?.reason) ?? 'other';
    detail = t(`members.suspendedReason.${known}`);
  } else if (shown === 'removed' && member.ended) {
    detail = t('members.endedOn', { date: formatDate(member.ended.at) });
  } else if (member.joinedAt) {
    detail = t('members.joined', { date: formatDate(member.joinedAt) });
  }

  // "WhatsApp not connected": the secondary-channel copies go to the person's
  // own WhatsApp / Telegram, so without either they get push and the inbox only.
  const noChannel =
    shown === 'active' && member.channels && !member.channels.whatsapp && !member.channels.telegram;

  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
        {member.status === 'invited' ? (
          member.invite?.channel === 'whatsapp' ? <MessageCircle className="size-4" /> : <Mail className="size-4" />
        ) : (
          initials(name)
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-semibold">{name}</p>
          <Badge className={cn('border-transparent', STATUS_STYLE[shown])}>{t(`members.status.${shown}`)}</Badge>
        </div>
        {member.roleLabels.length > 0 && (
          <p className="text-sm text-muted-foreground">{member.roleLabels.join(' · ')}</p>
        )}
        <p className="text-xs text-muted-foreground">
          {scope.all ? t('members.allDepots') : t('members.someDepots', { count: scope.locations })}
          {detail && <> · {detail}</>}
        </p>
        {noChannel && <p className="text-xs text-muted-foreground">{t('members.noChannel')}</p>}
      </div>
      {actions.length > 0 && (
        <ResponsiveActions title={name} items={actions} label={t('members.actionsLabel')} busy={busy} />
      )}
    </div>
  );
}

function ConfirmMemberAction({
  pending,
  onClose,
  onDone,
}: {
  pending: PendingAction | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation(['team', 'common']);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (saving) return;
    setReason('');
    setError(null);
    onClose();
  };

  if (!pending) return null;
  const { kind, member } = pending;
  const name = memberName(member);
  const withReason = kind !== 'revoke';

  const confirm = async () => {
    setSaving(true);
    setError(null);
    const why = reason.trim() || undefined;
    try {
      if (kind === 'suspend') await teamService.suspend(member.id, why);
      else if (kind === 'remove') await teamService.remove(member.id, why);
      else await teamService.revokeInvite(member.id);
      toast.success(t(`members.confirm.${kind}.done`, { name }));
      onDone();
      setReason('');
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open
      onOpenChange={(open) => !open && close()}
      disableClose={saving}
      title={t(`members.confirm.${kind}.title`, { name })}
      description={t(`members.confirm.${kind}.body`, { name })}
      mobileClassName="h-auto max-h-[92dvh]"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={saving}>
            {t('common:actions.cancel')}
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={saving}>
            {saving && <Spinner className="me-2 size-4" />}
            {t(`members.confirm.${kind}.action`)}
          </Button>
        </>
      }
    >
      {withReason ? (
        <div className="space-y-1.5">
          <Label htmlFor="team-member-reason">{t('members.confirm.reason')}</Label>
          <Textarea
            id="team-member-reason"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      ) : null}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </ResponsiveModal>
  );
}
