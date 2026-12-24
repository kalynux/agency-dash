// ─── Agency Transactions — display helpers ───────────────────────────────────────

import { txStatic } from '@/i18n/tx';
import type {
  Transaction,
  TransactionCategory,
  TransactionStatus,
} from '@/types/transactions.types';
import { formatMoney, formatCredits } from './billing.constants';

/**
 * Category sub-tabs shown above the feed. `payout` returns your payout requests
 * (it answered empty before 2026-09-27).
 *
 * Labels are keys, not copy: this is module-scope data evaluated once at import,
 * so a translated string here would freeze in whatever language was active at
 * boot. `TransactionsTab` resolves them at render.
 */
export const TRANSACTION_CATEGORY_TABS: {
  value: TransactionCategory | 'all';
  labelKey: string;
}[] = [
  { value: 'all', labelKey: 'billing:transactions.categoryTabs.all' },
  { value: 'plan', labelKey: 'billing:transactions.categoryTabs.plan' },
  { value: 'credit', labelKey: 'billing:transactions.categoryTabs.credit' },
  { value: 'earning', labelKey: 'billing:transactions.categoryTabs.earning' },
  { value: 'payout', labelKey: 'billing:transactions.categoryTabs.payout' },
];

export function categoryLabel(category: TransactionCategory): string {
  const key = `billing:transactions.categoryChip.${category}`;
  const label = txStatic(key);
  return label === key ? category : label;
}

const STATUS_CLASSES: Record<TransactionStatus, string> = {
  pending: 'border-warning-500 text-warning-700 bg-warning-50 dark:text-warning-400 dark:bg-warning-500/15',
  processing: 'border-info-500 text-info-700 bg-info-50 dark:text-info-400 dark:bg-info-500/15',
  paid: 'border-success-500 text-success-700 bg-success-50 dark:text-success-400 dark:bg-success-500/15',
  failed: 'border-destructive-500 text-destructive-600 bg-destructive-50 dark:text-destructive-400 dark:bg-destructive-500/15',
  rejected: 'border-destructive-500 text-destructive-600 bg-destructive-50 dark:text-destructive-400 dark:bg-destructive-500/15',
  reversed: 'border-alert-500 text-alert-700 bg-alert-50 dark:text-alert-400 dark:bg-alert-500/15',
  completed: 'border-input text-muted-foreground bg-muted',
  hold: 'border-warning-500 text-warning-700 bg-warning-50 dark:text-warning-400 dark:bg-warning-500/15',
  release: 'border-input text-muted-foreground bg-muted',
  reversal: 'border-alert-500 text-alert-700 bg-alert-50 dark:text-alert-400 dark:bg-alert-500/15',
  reserve_hold: 'border-input text-muted-foreground bg-muted',
  reserve_release: 'border-input text-muted-foreground bg-muted',
};

export function transactionStatusMeta(status: TransactionStatus): { label: string; class: string } {
  const cls = STATUS_CLASSES[status];
  if (!cls) return { label: status, class: 'border-border text-muted-foreground' };
  return { label: txStatic(`billing:transactions.status.${status}`), class: cls };
}

/** True for chargeback/refund unwinds — surfaced with an explanatory note. */
export function isReversalTransaction(t: Transaction): boolean {
  return t.status === 'reversed' || t.status === 'reversal' || t.type === 'earning_reversal';
}

/**
 * Money moving between the agency's own balances — an escrow release, a COD
 * reserve move, a payout that is pending, rejected or failed. Neither gained nor
 * lost, so it is rendered muted and never summed.
 */
export function isInternalTransaction(t: Transaction): boolean {
  return t.direction === 'internal';
}

/** Signed amount text + colour, keyed off `unit` and `direction`. */
export function transactionAmount(t: Transaction): { text: string; className: string } {
  // An internal move has no sign: printing "+" would read as income.
  const sign = t.direction === 'out' ? '−' : t.direction === 'in' ? '+' : '';
  const text =
    t.unit === 'money'
      ? `${sign}${formatMoney(t.amount, t.currency ?? 'XAF')}`
      : `${sign}${formatCredits(t.amount)} ${txStatic('billing:transactions.creditsSuffix')}`;
  // Money leaving / credit spend reads neutral; value coming in reads green;
  // an internal move is muted.
  const className =
    t.direction === 'in'
      ? 'text-success-700'
      : t.direction === 'out'
        ? 'text-foreground'
        : 'text-muted-foreground';
  return { text, className };
}
