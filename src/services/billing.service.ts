import { api } from './api';
import { PAYMENT_PROVIDERS } from '@/types/billing.types';
import type {
  PaymentOptionsResponse,
  PaymentProviderOption,
  PricingPlan,
  CurrentPlanData,
  CreditPack,
  BillingSettings,
  TopupInitPayload,
  PlanPurchasePayload,
  PaymentInitResult,
  PaymentStatus,
  PaymentAuthorizeResult,
  TopupAuthorizeResponse,
  PlanPurchaseAuthorizeResponse,
  PlansResponse,
  CurrentPlanResponse,
  CreditBalanceResponse,
  CreditPacksResponse,
  TopupInitResponse,
  TopupVerifyResponse,
  PlanPurchaseInitResponse,
  PlanPurchaseVerifyResponse,
  BillingSettingsResponse,
} from '@/types/billing.types';

// Agency billing surface — same engine as the vendor's, under `/agency`.
// See api-doc/agency/billing.md.
const BASE = '/agency';

// Docs document `_id`, but the live API may return `id`. Normalize so the rest
// of the app can rely on `_id` being present.
function normalizeId<T extends { _id?: string; id?: string }>(item: T): T {
  return { ...item, _id: item._id ?? item.id ?? '' };
}

// ─── Plans ──────────────────────────────────────────────────────────────────────

/**
 * The plans an agency can buy today. `GET /agency/plans` returns ACTIVE plans
 * only; a row that still says `is_active: false` is dropped here as well, so a
 * tier that is defined but not on sale is never shown.
 */
export async function fetchPlans(): Promise<PricingPlan[]> {
  const res = await api.get<PlansResponse>(`${BASE}/plans`);
  return res.data.filter((plan) => plan.is_active !== false).map(normalizeId);
}

export async function fetchCurrentPlan(): Promise<CurrentPlanData> {
  const res = await api.get<CurrentPlanResponse>(`${BASE}/plan`);
  return res.data;
}

// Purchase/top-up/ledger histories live in the unified transactions feed —
// see transactions.service.ts (`GET /agency/transactions`).

// ─── Credit wallet ────────────────────────────────────────────────────────────

export async function fetchCreditBalance(): Promise<number> {
  const res = await api.get<CreditBalanceResponse>(`${BASE}/credits`);
  return res.data.balance;
}

export async function fetchCreditPacks(): Promise<CreditPack[]> {
  const res = await api.get<CreditPacksResponse>(`${BASE}/credits/packs`);
  return res.data;
}

// ─── Billing settings ───────────────────────────────────────────────────────────

export async function fetchBillingSettings(): Promise<BillingSettings> {
  const res = await api.get<BillingSettingsResponse>(`${BASE}/settings`);
  return res.data;
}

export async function updateBillingSettings(
  notifyDaysBeforeExpiry: number,
): Promise<BillingSettings> {
  const res = await api.patch<BillingSettingsResponse>(`${BASE}/settings`, {
    notifyDaysBeforeExpiry,
  });
  return res.data;
}

// ─── What can be paid with ──────────────────────────────────────────────────────
//
// `GET /payments/options` — public, `no-store`, standard envelope. Called every
// time the payment dialog opens: an administrator can switch a provider off, or
// move to another aggregator, at any moment and with no release. An empty list
// is a valid answer (online payment is off), not an error.
// See api-doc/payments/routing.md § `GET /api/payments/options`.

export async function fetchPaymentOptions(): Promise<PaymentProviderOption[]> {
  const res = await api.get<PaymentOptionsResponse>('/payments/options');
  return (res.data?.providers ?? []).filter(
    (o) =>
      // A provider this build has no screen for is left out rather than offered
      // half-working; the server keeps the catalogue order, so the filter does too.
      PAYMENT_PROVIDERS.includes(o.provider) &&
      // The server promises a CARD entry always carries its key; without one
      // there is no card form to mount, so it would not be payable here.
      (o.kind !== 'CARD' || !!o.publishableKey),
  );
}

// ─── Payment flows ──────────────────────────────────────────────────────────────
// Both top-up and plan purchase share an identical initiate→poll-verify lifecycle.
// These wrappers normalize the two endpoints to a single { id, status, instructions }
// shape so PaymentDialog can drive either without knowing which it is. Each takes
// `{ provider, channel }` and never a `gateway`: the aggregator is the server's call.

export async function initiateTopup(payload: TopupInitPayload): Promise<PaymentInitResult> {
  const res = await api.post<TopupInitResponse>(`${BASE}/credits/topups`, payload);
  const topup = normalizeId(res.data.topup);
  return { id: topup._id, status: topup.status, instructions: res.data.instructions };
}

export async function verifyTopup(id: string): Promise<{ status: PaymentStatus }> {
  const res = await api.post<TopupVerifyResponse>(`${BASE}/credits/topups/${id}/verify`);
  return { status: res.data.status };
}

export async function initiatePlanPurchase(
  planId: string,
  payload: PlanPurchasePayload,
): Promise<PaymentInitResult> {
  const res = await api.post<PlanPurchaseInitResponse>(`${BASE}/plans/${planId}/purchase`, payload);
  const purchase = normalizeId(res.data.purchase);
  return { id: purchase._id, status: purchase.status, instructions: res.data.instructions };
}

export async function verifyPlanPurchase(id: string): Promise<{ status: PaymentStatus }> {
  const res = await api.post<PlanPurchaseVerifyResponse>(`${BASE}/plan-purchases/${id}/verify`);
  return { status: res.data.purchase.status };
}

// ─── One-time code ──────────────────────────────────────────────────────────────
//
// Relay the SMS code for a payment that answered `instructions.requiresOtp`.
// Owner-scoped and authenticated, sitting beside the `/verify` above — NOT
// `POST /payments/:transactionId/authorize`, which serves order/cart/booking
// payments, is unauthenticated because a payment link is shareable, and knows
// only `PaymentTransaction` rows that a billing purchase never creates.
//
// ⚠ A `200` here does **not** mean paid, and `status` stays `pending` on purpose:
// the code only releases the operator's prompt. The buyer still confirms on the
// handset, and the gateway callback or the `/verify` poll settles it — so a
// caller carries straight on into the polling loop.
// See api-doc/agency/billing.md.

export async function authorizeTopup(
  id: string,
  code: string,
): Promise<PaymentAuthorizeResult> {
  const res = await api.post<TopupAuthorizeResponse>(
    `${BASE}/credits/topups/${id}/authorize`,
    { code },
  );
  return { status: res.data.topup.status, instructions: res.data.instructions };
}

export async function authorizePlanPurchase(
  id: string,
  code: string,
): Promise<PaymentAuthorizeResult> {
  const res = await api.post<PlanPurchaseAuthorizeResponse>(
    `${BASE}/plan-purchases/${id}/authorize`,
    { code },
  );
  return { status: res.data.purchase.status, instructions: res.data.instructions };
}
