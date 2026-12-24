import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { MembershipStatus } from '@/types/agent.types';

/** Colour per status; the label lives in `agents:membershipStatus.*`, keyed by the enum. */
const STATUS_STYLE: Record<MembershipStatus, { dot: string; className: string }> = {
  pending: {
    dot: 'bg-warning-500',
    className: 'text-warning-700 bg-warning-50 border-warning-200 dark:text-warning-400 dark:bg-warning-950 dark:border-warning-800',
  },
  active: {
    dot: 'bg-success-500',
    className: 'text-success-700 bg-success-50 border-success-200 dark:text-success-400 dark:bg-success-950 dark:border-success-800',
  },
  // A mutual break, not a sanction — deliberately calmer than `suspended`.
  paused: {
    dot: 'bg-muted-foreground/50',
    className: 'text-muted-foreground bg-muted border-border',
  },
  suspended: {
    dot: 'bg-destructive',
    className: 'text-destructive bg-destructive/10 border-destructive/20',
  },
  rejected: {
    dot: 'bg-destructive',
    className: 'text-destructive bg-destructive/10 border-destructive/20',
  },
  withdrawn: {
    dot: 'bg-muted-foreground',
    className: 'text-muted-foreground bg-muted border-border',
  },
  deactivated: {
    dot: 'bg-muted-foreground',
    className: 'text-muted-foreground bg-muted border-border',
  },
};

export function MembershipStatusBadge({
  status,
  className,
}: {
  status: MembershipStatus;
  className?: string;
}) {
  const { t } = useTranslation('agents');
  const style = STATUS_STYLE[status];
  if (!style) return null;
  return (
    <Badge variant="outline" className={cn(style.className, className)}>
      <span className={cn('w-2 h-2 rounded-full me-1.5', style.dot)} />
      {t(`membershipStatus.${status}` as 'membershipStatus.pending')}
    </Badge>
  );
}
