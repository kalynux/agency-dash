import type { GeoAddress, GeoPoint } from '@/types/geo.types';

// ─── API User ────────────────────────────────────────────────────────────────

export interface ApiUser {
  _id: string;
  login_phone: string;
  login_email?: string;
  roles: string[];
  status: 'active' | 'suspended' | 'pending_verification';
}

// ─── Payout Details (ordered array — first entry = preferred method) ──────────

/**
 * Payout secrets are **write-mostly**: what a read returns is a mask, not the
 * stored value, so a saved entry can never be edited by round-tripping it —
 * the raw field has to be re-collected. See api-doc/agency/payout-methods.md
 * ("Reading it back"). That is why each secret is a *pair* of optional fields
 * rather than one required one.
 */
export interface MobileMoneyDetails {
  provider: string;
  /** E.164. Sent, never returned. */
  phone_number?: string;
  /** Returned, never sent — e.g. "••••0000". */
  phone_number_masked?: string;
  account_name: string;
}

export interface BankDetails {
  bank_name: string;
  /** Sent, never returned. */
  account_number?: string;
  /** Returned, never sent. */
  account_number_masked?: string;
  account_name: string;
  /** Full country name, e.g. "Cameroon" */
  country: string;
}

/** The networks the API accepts, lowercased. Anything else is a 400. */
export type CardBrand =
  | 'visa'
  | 'mastercard'
  | 'amex'
  | 'discover'
  | 'unionpay'
  | 'jcb'
  | 'diners'
  | 'verve'
  | 'other';

/**
 * A card payout destination. There is no `number` and no `cvv` — not optional,
 * ABSENT: the API refuses `number`/`card_number`/`pan`/`account_number`/`cvv`/
 * `cvc`/`cvn`/`security_code` with a 400 rather than dropping them, so a 200 can
 * never be misread as "the number is on file". Nothing here is masked on read,
 * because nothing sensitive was ever stored.
 */
export interface CardDetails {
  brand: CardBrand;
  /** Exactly 4 digits — taken client-side, the only part of the number that exists. */
  last4: string;
  /** Rendered from `last4` by the server; response-only. */
  number_masked?: string;
  card_holder_name: string;
  /** 1–12. */
  expiry_month: number;
  /** 4-digit. The card must not already be past its last valid day. */
  expiry_year: number;
  country: string;
  issuing_bank?: string | null;
  /** Sent, never returned — the gateway that produced `gateway_token`. */
  gateway_provider?: string | null;
  /** Sent, never returned. The handle an automated push-to-card transfer will use. */
  gateway_token?: string | null;
}

export type PayoutMethod =
  | { method: 'mobile_money'; mobile_money: MobileMoneyDetails; bank?: null; card?: null; is_preferred?: boolean }
  | { method: 'bank'; bank: BankDetails; mobile_money?: null; card?: null; is_preferred?: boolean }
  | { method: 'card'; card: CardDetails; mobile_money?: null; bank?: null; is_preferred?: boolean };

/**
 * Ordered array — index 0 is the preferred/default payout method. 1–3 entries,
 * any mix of kinds including duplicates. A write REPLACES the list wholesale;
 * there is no per-entry endpoint. `is_preferred` is read-only — never sent.
 */
export type PayoutDetails = PayoutMethod[];

// ─── Support Contact & HQ Addresses ──────────────────────────────────────────

export interface SupportContact {
  phone: string;
  email?: string | null;
}

// GeoJSON Point — coordinates are [longitude, latitude]. Canonical definition
// lives in geo.types.ts; re-exported here for existing consumers.
export type { GeoPoint } from '@/types/geo.types';

/**
 * An agency headquarters / pickup location as RETURNED by the API. Lives on the
 * MAGAZIN, not the profile — see magazin.types.ts and api-doc/agency/magazin.md.
 *
 * `label`, `region` and `city` are all nullable on read: `label` is `null` on
 * entries saved before labels existed, and `region`/`city` are `null` whenever
 * the entry's geocode named neither (common for rural / landmark results). Fall
 * back to "Primary Headquarters" / "Branch N" and `geo.formatted_address`.
 */
export interface HeadquartersAddress {
  /** The agency's own name for this location, e.g. "Douala HQ". 1–50 chars. */
  label: string | null;
  /** Derived from `geo.components.region` on write. */
  region: string | null;
  /** Derived from `geo.components.city` on write. */
  city: string | null;
  address_description: string;
  support_contact: SupportContact;
  /** Derived from `geo` on write; kept for map/proximity use. */
  location?: GeoPoint;
  /** The canonical geospatial address. Required on new/edited entries. */
  geo?: GeoAddress | null;
  /** Assigned by the backend on response. */
  _id?: string;
}

/**
 * An HQ / pickup location as SENT (onboarding step 1, magazin PATCH).
 *
 * `geo` is the whole placement: `location`, `region` and `city` are all derived
 * from it server-side, so none of them are sent. Every NEW or EDITED entry must
 * carry one, resolving inside the agency's `country`, else the write fails with
 * `400 ADDRESS_GEO_REQUIRED` / `400 ADDRESS_COUNTRY_MISMATCH`. "Edited" means a
 * changed `address_description` or a changed geocoded place — renaming a `label`
 * is not a move, so legacy `geo`-less entries survive a re-save.
 */
export interface HeadquartersAddressInput {
  /** Required on every entry written — the one field the map result can't supply. */
  label: string;
  address_description: string;
  support_contact: SupportContact;
  geo?: GeoAddress | null;
  /** Fallback only, for a place whose geocode names no region. `geo` wins when it has one. */
  region?: string | null;
  /** Fallback only, for a place whose geocode names no city. `geo` wins when it has one. */
  city?: string | null;
}

// ─── KYC Details ─────────────────────────────────────────────────────────────

/**
 * The administrator's verdict on this agency.
 *
 * ⚠ **`pending` is the schema default, so it also means "nobody has ever looked
 * at this"** — which, on a young platform, is most accounts. Never read
 * verified-ness as `status !== 'rejected'`: only `verified` is verified.
 *
 * ⚠ **The roles do not share this vocabulary.** An agent defaults to
 * `unverified` and reaches `pending` only once documents are submitted; an
 * agency, like a vendor, starts at `pending`. Render the word this role actually
 * uses and branch on the boolean — a flattened three-role enum would lose the
 * distinction that tells an agent whether they still have something to send.
 */
export type AgencyKycVerdict = 'pending' | 'verified' | 'rejected';

/**
 * The VERDICT half of the agency's KYC block, as `/auth/me` echoes it.
 *
 * The two company numbers are writable through `PATCH /agency/profile`;
 * everything else here is a reviewer's decision and is **response-only** —
 * sending any of it is ignored or refused.
 *
 * The EVIDENCE half (ID scans, selfie, sketches, the person's national ID) lives
 * behind `/api/agency/kyc` and is typed in `kyc.types.ts`. What is here is only
 * what a session already holds, which is what makes it the cheap read for the
 * screens that merely need to know whether this agency is verified.
 */
export interface AgencyKycDetails {
  registration_number: string | null;
  transport_license_id: string | null;
  /**
   * The boolean projection of `status === 'verified'` — the two are written
   * together and never apart. Received from backend, not sent by frontend.
   */
  legit_verified?: boolean;
  /**
   * The verdict itself. Response only.
   *
   * Optional because a session minted before 2026-09-15 carries no such field,
   * and an absent verdict must read as *not verified* — resolve it through
   * `readAccountStanding()` in `lib/account-standing.ts` rather than here.
   */
  status?: AgencyKycVerdict;
  /** Set on `rejected`, cleared on `verified`. Response only. */
  rejection_reason?: string | null;
  /** ISO-8601. Response only. */
  verified_at?: string | null;
  /**
   * The PERSON's national identity number, beside the two company numbers.
   * Response only here — it is written through `PATCH /agency/kyc` as
   * `idNumber` (see `kyc.types.ts`).
   */
  national_id_number?: string | null;
}

// ─── Agency Policies ──────────────────────────────────────────────────────────

export interface StorageBasedPricing {
  /** Whether this model is currently active. At least one model must be enabled. */
  enabled: boolean;
  monthly_storage_fee_per_sku: number;
  pick_pack_fee_per_order: number;
  local_delivery_fee: number;
  out_of_region_delivery_fee: number;
}

export interface PickupBasedPricing {
  /** Whether this model is currently active. At least one model must be enabled. */
  enabled: boolean;
  base_rate_first_kg: number;
  additional_per_kg: number;
  out_of_region_surcharge: number;
}

export interface CodHandlingFee {
  type: 'percentage' | 'fixed';
  value: number;
}

export interface AdditionalFees {
  cod_handling_fee: CodHandlingFee;
  failed_delivery_fee: number;
  rto_fee: number;
  peak_season_surcharge?: number;
}

export interface AgencyPricingPolicy {
  storage_based: StorageBasedPricing;
  pickup_based: PickupBasedPricing;
  additional_fees: AdditionalFees;
  /**
   * Ceiling on ONE shipment's posted delivery fee, minor units; `null` = none.
   * `0` is refused. A per-shipment fee proposal may go above it — it caps the
   * automatic price only. Optional here: an older server omits it.
   */
  max_fee_per_shipment?: number | null;
  /** A customer may hand your agent the delivery fee in cash on an otherwise online-paid order. */
  accepts_cash_delivery_fee?: boolean;
  notes?: string | null;
}

export interface AgencyReturnsPolicy {
  payer: 'vendor' | 'agency' | 'customer';
  handling_fee: number;
  return_window_days: number;
  notes?: string | null;
}

export interface AgencyDamagePolicy {
  claim_deadline_days: number;
  max_refund_per_item: number;
  /** Admin-controlled preset. Present in response, never sent by frontend. */
  inspector?: 'agency' | 'vendor' | 'third_party';
  /** Admin-controlled preset. Present in response, never sent by frontend. */
  investigation_fee?: number;
  notes?: string | null;
}

export interface AgencyCodPolicy {
  /** Whether this agency handles cash-on-delivery orders at all. Defaults to false (opt-in). */
  enabled: boolean;
  /** Cap on a single COD order's total, minor units. null = no per-order cap. */
  max_order_amount: number | null;
}

export interface AgencyPolicies {
  pricing: AgencyPricingPolicy;
  returns: AgencyReturnsPolicy;
  damage: AgencyDamagePolicy;
  /** COD eligibility gate — separate from pricing.additional_fees.cod_handling_fee, which is just the per-collection fee. */
  cod: AgencyCodPolicy;
  /** Up to 2 supporting document URLs (PDF addenda). Full-replace on submit. */
  documents?: string[];
}

// ─── Agency Role Entity ───────────────────────────────────────────────────────

/**
 * Operating status. Typed as a union rather than `string` so the two questions
 * this file now answers separately cannot be confused at a call site — see
 * {@link AgencyRoleEntity.status} and {@link AgencyKycVerdict}.
 */
export type AgencyAccountStatus = 'active' | 'pending_verification' | 'inactive' | 'suspended';

export interface AgencyRoleEntity {
  _id: string;
  user_id: string;
  agency_name: string;
  /**
   * The person's name (Account → Profile "Display name"). Half of what
   * activates the account — see {@link AgencyRoleEntity.status}. `null` when
   * never set, `''` when cleared; optional because the raw document omits it
   * when it was never written.
   */
  display_name?: string | null;
  logo_url: string | null;
  timezone: string;
  email: string | null;
  phone: string | null;
  email_verified?: boolean;
  phone_verified?: boolean;
  /**
   * The agency's operating country (ISO-2). Set once during onboarding step 1
   * and immutable afterwards (`403 PROFILE_COUNTRY_IMMUTABLE`). Anchors both
   * coverage areas and HQ address geocoding.
   */
  country?: string | null;
  /**
   * @deprecated The MAGAZIN is the source of truth for the agency's logistics
   * footprint — read these from `GET /api/agency/magazin`, not from the session.
   * Kept optional only because it is unspecified whether `/auth/me` still
   * echoes them. Never seed a form from these.
   */
  coverage_areas?: string[];
  /** @deprecated See `coverage_areas` above — read from the magazin instead. */
  headquarters_addresses?: HeadquartersAddress[];
  /** Ordered array — index 0 is the preferred method */
  payout_details: PayoutDetails;
  kyc_details: AgencyKycDetails;
  policies: AgencyPolicies | null;
  /** Notification/UI language. One of en·fr·pt·es·ar (default en). */
  preferred_language?: 'en' | 'fr' | 'pt' | 'es' | 'ar';
  /**
   * 0 = onboarding complete (dashboard access granted)
   * 1 = Logistics Setup required
   * 2 = Payout Setup required
   * 3 = Branding (skippable)
   * 4 = Policy Setup required
   */
  onboarding_step: 0 | 1 | 2 | 3 | 4;
  /**
   * May this account operate? `pending_verification` → `active`, and since
   * 2026-09-15 the agency earns that itself: a verified phone plus a name, on
   * the call that proves the phone. Nobody else is involved.
   *
   * ⛔ **`active` does NOT mean an administrator approved this business.** It
   * used to — administrative approval was the only thing that set it — and every
   * trust badge, banner or gate derived from that reading is now wrong. The
   * approval question is `kyc_details.status`; these are two different questions
   * with two different answers. See `lib/account-standing.ts`.
   *
   * ⚠ Only `pending_verification` is ever promoted. An `inactive` or
   * `suspended` account that proves a phone stays where the administrator put
   * it — a phone number cannot lift a suspension.
   */
  status: AgencyAccountStatus;
  /** Integer version counter — used for optimistic concurrency checks */
  version?: number;
}

// ─── Auth Responses ───────────────────────────────────────────────────────────

/**
 * The token pair returned by the **mobile** auth namespace (`/auth/mobile/*`)
 * and by nothing else — the cookie endpoints set `Set-Cookie` and return no
 * `tokens` key at all. Present on login, register, add-role, auth-me and
 * refresh.
 *
 * Both lifetimes are in **seconds**, and both tokens are re-issued on every
 * refresh, which is what makes the 30-day refresh window sliding rather than
 * absolute. Persisting only the access token quietly throws that away.
 * See api-doc/auth/FRONTEND-CHANGELOG-mobile-auth.md §1.3–§1.4.
 */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds. 900 today; read it, never hardcode it. */
  accessExpiresIn: number;
  /** Seconds. 2592000 (30 days) today. */
  refreshExpiresIn: number;
}

export interface AgencyAuthSession {
  user: ApiUser;
  role: 'agency';
  role_entity: AgencyRoleEntity;
  /** Mobile namespace only — absent on every cookie response. */
  tokens?: AuthTokens;
}

export interface AuthMeAgencyResponse {
  success: boolean;
  data: AgencyAuthSession;
  meta?: Record<string, unknown>;
  message?: string;
}

/**
 * Login, register, add-role and auth-me all answer with this one envelope —
 * `{ user, role, role_entity }`, plus `tokens` on the mobile namespace. Register
 * and add-role answer 201 rather than 200; the body is the same either way.
 * Verified against `MobileAuthController` / `AuthController`.
 */
export type AgencyAuthResponse = AuthMeAgencyResponse;

// ─── Onboarding Step & Status ─────────────────────────────────────────────────

export type AgencyOnboardingStep = 0 | 1 | 2 | 3 | 4;

/**
 * The WhatsApp confirmation that comes before step 1, on both status endpoints.
 * Absent on an older server. While `required` is true every onboarding step
 * answers `422 ONBOARDING_PHONE_UNVERIFIED`. What to do with it is decided in
 * `onboarding/whatsapp-step.ts`.
 */
export interface OnboardingPhoneStatus {
  /** Always false while the server's switch is off, so never read it as "nothing to ask". */
  required: boolean;
  verified: boolean;
}

export interface CompletionStatus {
  onboardingStep: AgencyOnboardingStep;
  isComplete: boolean;
  missingFields: string[];
  stepLabel: string;
  phoneVerification?: OnboardingPhoneStatus;
}

export interface OnboardingStepResponse {
  success: boolean;
  message?: string;
  data: {
    profile: AgencyRoleEntity;
    completionStatus: CompletionStatus;
  };
}

export interface OnboardingStatusStep {
  step: number;
  label: string;
  status: 'completed' | 'current' | 'pending';
  required: boolean;
}

export interface OnboardingStatusData {
  currentStep: AgencyOnboardingStep;
  currentStepLabel: string;
  isComplete: boolean;
  progressPercent: number;
  completedFields: string[];
  missingFields: string[];
  steps: OnboardingStatusStep[];
  warnings: string[];
  phoneVerification?: OnboardingPhoneStatus;
}

export interface OnboardingStatusResponse {
  success: boolean;
  data: OnboardingStatusData;
}

// ─── Step Payloads ────────────────────────────────────────────────────────────

/**
 * PUT /api/agency/onboarding/logistics
 *
 * `country` lands on the profile; `coverage_areas` + `headquarters_addresses`
 * are routed to the MAGAZIN server-side and validated against that country.
 * Post-onboarding, edit them via `PATCH /api/agency/magazin` instead.
 */
export interface LogisticsPayload {
  /**
   * ISO-2 operating country, auto-uppercased server-side. Correctable while
   * onboarding is in progress, then locked (`403 PROFILE_COUNTRY_IMMUTABLE`).
   * All headquarters addresses must geocode inside it.
   */
  country: string;
  /** Region keys of `country` from locations.json, e.g. ["littoral", "centre"] */
  coverage_areas: string[];
  headquarters_addresses: HeadquartersAddressInput[];
  /** Integer version from role_entity.version — optional optimistic concurrency lock */
  version?: number;
}

/** PUT /api/agency/onboarding/payout */
export interface PayoutPayload {
  /** Ordered array — index 0 is the preferred method. 1–3 entries; duplicate method types are allowed. */
  payout_details: PayoutMethod[];
  version?: number;
}

/** PUT /api/agency/onboarding/branding (with data) */
export interface BrandingPayloadWithData {
  skip?: false;
  /** Id returned by POST /api/files/upload; `null` detaches the current logo. */
  logo_file_id?: string | null;
  timezone?: string;
}

/** PUT /api/agency/onboarding/branding (skip) */
export interface BrandingPayloadSkip {
  skip: true;
}

export type BrandingPayload = BrandingPayloadWithData | BrandingPayloadSkip;

/** PUT /api/agency/onboarding/policies */
export interface PoliciesPayload {
  policies: AgencyPolicies;
  version?: number;
}

// ─── Legacy union type (kept for router compatibility during transition) ───────
export type OnboardingStepPayload = LogisticsPayload | PayoutPayload | BrandingPayload | PoliciesPayload;

// ─── API Error ────────────────────────────────────────────────────────────────

/** One normalized field-level validation error. */
export interface FieldError {
  field: string;
  message: string;
}

/**
 * The nine-value taxonomy carried on `error.category`, identical across all
 * three backend services. It is *derived* from `(code, statusCode)`, so one code
 * can carry different categories at different statuses — never key a lookup on
 * the pair. Its purpose is to be the default branch: no client will ever have
 * specific handling for all 603 codes.
 * See api-doc/errors/README.md.
 */
export const ERROR_CATEGORIES = [
  'authentication',
  'authorization',
  'validation',
  'not_found',
  'conflict',
  'business_rule',
  'rate_limit',
  'external_service',
  'internal',
] as const;

export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

/**
 * The one auth failure a refresh can fix. On an ordinary authenticated route
 * `401 AUTH_TOKEN_EXPIRED` means *refresh now*; everything else in the auth
 * family means *sign out*.
 * See api-doc/auth/FRONTEND-CHANGELOG-mobile-auth.md §3.
 */
export const REFRESHABLE_AUTH_CODE = 'AUTH_TOKEN_EXPIRED';

/**
 * Auth failures no refresh can fix — attempting one is a wasted round trip that
 * ends in the same place.
 *
 * A password change stamps a per-account instant and BOTH credential paths
 * refuse anything minted before it — the refresh cookie included — so the
 * refresh would answer 401 with this very code. Suspension is the same shape:
 * the account, not the token, is what is refused. `AUTH_MISSING_TOKEN` and
 * `AUTH_SESSION_EXPIRED` mean the refresh credential was absent or already
 * rejected, so there is nothing left to present.
 *
 * `AUTH_TOKEN_INVALID` (tampered / bad signature) is not in the backend's table
 * but is documented at api-doc/README.md and is terminal for the same reason.
 *
 * `AUTH_SESSION_CAP_REACHED` is the one every client gets wrong. A sign-in is
 * bounded at **90 days regardless of activity** (`AUTH_ABSOLUTE_SESSION_CAP`,
 * default 7776000s), and the cap is measured from the `auth_time` claim — which
 * is *copied*, never restamped, through every refresh and every `auth-me`. Only
 * proving a credential restamps it — a sign-in, or a password change (the old
 * password was presented). So a retry presents the very claim that just failed.
 * It is the one 401 on this API
 * that no credential you hold can fix, and a client that treats it as transient
 * loops until it is killed. See api-doc/MIGRATION-2026-08.md § 4.
 *
 * See api-doc/auth/README.md ("Revocation — `iat` is load-bearing",
 * "The 90-day absolute cap").
 */
export const TERMINAL_AUTH_CODES: ReadonlySet<string> = new Set([
  'AUTH_MISSING_TOKEN',
  'AUTH_REFRESH_TOKEN_INVALID',
  'AUTH_SESSION_EXPIRED',
  'AUTH_PASSWORD_CHANGED',
  'AUTH_ACCOUNT_SUSPENDED',
  'AUTH_USER_NOT_FOUND',
  'AUTH_TOKEN_INVALID',
  // The 90-day sign-in ceiling. Terminal by construction — see above.
  'AUTH_SESSION_CAP_REACHED',
  // The account was closed. There is nothing left to refresh into.
  'AUTH_ACCOUNT_CLOSED',
  // 403 — the AGENCY role was closed (ADR-A10), here or on another device.
  // Raised by any request and by the refresh itself; re-authenticating as an
  // agency cannot work. See api-doc/me/role-closure.md § After the closure.
  'AUTH_ROLE_CLOSED',
  // Team accounts — a STAFF session whose seat is gone. Refused on every route
  // and at refresh from the next request on; "never retry" by contract. The way
  // back is the workspace picker, which this app reaches by signing in again
  // (the session itself can no longer list or switch workspaces).
  // See api-doc/auth/workspaces.md § Staff sessions.
  'AUTH_TEAM_MEMBER_SUSPENDED',
  'AUTH_TEAM_MEMBER_REMOVED',
  'AUTH_TEAM_SESSION_INVALID',
]);

/** The code of every workspace refusal; what it means is in `details.hint`. */
export const WORKSPACE_UNAVAILABLE_CODE = 'AUTH_WORKSPACE_UNAVAILABLE';

/**
 * `details.hint` values of `AUTH_WORKSPACE_UNAVAILABLE` that are a verdict on the
 * SESSION, not on one request.
 *
 * `business_unavailable` (O-26): an administrator suspended the business owner's
 * personal account, and every request, refresh and switch of every staff session
 * of that business answers it until the owner is reinstated. Treat it like a
 * terminal code — but the way back is the workspace picker, where the person's
 * other workspaces still work.
 *
 * Deliberately NOT every hint: `team_workspace_required` and
 * `own_workspace_required` answer one personal route from the wrong kind of
 * session and must never end it.
 */
const SESSION_ENDING_WORKSPACE_HINTS: ReadonlySet<string> = new Set(['business_unavailable']);

/** `details.hint` of a workspace refusal, when it carries a string one. */
export function workspaceHintOf(err: { code: string; details?: unknown }): string | undefined {
  if (err.code !== WORKSPACE_UNAVAILABLE_CODE) return undefined;
  const d = err.details;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return undefined;
  const hint = (d as { hint?: unknown }).hint;
  return typeof hint === 'string' ? hint : undefined;
}

/**
 * Hints that mean something other than "nothing here for you" — every other one
 * on a sign-in refusal is read as `other_app` (backend, 2026-12-23: "treat an
 * unknown hint like other_app").
 */
const NOT_ELSEWHERE_HINTS: ReadonlySet<string> = new Set([
  'business_unavailable',
  'no_workspace',
  'suspended',
  'business_suspended',
  'team_workspace_required',
  'own_workspace_required',
]);

/**
 * Why a SIGN-IN was refused with nothing to open in this app, when that is the
 * reason (api-doc/auth/workspaces.md § Errors):
 *   customer_only — the person's only account is a shopper one (a former team
 *                   member, O-24, or an ordinary shopper) → the website;
 *   other_app     — their workspaces are in another Wi-Mall app (the vendor
 *                   dashboard, the agent app), or a hint this build doesn't know.
 * Only for sign-in answers: the same code on a personal route means something else.
 */
export function signInRefusalOf(err: unknown): 'customer_only' | 'other_app' | undefined {
  if (!(err instanceof ApiError)) return undefined;
  const hint = workspaceHintOf(err);
  if (hint === undefined) return undefined;
  if (hint === 'customer_only') return 'customer_only';
  return NOT_ELSEWHERE_HINTS.has(hint) ? undefined : 'other_app';
}

/**
 * One app where the person DOES have a workspace, as a sign-in refusal names it
 * (`details.apps`, since 2026-12-24 — api-doc/auth/workspaces.md, D-3).
 *
 * `app` is `vendor` · `agent` · `customer` (the website) — or a value this build
 * doesn't know yet, kept so it can still be named generically. `url` is the
 * app's plain sign-in address (no code: the person signs in again there), or
 * `null` when the server has none configured — then name the app without a link.
 */
export interface ElsewhereApp {
  app: string;
  url: string | null;
}

/** Only an http(s) address is opened; anything else is treated as "no link". */
function safeAppUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:' ? value : null;
  } catch {
    return null;
  }
}

/**
 * The `details.apps` of a sign-in refusal (`other_app` / `customer_only`), in
 * the server's order — business apps first, the website last. Empty when the
 * refusal carries none (an older server), so the caller can fall back to the
 * generic link. The agency app is never listed by contract; dropped here anyway,
 * since a button that sends someone back to this screen would be a loop.
 */
export function elsewhereAppsOf(err: unknown): ElsewhereApp[] {
  if (!signInRefusalOf(err)) return [];
  const apps = ((err as ApiError).details as { apps?: unknown }).apps;
  if (!Array.isArray(apps)) return [];
  const seen = new Set<string>();
  const out: ElsewhereApp[] = [];
  for (const entry of apps) {
    if (!entry || typeof entry !== 'object') continue;
    const { app, url } = entry as { app?: unknown; url?: unknown };
    if (typeof app !== 'string' || !app || app === 'agency' || seen.has(app)) continue;
    seen.add(app);
    out.push({ app, url: safeAppUrl(url) });
  }
  return out;
}

/** True for a workspace refusal that ends the session it arrived on (see above). */
export function isSessionEndingWorkspaceRefusal(err: { code: string; details?: unknown }): boolean {
  const hint = workspaceHintOf(err);
  return hint !== undefined && SESSION_ENDING_WORKSPACE_HINTS.has(hint);
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /**
   * Raw `error.details` payload. Its shape varies by error code:
   * - global `VALIDATION_ERROR`: `{ fields: [{ path, message, code }] }`
   * - agency onboarding/profile: `[{ field, message }]`
   * - domain errors: an arbitrary context object.
   * Use {@link fieldErrors} / {@link firstFieldError} to read validation failures.
   *
   * **Absent on `internal` and `external_service`** — permanently, in every
   * environment. `requestId` is the only handle on those.
   */
  readonly details?: unknown;
  readonly requestId?: string;
  /**
   * The coarse kind of failure. Optional only defensively — the backend always
   * sends it now, but a client-minted error (a network abort, an unreachable
   * geo-tracker) has none.
   */
  readonly category?: ErrorCategory;
  /** How long to wait before retrying, from `Retry-After` or `details.retryAfterSeconds`. */
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
    category?: ErrorCategory,
    extra?: { retryAfterSeconds?: number },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.category = category;
    this.retryAfterSeconds = extra?.retryAfterSeconds;
  }

  /**
   * Normalizes both documented validation-error shapes into a flat
   * `{ fieldPath: message }` map for wiring into form fields.
   */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    const d = this.details as { fields?: unknown } | unknown[] | undefined;
    const arr: unknown[] | null = Array.isArray(d)
      ? d
      : d && typeof d === 'object' && Array.isArray((d as { fields?: unknown[] }).fields)
        ? (d as { fields: unknown[] }).fields
        : null;
    if (!arr) return out;
    for (const raw of arr) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as { field?: string; path?: string; message?: string };
      const key = entry.field ?? entry.path;
      if (key && entry.message) out[String(key)] = String(entry.message);
    }
    return out;
  }

  /** First field-level validation message, if any. */
  firstFieldError(): string | undefined {
    const values = Object.values(this.fieldErrors());
    return values.length > 0 ? values[0] : undefined;
  }

  get isUnauthorized() {
    return this.status === 401;
  }

  get isForbidden() {
    return this.status === 403;
  }

  get isValidation() {
    return this.status === 400;
  }

  get isConflict() {
    return this.status === 409;
  }

  get isServer() {
    return this.status >= 500;
  }

  /** 429. Respect {@link retryAfterSeconds}; never retry immediately. */
  get isRateLimited() {
    return this.status === 429 || this.code === 'RATE_LIMIT_EXCEEDED';
  }

  /**
   * An auth failure no refresh can fix — the credential predates a password
   * change, the account is suspended, or there is no refresh credential left to
   * present. Clear local state and sign in again; do not retry.
   * See {@link TERMINAL_AUTH_CODES}.
   */
  get isTerminalAuth() {
    return TERMINAL_AUTH_CODES.has(this.code);
  }

  /**
   * True when the server refused to explain — `internal` / `external_service`
   * carry a generic message and no `details` in every environment, so the
   * `requestId` is the only thing worth showing the user.
   */
  get isOpaque() {
    return this.category === 'internal' || this.category === 'external_service';
  }

  /** Returns true for concurrent modification (409 + specific error code). */
  get isConcurrentModification() {
    return this.status === 409 && this.code === 'DELIVERY_ONBOARDING_CONCURRENT_MODIFICATION';
  }

  /** Returns true for already-completed onboarding (409 + specific error code). */
  get isAlreadyCompleted() {
    return this.status === 409 && this.code === 'DELIVERY_ONBOARDING_ALREADY_COMPLETED';
  }
}
