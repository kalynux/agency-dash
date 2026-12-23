// ─── Agency Billing — types (pricing plans, credit wallet, top-ups, settings) ───
// Mirrors api-doc/agency/billing.md. The agency billing engine is the SAME engine
// as the vendor's — identical endpoints/shapes — only the plan *limit* differs:
// agencies are capped on UNTERMINATED SHIPMENTS (a soft cap), not products/storage.

// ─── Enums ──────────────────────────────────────────────────────────────────────

/**
 * What the agency pays *with* — the value sent as `provider` on every charge.
 *
 * Never the company that moves the money: the server picks that aggregator at
 * runtime and an administrator can switch it with no release, so this dashboard
 * never names, chooses or branches on one. Which providers can be paid with
 * right now comes from `GET /payments/options`, not from this union.
 * See api-doc/payments/routing.md.
 */
export type PaymentProvider = 'MTN' | 'ORANGE' | 'MOOV' | 'CARD';
/** The catalogue in the server's own order — the order `/options` lists them in. */
export const PAYMENT_PROVIDERS: readonly PaymentProvider[] = ['MTN', 'ORANGE', 'MOOV', 'CARD'];
/** The mobile-money subset of {@link PaymentProvider} — a phone wallet's network. */
export type PhoneOperator = Exclude<PaymentProvider, 'CARD'>;
/**
 * Status of a top-up / plan purchase (the payment lifecycle). `reversed` is a
 * post-payment terminal state: the card charge was disputed/refunded and the
 * backend unwound the purchase (plan dropped to `agency_free` / credits clawed back).
 */
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'reversed';

export type SubscriberPlanStatus = 'active' | 'pending_activation' | 'expired' | 'cancelled';

/**
 * The billing engine is owner-scoped (shared by vendor/agency/agent). Records carry
 * `owner_type` + `owner_id`. This dashboard only ever sees `agency`, but the field
 * is typed to the full set for accuracy.
 */
export type PlanOwnerType = 'vendor' | 'agency' | 'agent';

// ─── Core entities ────────────────────────────────────────────────────────────

export interface PricingPlan {
  _id: string;
  role: string;
  code: string;
  name: string;
  price: number;
  currency: string;
  /** `null` = never expires (free tier). */
  term_days: number | null;
  credit_allowance: number;
  /** The agency plan's soft cap on shipments not yet in a terminal state; `null` = unlimited. */
  max_unterminated_shipments: number | null;
  /** Always `true` today; reserved for a future free-tier restriction. Read it, don't gate on it. */
  live_tracking_enabled: boolean;
  /**
   * Media storage cap in bytes (api-doc/agency/storage.md). `null` = uncapped.
   * NB: api-doc/agency/billing.md still describes this as vendor-only, but the
   * storage docs give agency plans real caps — so treat it as possibly-set and
   * always read *live* usage/limit from `GET /files/storage`, never from here.
   */
  max_storage_bytes?: number | null;
  /**
   * Team accounts: staff seats the owner may fill — members plus pending
   * invitations, the owner not counted. ⚠ `0` means NO staff, and it is never
   * null (there is no "unlimited"). Optional only for a backend that predates it.
   * See api-doc/agency/team.md § Seats.
   */
  max_team_members?: number;
  // Vendor-only fields — always `null` for agency plans. Kept optional for tolerance.
  max_active_products?: number | null;
  commission_percent?: number | null;
  is_active?: boolean;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
}

/**
 * A plan assignment (the owner-scoped record formerly called `VendorPlan`). The
 * response key is `subscriberPlan` and it carries `owner_type`/`owner_id`.
 * See api-doc/agency/billing.md.
 */
export interface SubscriberPlan {
  _id: string;
  owner_type?: PlanOwnerType;
  owner_id?: string;
  plan_id?: string;
  plan_code: string;
  status: SubscriberPlanStatus;
  /** `null` while still `pending_activation`. */
  started_at: string | null;
  /** `null` for the never-expiring free plan. */
  expires_at: string | null;
  assigned_by?: string | null;
  payment_reference?: string | null;
  allowance_granted?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** One side of the current-plan response: the resolved catalog plan + the assignment record. */
export interface SubscriberPlanSlot {
  plan: PricingPlan;
  subscriberPlan: SubscriberPlan;
}

/** The active plan's resolved limits (`GET /agency/plan` → `entitlements`). */
export interface PlanEntitlements {
  planCode: string;
  maxUnterminatedShipments: number | null;
  liveTrackingEnabled: boolean;
}

/**
 * Live shipment usage against the soft cap (`GET /agency/plan` → `shipments`).
 * `currentUnterminated` counts shipments in any non-terminal state; `remaining` is
 * clamped at 0. Both `maxUnterminatedShipments` and `remaining` are `null` when the
 * plan is unlimited.
 */
export interface ShipmentUsage {
  maxUnterminatedShipments: number | null;
  currentUnterminated: number;
  remaining: number | null;
}

export interface CurrentPlanData {
  active: SubscriberPlanSlot;
  /** `null` when nothing is queued. */
  pending: SubscriberPlanSlot | null;
  /** The active plan's resolved limits. */
  entitlements?: PlanEntitlements;
  /** Usage for the shipment meter. */
  shipments?: ShipmentUsage;
}

export interface CreditPack {
  code: string;
  credits: number;
  price: number;
  currency: string;
}

export interface CreditTopup {
  _id: string;
  owner_type?: PlanOwnerType;
  owner_id?: string;
  pack_code: string;
  credits: number;
  price: number;
  currency: string;
  status: PaymentStatus;
  /**
   * Which aggregator carried the money — a label, never a branch. A plain
   * `string` because new aggregators appear on rows with no warning.
   */
  gateway: string;
  /** What it was paid with. `null` on rows written before 2026-09-30. */
  provider?: PaymentProvider | null;
  gateway_ref?: string | null;
  payment_transaction_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanPurchase {
  _id: string;
  owner_type?: PlanOwnerType;
  owner_id?: string;
  plan_id?: string;
  plan_code: string;
  price: number;
  currency: string;
  status: PaymentStatus;
  /** Informational, as on {@link CreditTopup}. */
  gateway: string;
  /** What it was paid with. `null` on rows written before 2026-09-30. */
  provider?: PaymentProvider | null;
  gateway_ref?: string | null;
  /** The `SubscriberPlan` created once the purchase is applied (null until `paid`). */
  subscriber_plan_id?: string | null;
  created_at: string;
  updated_at: string;
}

// ─── What can be paid with: `GET /payments/options` ─────────────────────────────

export type PaymentOptionKind = 'MOBILE_MONEY' | 'CARD';
/**
 * Which screen to *prepare* — a hint, never a promise. The initiate response's
 * `instructions` decide what actually happens, because an administrator can
 * switch aggregators between the two calls.
 */
export type PaymentOptionFlow = 'PUSH' | 'OTP' | 'CARD_ELEMENT' | 'REDIRECT';

export interface PaymentProviderOption {
  provider: PaymentProvider;
  kind: PaymentOptionKind;
  flow: PaymentOptionFlow;
  /** The `channel` fields the charge requires (`['phoneNumber']`, or `[]` for a card). */
  fields: string[];
  /** `true` exactly when `flow` is `OTP`: warn that an SMS code may follow. */
  mayRequireOtp: boolean;
  /**
   * The amounts this route accepts, in XAF; absent means no known limit. Outside
   * them the charge is refused `422 PAYMENT_AMOUNT_OUT_OF_RANGE` before anything
   * is written. Depends on the active aggregator, so it is never hard-coded here.
   */
  limits?: PaymentOptionLimits;
  /** Only on a `CARD` entry: the Stripe publishable key to load Stripe.js with. */
  publishableKey?: string;
}

export interface PaymentOptionLimits {
  min: number;
  max: number;
}

/** Standard envelope — unlike the flat order-payment routes. */
export interface PaymentOptionsResponse {
  success: boolean;
  data: { providers: PaymentProviderOption[] };
}

// ─── Payment channel + instructions ─────────────────────────────────────────────

/**
 * The `channel` of a charge: the fields `/options` listed, plus optional
 * identification. `phoneOperator` is gone — the provider *is* the operator —
 * and `cardToken` was never sent: cards are confirmed client-side with the
 * returned `clientSecret`.
 */
export interface PaymentChannel {
  /** E.164. */
  phoneNumber?: string;
  customerEmail?: string;
  customerName?: string;
}

/**
 * What to do next, read by what it *contains* — never by which aggregator
 * answered. See api-doc/FRONTEND-CHANGELOG-payment-providers.md § 3.
 */
export interface PaymentInstructions {
  /**
   * What to dial. Usually the fallback for a prompt that did not appear, but when
   * {@link payeeName} is present it can be the only way to start: some routes
   * raise no prompt at all, and nothing happens until the payer dials.
   */
  ussdCode?: string;
  /**
   * The merchant name the payer will see on their phone, when it is not Wi-Mall.
   * Present means the instruction becomes the main thing on the waiting screen,
   * because a payer who was not warned may refuse a name they do not know. Always
   * read from here: another aggregator sends a different name, or none. See
   * api-doc/FRONTEND-CHANGELOG-novasend-moon-sarl.md.
   */
  payeeName?: string;
  /**
   * The operator texted a one-time code and nothing moves until it is relayed.
   * There is no `ussdCode` on this branch — showing "dial the code" here prompts
   * for something that never arrives, and polling alone just times out. Honour
   * it whatever `/options` said: the charge follows the aggregator active at
   * `initiate`, not the one active when the dialog opened.
   *
   * For **billing** the code goes to the owner-scoped route beside `/verify`
   * (`POST /agency/{credits/topups,plan-purchases}/:id/authorize`), *not* to
   * `POST /payments/:transactionId/authorize` — that one serves order/cart/
   * booking payments and knows only `PaymentTransaction` rows, which a billing
   * purchase never creates. See api-doc/agency/billing.md.
   */
  requiresOtp?: boolean;
  expiresAt?: string;
  // Card — charged in USD while the catalog price stays XAF.
  /** PaymentIntent client secret — bind the Payment Element + confirm the card with it. */
  clientSecret?: string;
  /** Exact amount the card will be charged (in `chargedCurrency`). */
  chargedAmount?: number;
  /** Presentment currency for the charge (always `usd` today). */
  chargedCurrency?: string;
  /** Open this page to finish paying, then keep polling. Reserved; unused today. */
  redirectUrl?: string;
  /** Human-readable instruction line. */
  message?: string;
}

// ─── Write payloads ─────────────────────────────────────────────────────────────
// No `gateway`: the server ignores it and picks the aggregator itself.

export interface TopupInitPayload {
  packCode: string;
  provider: PaymentProvider;
  channel?: PaymentChannel;
}

export interface PlanPurchasePayload {
  provider: PaymentProvider;
  channel?: PaymentChannel;
}

// ─── Charge refusals (all raised before anything is written) ──────────────────────

/** `422 PAYMENT_PROVIDER_PHONE_MISMATCH` — the number's prefix is another network. */
export interface ProviderPhoneMismatchDetails {
  provider: PaymentProvider;
  /** The network the number's prefix belongs to. */
  detected: PhoneOperator;
  spent: false;
}

/** `422 PAYMENT_PROVIDER_UNAVAILABLE` — switched off after the dialog loaded. */
export interface ProviderUnavailableDetails {
  provider: PaymentProvider;
  /** The fresh list. Empty means online payment is now off. */
  offered: PaymentProvider[];
}

// ─── Settings ───────────────────────────────────────────────────────────────────

export interface BillingSettings {
  notifyDaysBeforeExpiry: number;
}

// ─── Response envelopes ─────────────────────────────────────────────────────────

export interface PlansResponse {
  success: boolean;
  data: PricingPlan[];
}
export interface CurrentPlanResponse {
  success: boolean;
  data: CurrentPlanData;
}
export interface CreditBalanceResponse {
  success: boolean;
  data: { balance: number };
}
export interface CreditPacksResponse {
  success: boolean;
  data: CreditPack[];
}
export interface TopupInitResponse {
  success: boolean;
  /** The provider this attempt is charged on — the stored one on a reused live attempt. */
  data: { topup: CreditTopup; instructions: PaymentInstructions | null; provider?: PaymentProvider | null };
  message?: string;
}
export interface TopupVerifyResponse {
  success: boolean;
  data: CreditTopup;
}
export interface PlanPurchaseInitResponse {
  success: boolean;
  data: { purchase: PlanPurchase; instructions: PaymentInstructions | null; provider?: PaymentProvider | null };
  message?: string;
}
export interface PlanPurchaseVerifyResponse {
  success: boolean;
  data: { purchase: PlanPurchase; subscriberPlan: SubscriberPlan | null };
}
export interface BillingSettingsResponse {
  success: boolean;
  data: BillingSettings;
  message?: string;
}

/**
 * `POST /agency/credits/topups/:id/authorize` — relay the Orange Money SMS code.
 *
 * Owner-scoped and authenticated, beside the `/verify` this dashboard already
 * polls. Deliberately **not** `POST /payments/:transactionId/authorize`: that one
 * is for order/cart/booking payments, is unauthenticated because a payment link
 * is shareable, and only knows `PaymentTransaction` rows — which a billing
 * purchase never creates. See api-doc/agency/billing.md.
 */
export interface TopupAuthorizeResponse {
  success: boolean;
  data: { topup: CreditTopup; instructions: PaymentInstructions | null };
  message?: string;
}

/** `POST /agency/plan-purchases/:id/authorize`. Identical, on the purchase row. */
export interface PlanPurchaseAuthorizeResponse {
  success: boolean;
  data: { purchase: PlanPurchase; instructions: PaymentInstructions | null };
  message?: string;
}

// ─── Shared payment-flow shape (used by PaymentDialog) ──────────────────────────

/** Normalised result of initiating either billing payment (top-up or plan purchase). */
export interface PaymentInitResult {
  id: string;
  status: PaymentStatus;
  instructions: PaymentInstructions | null;
}

/**
 * Normalised result of relaying a one-time code.
 *
 * No `id` — the caller authorised a payment it already holds the id for. The
 * `instructions` are re-read because this is where the USSD code for the second
 * step arrives; `initiate` had none on the OTP branch.
 */
export interface PaymentAuthorizeResult {
  status: PaymentStatus;
  instructions: PaymentInstructions | null;
}
