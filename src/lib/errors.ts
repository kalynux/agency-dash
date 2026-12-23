import i18n from '@/i18n';
import { formatCurrency, formatNumber } from '@/lib/format';
import { ApiError, type ErrorCategory } from '@/types/api';

/**
 * Backend errors are resolved by `error.code`, never by `error.message`.
 *
 * The code is the stable contract (`api-doc/error-codes.ts`); the message is
 * English server-side copy that would leak untranslated into a French or Arabic
 * UI. So every code maps to a key under `errors:codes.*`, and anything we can't
 * resolve becomes the generic message rather than raw server text.
 * `scripts/i18n-audit.mjs` fails the build if a declared code has no entry.
 */

const CODES_NS = 'errors';

/** True when the `errors` bundle has copy for this code in the active language. */
function hasCode(code: string): boolean {
  return i18n.exists(`${CODES_NS}:codes.${code}`);
}

function translateCode(code: string, context?: Record<string, unknown>): string {
  // Cast: the key is only known at runtime, so it can't satisfy the generated
  // key union. The `exists` guard above is what makes this safe.
  return i18n.t(`${CODES_NS}:codes.${code}` as never, context as never) as unknown as string;
}

function translateCategory(
  category: ErrorCategory,
  context?: Record<string, unknown>,
): string {
  return i18n.t(`${CODES_NS}:categories.${category}` as never, context as never) as unknown as string;
}

export function getGenericErrorMessage(): string {
  return i18n.t('errors:generic');
}

interface DetailedMessage {
  /** Key under `errors:detailed.*`. */
  key: string;
  context?: Record<string, unknown>;
}

/**
 * The few codes whose true sentence depends on `details`, not on the code alone.
 *
 * Each resolver reads only the typed fields documented for its code and returns
 * a key under `errors:detailed.*`, or `undefined` to fall through to the code's
 * own copy. That copy is written to be true without the details, so an older
 * server, or a payload missing a field, still gets a correct message.
 *
 * Free text in `details` (a `hint`) is never matched and never shown: it is
 * English server copy, the same as `error.message`.
 */
const DETAILED: Record<string, (details: Record<string, unknown>) => DetailedMessage | undefined> = {
  // Two minimums answer with this code, the agency's earnings and the referral
  // program's own, so the catalogued sentence is only true of the first. Read the
  // one that refused. See api-doc/me/referrals.md § POST /api/me/referral/payout.
  EARNINGS_PAYOUT_BELOW_MINIMUM: (d) =>
    typeof d.minAmount === 'number'
      ? { key: 'EARNINGS_PAYOUT_BELOW_MINIMUM.minAmount', context: { amount: formatCurrency(d.minAmount) } }
      : undefined,
  // The code means two things on a reassign. A lost race names what it expected
  // (`expectedStatus`), and retrying is right. A returned parcel whose refund has
  // been opened sends only `shipmentId`, and retrying can never work. See
  // api-doc/agency/FRONTEND-CHANGELOG-partial-payment.md.
  SHIPMENT_REASSIGNMENT_CONFLICT: (d) =>
    typeof d.shipmentId === 'string' && d.expectedStatus === undefined
      ? { key: 'SHIPMENT_REASSIGNMENT_CONFLICT.refundOpened' }
      : undefined,
  // The limit is `min(our slice, the agent's pool) × trust` since 2026-09-21, and
  // `poolBinds` says which of the two refused, so whether raising our slice can
  // help. Absent (an older server) means the slice. See
  // api-doc/agency/FRONTEND-CHANGELOG-cod-pool.md.
  COD_AGENT_EXPOSURE_EXCEEDED: (d) =>
    d.poolBinds === true ? { key: 'COD_AGENT_EXPOSURE_EXCEEDED.poolBinds' } : undefined,
  // `headroom` is what is left of the agent's pool once every other contract's
  // slice is taken out, so it is the most this contract can be set to.
  CONTRACT_COD_THRESHOLD_EXCEEDS_HEADROOM: (d) => {
    if (typeof d.headroom !== 'number') return undefined;
    return d.headroom > 0
      ? { key: 'CONTRACT_COD_THRESHOLD_EXCEEDS_HEADROOM.some', context: { headroom: formatNumber(d.headroom) } }
      : { key: 'CONTRACT_COD_THRESHOLD_EXCEEDS_HEADROOM.none' };
  },
  // `detected` is the network the number's prefix belongs to — `MTN` or
  // `ORANGE`, the only two the server's prefix table knows — so the sentence can
  // say which one to pick. See api-doc/FRONTEND-CHANGELOG-payment-providers.md § 4.
  PAYMENT_PROVIDER_PHONE_MISMATCH: (d) =>
    d.detected === 'MTN' || d.detected === 'ORANGE'
      ? { key: `PAYMENT_PROVIDER_PHONE_MISMATCH.${d.detected}` }
      : undefined,
  // The route's limits move with the aggregator, so the sentence quotes the ones
  // that refused. See api-doc/payments/routing.md § Error codes.
  PAYMENT_AMOUNT_OUT_OF_RANGE: (d) =>
    typeof d.min === 'number' && typeof d.max === 'number'
      ? {
          key: 'PAYMENT_AMOUNT_OUT_OF_RANGE.range',
          context: { min: formatCurrency(d.min), max: formatCurrency(d.max) },
        }
      : undefined,
  // `max` is how many non-withdrawn fee changes a shipment may have (two today).
  // See api-doc/agency/shipments.md § Delivery-fee proposals.
  DELIVERY_FEE_PROPOSAL_LIMIT_REACHED: (d) =>
    typeof d.max === 'number'
      ? { key: 'DELIVERY_FEE_PROPOSAL_LIMIT_REACHED.max', context: { max: formatNumber(d.max) } }
      : undefined,
  // `currentFee` is absent on an empty edit; the code's own copy covers that.
  DELIVERY_FEE_PROPOSAL_NO_CHANGE: (d) =>
    typeof d.currentFee === 'number'
      ? { key: 'DELIVERY_FEE_PROPOSAL_NO_CHANGE.currentFee', context: { fee: formatCurrency(d.currentFee) } }
      : undefined,
  // An edit that would turn a customer-approval increase into a decrease.
  // `currentFee` is the shipment's fee, i.e. the line the edit crossed.
  DELIVERY_FEE_PROPOSAL_DIRECTION_CHANGED: (d) =>
    typeof d.currentFee === 'number'
      ? { key: 'DELIVERY_FEE_PROPOSAL_DIRECTION_CHANGED.currentFee', context: { fee: formatCurrency(d.currentFee) } }
      : undefined,
  // One code, several meanings, told apart by `details.hint` — a closed set of
  // machine values, not free text (api-doc/auth/workspaces.md § Errors). The
  // ones a person can act on get their own sentence; `team_workspace_required`
  // and `own_workspace_required` fall back to the code's copy.
  //   business_unavailable — the business owner is suspended (O-26);
  //   customer_only — the only account is a shopper one: a former staff member
  //                   (O-24) or an ordinary shopper, so never "now a shopper";
  //   other_app — the person's workspaces are in another Wi-Mall app.
  // The sign-in screen reads an unknown hint as other_app (`signInRefusalOf`).
  AUTH_WORKSPACE_UNAVAILABLE: (d) =>
    d.hint === 'business_unavailable' ||
    d.hint === 'customer_only' ||
    d.hint === 'other_app' ||
    d.hint === 'no_workspace' ||
    d.hint === 'suspended' ||
    d.hint === 'business_suspended'
      ? { key: `AUTH_WORKSPACE_UNAVAILABLE.${d.hint}` }
      : undefined,
  // Team accounts (api-doc/agency/team.md § Errors). Each names what refused, so
  // the owner knows who to change before trying again.
  TEAM_SEAT_LIMIT_REACHED: (d) =>
    typeof d.limit === 'number' && typeof d.used === 'number'
      ? {
          key: 'TEAM_SEAT_LIMIT_REACHED.limit',
          context: { limit: formatNumber(d.limit), used: formatNumber(d.used) },
        }
      : undefined,
  // `members` is the people's names here (a depot being deleted or narrowed).
  TEAM_LOCATION_IN_USE: (d) => {
    const names = Array.isArray(d.members)
      ? d.members.filter((m): m is string => typeof m === 'string' && m.trim() !== '')
      : [];
    return names.length > 0
      ? { key: 'TEAM_LOCATION_IN_USE.members', context: { names: names.join(', ') } }
      : undefined;
  },
  // …and a count on these two.
  TEAM_ROLE_IN_USE: (d) => teamCount('TEAM_ROLE_IN_USE', d.members),
  TEAM_MEMBERS_REMAIN: (d) => teamCount('TEAM_MEMBERS_REMAIN', d.members),
  TEAM_INVITE_ADDRESS_MISMATCH: (d) =>
    d.hint === 'sign_in_with_invited_email' || d.hint === 'sign_in_with_invited_phone'
      ? { key: `TEAM_INVITE_ADDRESS_MISMATCH.${d.hint}` }
      : undefined,
  // An answer to a combined-price request. `reason` says which rule refused;
  // `not_lower` also names the parcel's current fee. See api-doc/errors/README.md
  // § Combined delivery-price requests.
  COMBINED_DELIVERY_RESPONSE_INVALID: (d) => {
    if (d.reason === 'not_lower' && typeof d.currentFee === 'number') {
      return { key: 'COMBINED_DELIVERY_RESPONSE_INVALID.not_lower', context: { fee: formatCurrency(d.currentFee) } };
    }
    return d.reason === 'empty' || d.reason === 'none_applied'
      ? { key: `COMBINED_DELIVERY_RESPONSE_INVALID.${d.reason}` }
      : undefined;
  },
};

/** `one`/`other` picked here, because `detailedMessage` checks the key exists. */
function teamCount(code: string, members: unknown): DetailedMessage | undefined {
  if (typeof members !== 'number' || members < 1) return undefined;
  return members === 1
    ? { key: `${code}.one` }
    : { key: `${code}.other`, context: { count: formatNumber(members) } };
}

function detailedMessage(err: ApiError): DetailedMessage | undefined {
  const resolve = DETAILED[err.code];
  const details = err.details;
  if (!resolve || !details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const found = resolve(details as Record<string, unknown>);
  return found && i18n.exists(`${CODES_NS}:detailed.${found.key}`) ? found : undefined;
}

/**
 * Standard way to turn any thrown value into a user-facing, localized message.
 *
 * @param overrides optional per-screen `code → translation key` map, for copy
 *   that only makes sense on one screen (e.g. a shipment screen phrasing
 *   `CONNECTION_NOT_ACTIVE` in terms of that shipment). Keys are full
 *   `namespace:key` paths.
 * @param context interpolation values passed to the resolved message, so a
 *   catalogued error can name the limit or amount it is about.
 *
 * Resolution is five tiers, narrowest first: per-screen override → the code's
 * `details`-dependent copy (see {@link DETAILED}) → the code's own copy →
 * `error.category` → generic. The category tier exists because the
 * backend registry has 547 codes and no client will ever map all of them; the
 * category still tells the user the one thing that changes what they do next
 * (sign in again / it's your input / it's ours / wait and retry).
 * See api-doc/errors/README.md ("Best Practices", #3).
 */
export function getApiErrorMessage(
  err: unknown,
  overrides?: Record<string, string>,
  context?: Record<string, unknown>,
): string {
  if (err instanceof ApiError) {
    const override = overrides?.[err.code];
    if (override && i18n.exists(override)) {
      return i18n.t(override as never, context as never) as unknown as string;
    }
    // `retryAfterSeconds` is interpolated for free, so a rate-limit message can
    // name the wait without every call site plumbing it through.
    const withRetry =
      err.retryAfterSeconds !== undefined
        ? { seconds: err.retryAfterSeconds, ...context }
        : context;
    const detailed = detailedMessage(err);
    if (detailed) {
      return i18n.t(
        `${CODES_NS}:detailed.${detailed.key}` as never,
        { ...withRetry, ...detailed.context } as never,
      ) as unknown as string;
    }
    if (hasCode(err.code)) return translateCode(err.code, withRetry);
    if (err.category) return translateCategory(err.category, withRetry);
    return getGenericErrorMessage();
  }
  // A non-API failure is almost always a network/abort error from `fetch`.
  if (err instanceof TypeError) return i18n.t('errors:network');
  return getGenericErrorMessage();
}

/**
 * Field-level validation messages from the backend are the one place raw server
 * text can reach the UI — they name a specific field and have no code to
 * resolve. Prefer a client-side rule; use this only as a last resort, and let
 * the caller decide whether to show it.
 */
export function getFieldErrorMessage(err: unknown): string | undefined {
  return err instanceof ApiError ? err.firstFieldError() : undefined;
}

/** The `requestId` to surface in support-facing error copy, if present. */
export function getRequestId(err: unknown): string | undefined {
  return err instanceof ApiError ? err.requestId : undefined;
}

/** True when the error is an auth/permission failure (401/403). */
export function isAuthError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

/**
 * The copy for a bare error code that did not arrive as a thrown error — a
 * per-row `{ shipmentId, code }` in a `200` answer, say. Same catalog as
 * {@link getApiErrorMessage}; an unknown code gets the generic message.
 */
export function getErrorMessageForCode(code: string): string {
  return hasCode(code) ? translateCode(code) : getGenericErrorMessage();
}

/**
 * True for a team-permission refusal — `403 AUTH_TEAM_PERMISSION_FORBIDDEN` — and,
 * when `required` is given, only for that key. `details.required` is the key or
 * the keys joined by `|` (or `"owner"`). Never a sign-out: show "You don't have
 * access" where the refused thing would have been.
 */
export function isTeamPermissionError(err: unknown, required?: string): boolean {
  if (!(err instanceof ApiError) || err.code !== 'AUTH_TEAM_PERMISSION_FORBIDDEN') return false;
  if (!required) return true;
  const d = err.details as { required?: unknown } | undefined;
  // An older or terser answer without `required` is still this refusal.
  if (!d || typeof d.required !== 'string') return true;
  return d.required.split('|').includes(required);
}

/** The backend code behind an error, when there is one. */
export function getErrorCode(err: unknown): string | undefined {
  return err instanceof ApiError ? err.code : undefined;
}

/** The coarse kind of failure, for callers with no per-code handling. */
export function getErrorCategory(err: unknown): ErrorCategory | undefined {
  return err instanceof ApiError ? err.category : undefined;
}

/**
 * True when the caller should back off rather than retry (429). Read
 * {@link ApiError.retryAfterSeconds} for how long — retrying immediately is the
 * reason the ceiling exists.
 */
export function isRateLimited(err: unknown): boolean {
  return err instanceof ApiError && err.isRateLimited;
}
