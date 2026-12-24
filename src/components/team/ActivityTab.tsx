import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { ResponsiveSelect } from '@/components/common/ResponsiveSelect';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/state-views';
import { listSurfaceClass } from '@/components/layout/PageContainer';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { teamService } from '@/services/team.service';
import type { TeamActivityRow } from '@/types/team.types';
import type { TeamSetup } from './useTeamSetup';
import { memberName, permissionLabel } from './team-labels';

const PAGE_SIZE = 30;
/** The server refuses a window over 90 days. */
const RANGES = ['7', '30', '90'] as const;
type Range = (typeof RANGES)[number];
const ANYONE = 'any';
const ANY_PERMISSION = 'any';
const OWNER_ONLY_FILTER = 'owner_only';

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Who did what (WP-10): every write made in the agency by anyone signed in to
 * it — staff and the owner — merged with the team's own history. The action is
 * recorded, never its content.
 */
export function ActivityTab({ setup }: { setup: TeamSetup }) {
  const { t } = useTranslation(['team', 'common']);
  const [range, setRange] = useState<Range>('30');
  const [memberId, setMemberId] = useState<string>(ANYONE);
  const [permission, setPermission] = useState<string>(ANY_PERMISSION);
  const [pages, setPages] = useState(1);

  // Everybody who ever had a seat, for the "who" filter.
  const people = useResource(() => teamService.listMembers({ page: 1, limit: 100 }), []);

  const span = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - Number(range) * 86_400_000);
    return { from: isoDay(from), to: isoDay(to) };
  }, [range]);

  const activity = useResource(async () => {
    const all: TeamActivityRow[] = [];
    let total = 0;
    for (let page = 1; page <= pages; page += 1) {
      const res = await teamService.activity({
        from: span.from,
        to: span.to,
        memberId: memberId === ANYONE ? undefined : memberId,
        permission: permission === ANY_PERMISSION ? undefined : permission,
        page,
        limit: PAGE_SIZE,
      });
      all.push(...res.data);
      total = res.meta.total;
      if (page >= res.meta.pages) break;
    }
    return { rows: all, total };
  }, [span, memberId, permission, pages]);

  const memberOptions = [
    { value: ANYONE, label: t('activity.anyone') },
    ...(people.data?.data ?? [])
      .filter((m) => m.status !== 'invited')
      .map((m) => ({ value: m.id, label: memberName(m) })),
  ];
  const permissionOptions = [
    { value: ANY_PERMISSION, label: t('activity.anyPermission') },
    { value: OWNER_ONLY_FILTER, label: t('activity.ownerOnly') },
    ...(setup.catalog?.permissions ?? []).map((p) => ({ value: p.key, label: permissionLabel(t, p) })),
  ];

  const resetPaging = () => setPages(1);
  const rows = activity.data?.rows ?? [];
  const hasMore = rows.length < (activity.data?.total ?? 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <ChoiceChips
          label={t('activity.range')}
          value={range}
          onChange={(next) => {
            setRange(next);
            resetPaging();
          }}
          options={RANGES.map((value) => ({ value, label: t('activity.lastDays', { count: Number(value) }) }))}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:w-[28rem]">
          <ResponsiveSelect
            value={memberId}
            onValueChange={(v) => {
              setMemberId(v);
              resetPaging();
            }}
            options={memberOptions}
            title={t('activity.who')}
            aria-label={t('activity.who')}
            placeholder={t('activity.who')}
          />
          <ResponsiveSelect
            value={permission}
            onValueChange={(v) => {
              setPermission(v);
              resetPaging();
            }}
            options={permissionOptions}
            title={t('activity.what')}
            aria-label={t('activity.what')}
            placeholder={t('activity.what')}
          />
        </div>
      </div>

      {activity.isLoading && !activity.data ? (
        <ListSkeleton rows={6} />
      ) : activity.error ? (
        <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={History} title={t('activity.empty')} description={t('activity.emptyBody')} />
      ) : (
        <Card className={cn(listSurfaceClass, 'gap-0 divide-y py-0')}>
          {rows.map((row) => (
            <ActivityItem key={row.id} row={row} />
          ))}
        </Card>
      )}

      {hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => setPages((p) => p + 1)} disabled={activity.isLoading}>
            {t('activity.more')}
          </Button>
        </div>
      )}
    </div>
  );
}

const OUTCOME_STYLE = {
  success: 'bg-success/[0.12] text-success',
  refused: 'bg-gold-500/15 text-gold-700 dark:text-gold-400',
  failed: 'bg-destructive/10 text-destructive',
} as const;

function ActivityItem({ row }: { row: TeamActivityRow }) {
  const { t } = useTranslation('team');
  const actor =
    row.actor.kind === 'system'
      ? t('activity.actor.system')
      : row.actor.kind === 'admin'
        ? t('activity.actor.admin', { name: row.actor.name ?? '' })
        : row.actor.name || t(`activity.actor.${row.actor.kind}`);

  let what: string;
  if (row.kind === 'team_event' && row.event) {
    what = t(`activity.events.${row.event.type}`, {
      name: row.event.memberName ?? '',
      defaultValue: row.event.type.replace(/_/g, ' '),
    });
  } else if (row.activity) {
    what = `${row.activity.method} ${row.activity.route.replace(/^\/api\/agency/, '')}`;
  } else {
    what = '—';
  }

  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm">
          <span className="font-semibold">{actor}</span>{' '}
          <span className={cn(row.kind === 'activity' && 'font-mono text-xs')}>{what}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {formatDateTime(row.at)}
          {row.permission && <> · {permissionLabel(t, row.permission)}</>}
        </p>
      </div>
      {row.activity && (
        <Badge className={cn('border-transparent', OUTCOME_STYLE[row.activity.outcome] ?? '')}>
          {t(`activity.outcome.${row.activity.outcome}`)}
        </Badge>
      )}
    </div>
  );
}
