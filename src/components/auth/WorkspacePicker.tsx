// The list of workspaces to choose from (team accounts, api-doc/auth/workspaces.md).
//
// Two callers with the same list and different consequences:
//   - sign-in's `choose_workspace` step (Login), where a pick spends the ticket;
//   - the `/workspaces` page, where a pick switches a live session.
//
// The list is the server's, in the server's order, and only ids it sent are ever
// posted back. A workspace with `available: false` is shown with its reason and
// cannot be picked: the server would refuse it, and at sign-in the refusal would
// also cost the person their ticket. `business_unavailable` (O-26) reads "This
// business is unavailable right now".

import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Bike, Building2, Check, Loader2, ShoppingBag, Store } from 'lucide-react';
import { cn } from '@/lib/utils';
import { resolveFileUrl } from '@/services/files.service';
import { handoffAppKey } from '@/lib/handoff';
import { WORKSPACE_UNAVAILABLE_REASONS, type Workspace, type WorkspaceUnavailableReason } from '@/types/workspace.types';

const APP_ICON: Record<string, React.ElementType> = {
  agency: Building2,
  vendor: Store,
  customer: ShoppingBag,
  agent: Bike,
};

interface WorkspacePickerProps {
  workspaces: Workspace[];
  /** The id being entered while its request is in flight; every row is disabled meanwhile. */
  pending: string | null;
  onPick: (workspace: Workspace) => void;
}

export function WorkspacePicker({ workspaces, pending, onPick }: WorkspacePickerProps) {
  const { t } = useTranslation('auth');

  const reasonLabel = (reason: Workspace['reason']) =>
    WORKSPACE_UNAVAILABLE_REASONS.includes(reason as WorkspaceUnavailableReason)
      ? t(`workspace.reason.${reason as WorkspaceUnavailableReason}`)
      : t('workspace.reason.unknown');

  return (
    <ul className="flex flex-col gap-2.5" role="list">
      {workspaces.map((ws) => {
        const Icon = APP_ICON[ws.app] ?? Building2;
        const isTeam = ws.kind === 'team';
        const appName = t(handoffAppKey(ws.app));
        const title = ws.businessName || appName;
        const detail = isTeam
          ? ws.roleLabels && ws.roleLabels.length > 0
            ? ws.roleLabels.join(', ')
            : t('workspace.teamMember')
          : t('workspace.ownAccount');
        const elsewhere = ws.app !== 'agency';
        const logo = ws.logo ? resolveFileUrl(ws.logo) : null;
        const busy = pending === ws.id;
        const disabled = !ws.available || pending !== null;

        return (
          <li key={ws.id}>
            <button
              type="button"
              onClick={() => onPick(ws)}
              disabled={disabled}
              aria-busy={busy || undefined}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl border p-3.5 text-start transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ws.available
                  ? 'bg-card hover:border-primary/40 hover:bg-muted/50 disabled:hover:bg-card'
                  : 'cursor-not-allowed bg-muted/40 opacity-70',
                ws.current && 'border-primary/50',
              )}
            >
              <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10">
                {logo ? (
                  <img src={logo} alt="" className="size-full object-cover" />
                ) : (
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                )}
              </span>

              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold">{title}</span>
                  {ws.current && (
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                      {t('workspace.current')}
                    </span>
                  )}
                </span>
                <span className="truncate text-xs text-muted-foreground">{detail}</span>
                {!ws.available ? (
                  <span className="text-xs font-medium text-destructive">{reasonLabel(ws.reason)}</span>
                ) : elsewhere ? (
                  <span className="text-[11px] text-muted-foreground">{t('workspace.opensOtherApp')}</span>
                ) : null}
              </span>

              {busy ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
              ) : ws.current ? (
                <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
              ) : elsewhere && ws.available ? (
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
