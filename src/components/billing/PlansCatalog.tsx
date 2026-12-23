import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn, formatFileSize } from '@/lib/utils';
import type { PricingPlan, CurrentPlanData } from '@/types/billing.types';
import {
  formatMoney,
  formatTerm,
  formatCredits,
  formatShipmentCap,
  planAccent,
} from './billing.constants';

interface PlansCatalogProps {
  plans: PricingPlan[];
  current: CurrentPlanData | null;
  /**
   * Start a purchase. No longer optional: a plan is paid with mobile money on
   * every platform, so there is no build where the per-plan buttons have to come
   * out.
   */
  onBuy: (plan: PricingPlan) => void;
}

export function PlansCatalog({ plans, current, onBuy }: PlansCatalogProps) {
  const { t } = useTranslation('billing');
  const activeCode = current?.active.plan.code;
  const hasPending = !!current?.pending;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {plans.map((plan) => {
        const isCurrent = plan.code === activeCode;
        const isFree = plan.price === 0;
        const cta = isCurrent ? (
          <Button variant="outline" className="w-full" disabled>
            {t('plans.yourPlan')}
          </Button>
        ) : isFree ? (
          <Button variant="outline" className="w-full" disabled>
            {t('plans.defaultTier')}
          </Button>
        ) : (
          <Button
            className="w-full"
            onClick={() => onBuy(plan)}
            disabled={hasPending}
            title={hasPending ? t('plans.queuedTitle') : undefined}
          >
            {hasPending ? t('plans.queued') : t('plans.choose')}
          </Button>
        );
        return (
          <Card
            key={plan._id}
            className={cn('flex flex-col border-2', planAccent(plan.code), isCurrent && 'ring-1 ring-primary')}
          >
            <CardHeader className="space-y-1">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{plan.name}</CardTitle>
                {isCurrent && <Badge>{t('plans.current')}</Badge>}
              </div>
              <div>
                <span className="text-2xl font-bold">
                  {isFree ? t('plans.free') : formatMoney(plan.price, plan.currency)}
                </span>
                {!isFree && (
                  <span className="text-sm text-muted-foreground"> · {formatTerm(plan.term_days)}</span>
                )}
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3">
              <ul className="space-y-2 text-sm">
                <Feature>
                  {t('plans.creditsOnActivation', { credits: formatCredits(plan.credit_allowance) })}
                </Feature>
                <Feature>
                  {t('plans.concurrentShipments', {
                    cap: formatShipmentCap(plan.max_unterminated_shipments),
                  })}
                </Feature>
                {plan.live_tracking_enabled && <Feature>{t('plans.liveTrackingIncluded')}</Feature>}
                {/* Team accounts: staff seats, the owner not counted. `0` means the
                    plan has no team management, so it is not listed as a benefit. */}
                {typeof plan.max_team_members === 'number' && plan.max_team_members > 0 && (
                  <Feature>{t('plans.teamSeats', { count: plan.max_team_members })}</Feature>
                )}
                {/* Storage caps are per-plan and admin-editable — only advertise one when the plan actually carries it. */}
                {typeof plan.max_storage_bytes === 'number' && plan.max_storage_bytes > 0 && (
                  <Feature>
                    {t('plans.mediaStorage', { size: formatFileSize(plan.max_storage_bytes) })}
                  </Feature>
                )}
              </ul>
              {cta && <div className="mt-auto">{cta}</div>}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function Feature({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span>{children}</span>
    </li>
  );
}
