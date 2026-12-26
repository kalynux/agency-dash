/**
 * The rules of "Confirm your WhatsApp number", the first part of onboarding.
 * See api-doc/agency/FRONTEND-CHANGELOG-onboarding-whatsapp.md.
 *
 * Pure, apart from the session-storage note at the bottom, so every case is
 * tested in `whatsapp-step.test.ts`. The screen is `steps/ConfirmWhatsApp.tsx`
 * and the state lives in `store/onboarding.store.tsx`.
 *
 * It has no step number: `onboarding_step` still runs 1–4, and this comes
 * before whichever of them is current.
 */
import { ApiError, type AgencyAuthSession, type OnboardingPhoneStatus } from '@/types/api';
import {
    PHONE_VERIFICATION_DELIVERY_FAILED,
    PHONE_VERIFICATION_NO_TARGET,
    PHONE_VERIFICATION_RESEND_TOO_SOON,
} from '@/types/phone-verification.types';

export type WhatsAppStep =
    /** The number may need confirming; the server is being asked. */
    | { state: 'checking' }
    /** Show the screen, with a "Later" button or without one. */
    | { state: 'show'; canPostpone: boolean }
    /** Nothing to ask. */
    | { state: 'clear' };

export const WHATSAPP_STEP_CLEAR: WhatsAppStep = { state: 'clear' };

/** `error.code` of an onboarding step refused for want of the number. */
const UNVERIFIED_CODE = 'ONBOARDING_PHONE_UNVERIFIED';

/**
 * Whether this session is a team member's. Their `role_entity` is the BUSINESS,
 * whose `user_id` is the owner, while `user` is the person signed in.
 *
 * ⚠ **A team member is never asked.** The code goes to the number of whoever is
 * signed in, so they would confirm their own phone and the agency would stay
 * unconfirmed.
 */
function isStaffSession(session: AgencyAuthSession): boolean {
    const owner = session.role_entity.user_id;
    const person = session.user?._id;
    return !!owner && !!person && String(owner) !== String(person);
}

/** Where a session starts, before the server has said anything. */
export function initialWhatsAppStep(
    session: AgencyAuthSession | null,
    postponed: boolean,
): WhatsAppStep {
    if (!session || postponed || isStaffSession(session)) return WHATSAPP_STEP_CLEAR;
    const { onboarding_step, phone_verified } = session.role_entity;
    // `phone_verified` is the flag the server decides on, so a confirmed number
    // costs no request. A finished onboarding is never sent back.
    if (onboarding_step === 0 || phone_verified === true) return WHATSAPP_STEP_CLEAR;
    return { state: 'checking' };
}

/**
 * What the status answer means. A missing block is an older server: skip.
 * `verified: false` shows the screen whatever `required` says, so it works
 * before the server's switch is on; `required` only takes "Later" away.
 */
export function whatsAppStepFromStatus(
    status: OnboardingPhoneStatus | null | undefined,
): WhatsAppStep {
    if (!status || status.verified !== false) return WHATSAPP_STEP_CLEAR;
    return { state: 'show', canPostpone: status.required !== true };
}

/**
 * Where an `ONBOARDING_PHONE_UNVERIFIED` refusal leads, or `null` when this
 * session cannot fix it (a team member) and the refusal should be shown instead.
 */
export function whatsAppStepAfterRefusal(session: AgencyAuthSession | null): WhatsAppStep | null {
    if (!session || isStaffSession(session)) return null;
    return { state: 'show', canPostpone: false };
}

/** The server still refuses to go on without the number. */
export function isPhoneStillRequired(status: OnboardingPhoneStatus | null | undefined): boolean {
    return status?.verified === false && status.required === true;
}

export function isPhoneUnverifiedError(err: unknown): boolean {
    return err instanceof ApiError && err.code === UNVERIFIED_CODE;
}

// ─── The screen's own decisions ───────────────────────────────────────────────

/** The server's default wait. Its own `retryAfterSeconds` always wins. */
export const RESEND_COOLDOWN_SECONDS = 60;

export type SendRefusal =
    /** WhatsApp refused every route. No wait was started: offer the button again. */
    | { kind: 'delivery' }
    /** Too soon. `codeWaiting`: the code already sent went to the number on screen. */
    | { kind: 'wait'; seconds: number; codeWaiting: boolean }
    /** The account has no number at all: ask for one. */
    | { kind: 'noNumber' }
    | { kind: 'other' };

/**
 * What a refused "Send code" means.
 *
 * ⚠ The wait belongs to the ACCOUNT, not to the number. Correct a wrong number
 * inside it and the send is refused while the live code is still on its way to
 * the OLD one, so the screen must count down, never claim a code was sent.
 */
export function readSendRefusal(err: unknown, codeMatchesNumber: boolean): SendRefusal {
    if (!(err instanceof ApiError)) return { kind: 'other' };
    switch (err.code) {
        case PHONE_VERIFICATION_DELIVERY_FAILED:
            return { kind: 'delivery' };
        case PHONE_VERIFICATION_RESEND_TOO_SOON:
            return {
                kind: 'wait',
                seconds: err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS,
                codeWaiting: codeMatchesNumber,
            };
        case PHONE_VERIFICATION_NO_TARGET:
            return { kind: 'noNumber' };
        default:
            return { kind: 'other' };
    }
}

/**
 * The full number behind the server's masked one, when this session holds it: a
 * typo hides behind `+237•••••3456`. Matched rather than assumed, because the
 * masked number may be a pending change the session knows nothing about.
 */
export function unmaskPhone(
    masked: string | null,
    known: (string | null | undefined)[],
): string | null {
    if (!masked) return null;
    return (
        known.find(
            (phone) =>
                !!phone &&
                phone.length > 8 &&
                phone.length === masked.length &&
                phone.slice(0, 4) === masked.slice(0, 4) &&
                phone.slice(-4) === masked.slice(-4),
        ) ?? null
    );
}

// ─── "Later" ──────────────────────────────────────────────────────────────────
// Remembered per account until the tab or the app is closed: a reload does not
// ask again, the next launch does.

const LATER_KEY = 'wi-agency:confirm-whatsapp-later';

export function wasWhatsAppStepPostponed(session: AgencyAuthSession | null): boolean {
    try {
        return !!session && sessionStorage.getItem(LATER_KEY) === session.role_entity._id;
    } catch {
        return false; // storage blocked: asked again after a reload
    }
}

export function rememberWhatsAppStepPostponed(session: AgencyAuthSession | null): void {
    try {
        if (session) sessionStorage.setItem(LATER_KEY, session.role_entity._id);
    } catch {
        // storage blocked: asked again after a reload
    }
}

export function forgetWhatsAppStepPostponed(): void {
    try {
        sessionStorage.removeItem(LATER_KEY);
    } catch {
        // storage blocked: nothing was remembered
    }
}
