import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { CodDepositStatus } from '@/types/cod-cash.types';

/** Colour per status; the label lives in `cash:depositStatus.*`, keyed by the enum. */
const STATUS_STYLE: Record<CodDepositStatus, { dot: string; className: string }> = {
  declared: { dot: 'bg-warning-500', className: 'border-warning-500 text-warning-700 bg-warning-50 dark:text-warning-400 dark:bg-warning-500/15' },
  confirmed: { dot: 'bg-success-500', className: 'border-success-500 text-success-700 bg-success-50 dark:text-success-400 dark:bg-success-500/15' },
  rejected: { dot: 'bg-destructive-500', className: 'border-destructive-500 text-destructive-600 bg-destructive-50 dark:text-destructive-400 dark:bg-destructive-500/15' },
};

export function CodDepositStatusBadge({ status }: { status: CodDepositStatus }) {
  const { t } = useTranslation('cash');
  const style = STATUS_STYLE[status];
  return (
    // No `capitalize`: casing belongs to the translation, and forcing it breaks
    // languages where a mid-sentence noun stays lower-case.
    <Badge variant="outline" className={cn(style.className)}>
      <span className={cn('w-2 h-2 rounded-full me-1.5', style.dot)} />
      {t(`depositStatus.${status}` as 'depositStatus.declared')}
    </Badge>
  );
}
