// ─── Agency Tickets — display constants ───────────────────────────────────────
// Colour maps, the grouped ticket-type list, and small display helpers.
// Enums/limits follow api-doc/agency/tickets.md (authoritative). Priority has no
// "medium" (that's importance); note content caps at 300 and create description
// at 700, matching the agency endpoints.
//
// No copy lives here. This module is imported at boot, so a label baked into a
// module constant would freeze in whichever language happened to be active then
// — every label is a lookup into `tickets:*` performed at call time instead.

import { formatDate as fmtDate } from '@/lib/format';
import type { LucideIcon } from 'lucide-react';
import {
  ShoppingCart, CreditCard, Wallet, Package, Calendar, Truck, Wrench, Bug,
  ShieldCheck, Scale, HelpCircle, LifeBuoy, User, Building2,
} from 'lucide-react';
import { formatFileSize } from '@/lib/utils';
import { txStatic } from '@/i18n/tx';
import type {
  TicketStatus,
  TicketPriority,
  TicketImportance,
  TicketType,
  TicketEntityType,
} from '@/types/ticket.types';
import type { TicketOpener } from './ticket.rules';

export { formatFileSize };

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Turn an UPPER_SNAKE enum value into a human "Title Case" label. */
export function humanizeEnum(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Copy for a backend token, falling back to its humanized form.
 *
 * Every enum the ticket API returns is typed as a bare `string` on the wire, so
 * a value we have no copy for still has to read as something. `txStatic` hands
 * back the key unchanged when there is no entry, which is how that is detected.
 */
function tokenLabel(group: string, token: string): string {
  const key = `tickets:${group}.${token}`;
  const translated = txStatic(key);
  return translated === key ? humanizeEnum(token) : translated;
}

// ─── Status ───────────────────────────────────────────────────────────────────

export const TICKET_STATUSES: TicketStatus[] = [
  'open',
  'in_progress',
  'waiting_on_admin',
  'waiting_on_vendor',
  'waiting_on_customer',
  'waiting_on_agency',
  'waiting_on_agent',
  'resolved',
  'closed',
];

/** Statuses an agency can meaningfully set from the detail control. */
export const AGENCY_SETTABLE_STATUSES: TicketStatus[] = [
  'open',
  'in_progress',
  'waiting_on_admin',
  'resolved',
];

export function statusLabel(status: string): string {
  return tokenLabel('status', status);
}

export const STATUS_BADGE_CLASSES: Record<TicketStatus, string> = {
  open: 'bg-tag-blue-100 text-tag-blue-700 dark:bg-tag-blue-900/30 dark:text-tag-blue-400',
  in_progress: 'bg-tag-purple-100 text-tag-purple-700 dark:bg-tag-purple-900/30 dark:text-tag-purple-400',
  waiting_on_admin: 'bg-tag-orange-100 text-tag-orange-700 dark:bg-tag-orange-900/30 dark:text-tag-orange-400',
  waiting_on_vendor: 'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-400',
  waiting_on_customer: 'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-400',
  waiting_on_agency: 'bg-tag-teal-100 text-tag-teal-700 dark:bg-tag-teal-900/30 dark:text-tag-teal-400',
  waiting_on_agent: 'bg-tag-cyan-100 text-tag-cyan-700 dark:bg-tag-cyan-900/30 dark:text-tag-cyan-400',
  resolved: 'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-400',
  closed: 'bg-muted text-muted-foreground',
};

/** Dot colour used next to a status label in pills. */
export const STATUS_DOT_CLASSES: Record<TicketStatus, string> = {
  open: 'bg-tag-blue-500',
  in_progress: 'bg-tag-purple-500',
  waiting_on_admin: 'bg-tag-orange-500',
  waiting_on_vendor: 'bg-warning-500',
  waiting_on_customer: 'bg-warning-500',
  waiting_on_agency: 'bg-tag-teal-500',
  waiting_on_agent: 'bg-tag-cyan-500',
  resolved: 'bg-success-500',
  closed: 'bg-muted-foreground/50',
};

/**
 * Status filter tabs for the list view, in display order — the agency cares
 * about its own turn first, so `waiting_on_agency` sits above `waiting_on_admin`
 * rather than following {@link TICKET_STATUSES}. `null` = All, and the copy for
 * every entry comes from `tickets:status.*` via {@link statusLabel}.
 */
export const STATUS_TAB_VALUES: (TicketStatus | null)[] = [
  null,
  'open',
  'in_progress',
  'waiting_on_agency',
  'waiting_on_admin',
  'waiting_on_customer',
  'waiting_on_vendor',
  'waiting_on_agent',
  'resolved',
  'closed',
];

// ─── Priority ─────────────────────────────────────────────────────────────────

/** Priorities an agency may set (api-doc/agency/tickets.md PATCH /priority). */
export const TICKET_PRIORITIES: TicketPriority[] = ['low', 'normal', 'high', 'urgent'];

export function priorityLabel(priority: string): string {
  return tokenLabel('priority', priority);
}

export const PRIORITY_BADGE_CLASSES: Record<TicketPriority, string> = {
  low: 'bg-muted text-muted-foreground',
  normal: 'bg-tag-blue-100 text-tag-blue-700 dark:bg-tag-blue-900/30 dark:text-tag-blue-400',
  high: 'bg-alert-100 text-alert-700 dark:bg-alert-900/30 dark:text-alert-400',
  urgent: 'bg-destructive-100 text-destructive-700 dark:bg-destructive-900/30 dark:text-destructive-400',
};

/** Dot colour used next to a priority label in pills. */
export const PRIORITY_DOT_CLASSES: Record<TicketPriority, string> = {
  low: 'bg-muted-foreground/50',
  normal: 'bg-tag-blue-500',
  high: 'bg-alert-500',
  urgent: 'bg-destructive-500',
};

// ─── Importance (create-time) ─────────────────────────────────────────────────

export const IMPORTANCE_OPTIONS: TicketImportance[] = ['low', 'medium', 'high', 'critical'];

export function importanceLabel(importance: string): string {
  return tokenLabel('importance', importance);
}

export const IMPORTANCE_BADGE_CLASSES: Record<TicketImportance, string> = {
  low: 'bg-muted text-muted-foreground',
  medium: 'bg-tag-blue-100 text-tag-blue-700 dark:bg-tag-blue-900/30 dark:text-tag-blue-400',
  high: 'bg-alert-100 text-alert-700 dark:bg-alert-900/30 dark:text-alert-400',
  critical: 'bg-destructive-100 text-destructive-700 dark:bg-destructive-900/30 dark:text-destructive-400',
};

// ─── Entity types (create-time "Related to") ──────────────────────────────────
// The full enum is accepted, but these are the choices that make sense for a
// delivery agency filing its own tickets (api-doc/agency/tickets.md §Entity
// References). ORDER/PRODUCT are validated + policy-enforced server-side;
// SHIPMENT/DELIVERY/AGENCY store the id as-is.

export const AGENCY_ENTITY_TYPES: TicketEntityType[] = [
  'OTHER', 'SHIPMENT', 'DELIVERY', 'ORDER', 'PRODUCT', 'AGENCY',
];

export function entityTypeLabel(entityType: string): string {
  return tokenLabel('entityTypes', entityType);
}

/** Entity types that are picked from a searchable reference list rather than typed. */
export const SEARCHABLE_ENTITY_TYPES: TicketEntityType[] = ['ORDER', 'PRODUCT', 'SHIPMENT', 'DELIVERY'];

// ─── Ticket types (grouped) ────────────────────────────────────────────────────

export interface TicketTypeGroup {
  /** Key under `tickets:typeGroups.*`. */
  key: string;
  values: TicketType[];
}

/**
 * Delivery-relevant groups are ordered first, since Shipping/Delivery, Payouts
 * and General Support are the most common for an agency — but every type is
 * offered (api-doc/agency/tickets.md §Ticket Types).
 */
export const TICKET_TYPE_GROUPS: TicketTypeGroup[] = [
  {
    key: 'shipping',
    values: ['SHIPPING_ISSUE', 'DELIVERY_DELAY', 'DELIVERY_CONFIRMATION', 'ADDRESS_CHANGE'],
  },
  {
    key: 'payouts',
    values: ['PAYOUT_REQUEST', 'PAYOUT_DELAY', 'PAYOUT_DISPUTE', 'COMMISSION_QUESTION'],
  },
  {
    key: 'general',
    values: ['GENERAL_SUPPORT', 'ACCOUNT_ACCESS', 'ACCOUNT_VERIFICATION', 'PROFILE_UPDATE', 'SECURITY_ISSUE'],
  },
  {
    key: 'orders',
    values: ['ORDER_ISSUE', 'ORDER_CANCELLATION', 'ORDER_REFUND', 'ORDER_DISPUTE', 'ORDER_FULFILLMENT'],
  },
  {
    key: 'payments',
    values: ['PAYMENT_ISSUE', 'PAYMENT_FAILED', 'PAYMENT_CONFIRMATION', 'CHARGEBACK', 'INVOICE_REQUEST'],
  },
  {
    key: 'products',
    values: ['PRODUCT_ISSUE', 'INVENTORY_PROBLEM', 'PRICING_ISSUE', 'VARIANT_ISSUE'],
  },
  {
    key: 'bookings',
    values: ['BOOKING_ISSUE', 'BOOKING_CANCELLATION', 'BOOKING_RESCHEDULE', 'AVAILABILITY_PROBLEM'],
  },
  {
    key: 'technical',
    values: ['TECHNICAL_ISSUE', 'BUG_REPORT', 'INTEGRATION_ISSUE', 'API_ACCESS'],
  },
  {
    key: 'policy',
    values: ['POLICY_QUESTION', 'COMPLIANCE', 'LEGAL_REQUEST'],
  },
  { key: 'other', values: ['OTHER'] },
];

export function ticketTypeGroupLabel(key: string): string {
  return tokenLabel('typeGroups', key);
}

export function ticketTypeLabel(type: string): string {
  return tokenLabel('types', type);
}

/** The parent order's fulfillment status, as shown on entity-picker order rows. */
export function fulfillmentStatusLabel(status: string): string {
  return tokenLabel('fulfillmentStatus', status);
}

/** A shipment's delivery status — shared with the Shipments screen's table. */
export function shipmentStatusLabel(status: string): string {
  const key = `shipments:status.${status}`;
  const translated = txStatic(key);
  return translated === key ? humanizeEnum(status) : translated;
}

// ─── Limits (api-doc/agency/tickets.md) ────────────────────────────────────────

export const SUBJECT_MAX_LENGTH = 200;
/** Create endpoint caps description at 700 chars. */
export const DESCRIPTION_MAX_LENGTH = 700;
/** Note content caps at 300 chars. */
export const NOTE_MAX_LENGTH = 300;
export const TRACKING_NUMBER_MAX = 120;
export const MAX_ATTACHMENTS = 5;

/**
 * Responsive props for a ticket Sheet: a bottom sheet on mobile, a right-side
 * panel on desktop. `desktopWidth` tunes the panel width on desktop.
 */
export function responsiveSheetProps(
  isMobile: boolean,
  desktopWidth = 'sm:max-w-xl',
): { side: 'bottom' | 'right'; className: string } {
  return isMobile
    ? { side: 'bottom', className: 'h-[92vh] rounded-t-2xl' }
    : { side: 'right', className: `w-full ${desktopWidth}` };
}

// ─── Type icon / colour ───────────────────────────────────────────────────────
// Each ticket type maps to a lucide icon + tint, grouped by domain. Used for the
// list-row leading icon and the detail "Type" row.

interface TypeVisual {
  Icon: LucideIcon;
  className: string; // text + bg tint for the icon chip
}

const TYPE_VISUAL_BY_PREFIX: { test: (t: string) => boolean; visual: TypeVisual }[] = [
  { test: (t) => t.startsWith('SHIPPING') || t.startsWith('DELIVERY') || t === 'ADDRESS_CHANGE', visual: { Icon: Truck, className: 'bg-tag-cyan-100 text-tag-cyan-700 dark:bg-tag-cyan-900/30 dark:text-tag-cyan-400' } },
  { test: (t) => t.startsWith('PAYOUT') || t === 'COMMISSION_QUESTION', visual: { Icon: Wallet, className: 'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-400' } },
  { test: (t) => t.startsWith('ORDER'), visual: { Icon: ShoppingCart, className: 'bg-tag-blue-100 text-tag-blue-600 dark:bg-tag-blue-900/30 dark:text-tag-blue-400' } },
  { test: (t) => t.startsWith('PAYMENT') || t === 'CHARGEBACK' || t === 'INVOICE_REQUEST', visual: { Icon: CreditCard, className: 'bg-tag-violet-100 text-tag-violet-600 dark:bg-tag-violet-900/30 dark:text-tag-violet-400' } },
  { test: (t) => t.startsWith('PRODUCT') || t === 'INVENTORY_PROBLEM' || t === 'PRICING_ISSUE' || t === 'VARIANT_ISSUE', visual: { Icon: Package, className: 'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-400' } },
  { test: (t) => t.startsWith('BOOKING') || t === 'AVAILABILITY_PROBLEM', visual: { Icon: Calendar, className: 'bg-tag-pink-100 text-tag-pink-600 dark:bg-tag-pink-900/30 dark:text-tag-pink-400' } },
  { test: (t) => t === 'BUG_REPORT', visual: { Icon: Bug, className: 'bg-tag-rose-100 text-tag-rose-600 dark:bg-tag-rose-900/30 dark:text-tag-rose-400' } },
  { test: (t) => t.startsWith('TECHNICAL') || t === 'INTEGRATION_ISSUE' || t === 'API_ACCESS', visual: { Icon: Wrench, className: 'bg-muted text-muted-foreground' } },
  { test: (t) => t.startsWith('ACCOUNT') || t === 'PROFILE_UPDATE' || t === 'SECURITY_ISSUE', visual: { Icon: ShieldCheck, className: 'bg-tag-indigo-100 text-tag-indigo-600 dark:bg-tag-indigo-900/30 dark:text-tag-indigo-400' } },
  { test: (t) => t === 'POLICY_QUESTION' || t === 'COMPLIANCE' || t === 'LEGAL_REQUEST', visual: { Icon: Scale, className: 'bg-tag-teal-100 text-tag-teal-700 dark:bg-tag-teal-900/30 dark:text-tag-teal-400' } },
  { test: (t) => t === 'GENERAL_SUPPORT', visual: { Icon: LifeBuoy, className: 'bg-muted text-muted-foreground' } },
];

const DEFAULT_TYPE_VISUAL: TypeVisual = { Icon: HelpCircle, className: 'bg-muted text-muted-foreground' };

export function getTypeVisual(type: string): TypeVisual {
  return TYPE_VISUAL_BY_PREFIX.find((m) => m.test(type))?.visual ?? DEFAULT_TYPE_VISUAL;
}

/** Leading icon for the entity chip, keyed by entity type. */
export const ENTITY_ICONS: Record<string, LucideIcon> = {
  ORDER: ShoppingCart,
  PRODUCT: Package,
  BOOKING: Calendar,
  SHIPMENT: Truck,
  DELIVERY: Truck,
  AGENCY: Building2,
  USER: User,
  CUSTOMER: User,
};

// ─── Actor helpers ────────────────────────────────────────────────────────────

export function roleLabel(role: string): string {
  return tokenLabel('roles', role);
}

/**
 * "Acme Store · Vendor" — who opened a ticket, on one line. Just the role when
 * there is no usable name.
 */
export function openerLabel(opener: TicketOpener): string {
  const role = roleLabel(opener.role);
  return opener.name ? `${opener.name} · ${role}` : role;
}

/** Avatar fallback tint per role. */
export const ROLE_AVATAR_CLASSES: Record<string, string> = {
  admin: 'bg-tag-violet-100 text-tag-violet-700 dark:bg-tag-violet-900/40 dark:text-tag-violet-300',
  agent: 'bg-tag-blue-100 text-tag-blue-700 dark:bg-tag-blue-900/40 dark:text-tag-blue-300',
  vendor: 'bg-success-100 text-success-700 dark:bg-success-900/40 dark:text-success-300',
  customer: 'bg-warning-100 text-warning-700 dark:bg-warning-900/40 dark:text-warning-300',
  agency: 'bg-tag-cyan-100 text-tag-cyan-700 dark:bg-tag-cyan-900/40 dark:text-tag-cyan-300',
};

export function roleAvatarClass(role: string): string {
  return ROLE_AVATAR_CLASSES[role] ?? 'bg-muted text-muted-foreground';
}

/** Up to two initials from a display name. */
export function actorInitials(name: string): string {
  // Leading punctuation is dropped per word, so "Wi-Mall (automatic)" is "WA", not "W(".
  const parts = name
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ─── Misc display helpers ─────────────────────────────────────────────────────

/** Short, friendly ticket reference, e.g. `tkt_7f3a91`. */
export function shortTicketRef(id: string): string {
  return `tkt_${id.slice(-6)}`;
}

/** Compact relative time, e.g. "just now", "5m ago", "3d ago", or a date. */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Date.now() - then;
  const sec = Math.round(diff / 1000);
  if (sec < 45) return txStatic('tickets:time.justNow');
  const min = Math.round(sec / 60);
  if (min < 60) return txStatic('tickets:time.minutesAgo', { value: min });
  const hr = Math.round(min / 60);
  if (hr < 24) return txStatic('tickets:time.hoursAgo', { value: hr });
  const day = Math.round(hr / 24);
  if (day < 30) return txStatic('tickets:time.daysAgo', { value: day });
  return fmtDate(iso);
}

/** Longer date, e.g. "Jul 5, 2026". */
export function formatDate(iso: string): string {
  return fmtDate(iso);
}
