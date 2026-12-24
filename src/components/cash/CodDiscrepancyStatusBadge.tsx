import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { CodDiscrepancyStatus } from '@/types/cod-cash.types';

/** Colour per status; the label lives in `cash:discrepancyStatus.*`, keyed by the enum. */
const STATUS_STYLE: Record<CodDiscrepancyStatus, { dot: string; className: string }> = {
  open: { dot: 'bg-destructive-500', className: 'border-destructive-500 text-destructive-600 bg-destructive-50 dark:text-destructive-400 dark:bg-destructive-500/15' },
  resolved: { dot: 'bg-success-500', className: 'border-success-500 text-success-700 bg-success-50 dark:text-success-400 dark:bg-success-500/15' },
  written_off: { dot: 'bg-muted-foreground/50', className: 'border-input text-muted-foreground bg-muted' },
};

export function CodDiscrepancyStatusBadge({ status }: { status: CodDiscrepancyStatus }) {
  const { t } = useTranslation('cash');
  const style = STATUS_STYLE[status];
  return (
    <Badge variant="outline" className={cn(style.className)}>
      <span className={cn('w-2 h-2 rounded-full me-1.5', style.dot)} />
      {t(`discrepancyStatus.${status}` as 'discrepancyStatus.open')}
    </Badge>
  );
}
