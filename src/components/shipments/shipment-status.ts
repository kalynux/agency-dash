import type { ShipmentStatus } from '@/types/shipment.types';

/**
 * Colour per shipment status. The label lives in `shipments:status.*`, keyed by
 * the same enum — an exhaustive `Record` here is what guarantees a new backend
 * status can't ship without both a colour and a translation key.
 *
 * Its own module so surfaces that need only part of it read the same map the
 * badge does instead of duplicating it and drifting:
 *
 * | field       | used by                                                     |
 * |-------------|-------------------------------------------------------------|
 * | `className` | the full badge — text + tint + border                        |
 * | `dot`       | the status dot, where a badge on every row is all chrome     |
 * | `text`      | a bare coloured label, next to that dot                      |
 */
export const SHIPMENT_STATUS_STYLE: Record<
  ShipmentStatus,
  { dot: string; text: string; className: string }
> = {
  pending: {
    dot: 'bg-muted-foreground',
    text: 'text-muted-foreground',
    className: 'text-muted-foreground bg-muted border-border',
  },
  assigned: {
    dot: 'bg-tag-blue-500',
    text: 'text-tag-blue-600 dark:text-tag-blue-400',
    className: 'text-tag-blue-700 bg-tag-blue-50 border-tag-blue-200 dark:text-tag-blue-400 dark:bg-tag-blue-950 dark:border-tag-blue-800',
  },
  handing_over: {
    dot: 'bg-warning-500',
    text: 'text-warning-700 dark:text-warning-400',
    className: 'text-warning-700 bg-warning-50 border-warning-200 dark:text-warning-400 dark:bg-warning-950 dark:border-warning-800',
  },
  picked_up: {
    dot: 'bg-tag-indigo-500',
    text: 'text-tag-indigo-600 dark:text-tag-indigo-400',
    className: 'text-tag-indigo-700 bg-tag-indigo-50 border-tag-indigo-200 dark:text-tag-indigo-400 dark:bg-tag-indigo-950 dark:border-tag-indigo-800',
  },
  in_transit: {
    dot: 'bg-tag-purple-500',
    text: 'text-tag-purple-600 dark:text-tag-purple-400',
    className: 'text-tag-purple-700 bg-tag-purple-50 border-tag-purple-200 dark:text-tag-purple-400 dark:bg-tag-purple-950 dark:border-tag-purple-800',
  },
  agent_delivered: {
    dot: 'bg-warning-500',
    text: 'text-warning-700 dark:text-warning-400',
    className: 'text-warning-700 bg-warning-50 border-warning-200 dark:text-warning-400 dark:bg-warning-950 dark:border-warning-800',
  },
  delivered: {
    dot: 'bg-success-500',
    text: 'text-success-700 dark:text-success-400',
    className: 'text-success-700 bg-success-50 border-success-200 dark:text-success-400 dark:bg-success-950 dark:border-success-800',
  },
  failed: {
    dot: 'bg-destructive',
    text: 'text-destructive',
    className: 'text-destructive bg-destructive/10 border-destructive/20',
  },
  returned: {
    dot: 'bg-muted-foreground',
    text: 'text-muted-foreground',
    className: 'text-muted-foreground bg-muted border-border',
  },
  rejected: {
    dot: 'bg-destructive',
    text: 'text-destructive',
    className: 'text-destructive bg-destructive/10 border-destructive/20',
  },
  pending_agency_reassignment: {
    dot: 'bg-warning-500',
    text: 'text-warning-700 dark:text-warning-400',
    className: 'text-warning-700 bg-warning-50 border-warning-200 dark:text-warning-400 dark:bg-warning-950 dark:border-warning-800',
  },
};
