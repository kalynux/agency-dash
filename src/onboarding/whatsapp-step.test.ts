/**
 * When onboarding asks for the WhatsApp number, whether "Later" is offered, and
 * what each refusal means. Pure rules only: no component is rendered.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type AgencyAuthSession } from '@/types/api';
import {
    forgetWhatsAppStepPostponed,
    initialWhatsAppStep,
    isPhoneStillRequired,
    isPhoneUnverifiedError,
    readSendRefusal,
    rememberWhatsAppStepPostponed,
    unmaskPhone,
    wasWhatsAppStepPostponed,
    whatsAppStepAfterRefusal,
    whatsAppStepFromStatus,
} from './whatsapp-step';

function session(
    entity: Partial<AgencyAuthSession['role_entity']> = {},
    userId = 'owner',
): AgencyAuthSession {
    return {
        user: { _id: userId, login_phone: '+237671234567', roles: ['agency'], status: 'active' },
        role: 'agency',
        role_entity: {
            _id: 'agency-1',
            user_id: 'owner',
            onboarding_step: 1,
            phone_verified: false,
            ...entity,
        },
    } as AgencyAuthSession;
}

describe('initialWhatsAppStep', () => {
    it.each([1, 2, 3, 4] as const)('asks the server on step %i with an unconfirmed number', (step) => {
        expect(initialWhatsAppStep(session({ onboarding_step: step }), false)).toEqual({ state: 'checking' });
    });

    it('asks when the session does not carry the flag', () => {
        expect(initialWhatsAppStep(session({ phone_verified: undefined }), false).state).toBe('checking');
    });

    it('never sends a finished onboarding back', () => {
        expect(initialWhatsAppStep(session({ onboarding_step: 0 }), false).state).toBe('clear');
    });

    it('spends no request on a confirmed number, after "Later", or when signed out', () => {
        expect(initialWhatsAppStep(session({ phone_verified: true }), false).state).toBe('clear');
        expect(initialWhatsAppStep(session(), true).state).toBe('clear');
        expect(initialWhatsAppStep(null, false).state).toBe('clear');
    });

    it('never asks a team member, whose code would confirm their own phone', () => {
        expect(initialWhatsAppStep(session({}, 'member'), false).state).toBe('clear');
    });
});

describe('whatsAppStepFromStatus', () => {
    it('skips the screen on an older server', () => {
        expect(whatsAppStepFromStatus(undefined).state).toBe('clear');
        expect(whatsAppStepFromStatus(null).state).toBe('clear');
    });

    it('shows it with "Later" while the server switch is off', () => {
        expect(whatsAppStepFromStatus({ required: false, verified: false })).toEqual({
            state: 'show',
            canPostpone: true,
        });
    });

    it('shows it without "Later" once the number is required', () => {
        expect(whatsAppStepFromStatus({ required: true, verified: false })).toEqual({
            state: 'show',
            canPostpone: false,
        });
    });

    it('has nothing to ask about a confirmed number', () => {
        expect(whatsAppStepFromStatus({ required: false, verified: true }).state).toBe('clear');
    });
});

describe('a refused onboarding step', () => {
    const refused = new ApiError(422, 'ONBOARDING_PHONE_UNVERIFIED', 'x');

    it('is recognised by its code alone', () => {
        expect(isPhoneUnverifiedError(refused)).toBe(true);
        expect(isPhoneUnverifiedError(new ApiError(422, 'VALIDATION_ERROR', 'x'))).toBe(false);
        expect(isPhoneUnverifiedError(new Error('x'))).toBe(false);
    });

    it('opens the screen for the owner, without "Later"', () => {
        expect(whatsAppStepAfterRefusal(session())).toEqual({ state: 'show', canPostpone: false });
    });

    it('stays an error for a team member, who cannot fix it', () => {
        expect(whatsAppStepAfterRefusal(session({}, 'member'))).toBeNull();
        expect(whatsAppStepAfterRefusal(null)).toBeNull();
    });
});

describe('isPhoneStillRequired', () => {
    it('holds the screen only while the server would still refuse', () => {
        expect(isPhoneStillRequired({ required: true, verified: false })).toBe(true);
        expect(isPhoneStillRequired({ required: false, verified: false })).toBe(false);
        expect(isPhoneStillRequired({ required: false, verified: true })).toBe(false);
        expect(isPhoneStillRequired(undefined)).toBe(false);
    });
});

describe('readSendRefusal', () => {
    const tooSoon = (retryAfterSeconds?: number) =>
        new ApiError(429, 'PHONE_VERIFICATION_RESEND_TOO_SOON', 'x', undefined, undefined, undefined, {
            retryAfterSeconds,
        });

    it("counts down the server's own wait, or 60 seconds without one", () => {
        expect(readSendRefusal(tooSoon(42), true)).toEqual({ kind: 'wait', seconds: 42, codeWaiting: true });
        expect(readSendRefusal(tooSoon(), true)).toMatchObject({ seconds: 60 });
    });

    it('does not claim a code is waiting once the number was corrected', () => {
        expect(readSendRefusal(tooSoon(42), false)).toMatchObject({ kind: 'wait', codeWaiting: false });
    });

    it('tells a failed delivery and a missing number apart from the rest', () => {
        const kind = (code: string) => readSendRefusal(new ApiError(422, code, 'x'), true).kind;
        expect(kind('PHONE_VERIFICATION_DELIVERY_FAILED')).toBe('delivery');
        expect(kind('PHONE_VERIFICATION_NO_TARGET')).toBe('noNumber');
        expect(kind('RATE_LIMITED')).toBe('other');
        expect(readSendRefusal(new TypeError('x'), true).kind).toBe('other');
    });
});

describe('unmaskPhone', () => {
    const masked = '+237•••••4567';

    it('finds the number the mask stands for', () => {
        expect(unmaskPhone(masked, [undefined, '+237671234567'])).toBe('+237671234567');
    });

    it('keeps the mask for a number the session does not hold', () => {
        expect(unmaskPhone(masked, ['+237671230000', null])).toBeNull();
        expect(unmaskPhone(null, ['+237671234567'])).toBeNull();
    });
});

describe('"Later"', () => {
    beforeEach(() => {
        const store = new Map<string, string>();
        vi.stubGlobal('sessionStorage', {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => void store.set(k, v),
            removeItem: (k: string) => void store.delete(k),
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('is remembered for this account only, until forgotten', () => {
        rememberWhatsAppStepPostponed(session());
        expect(wasWhatsAppStepPostponed(session())).toBe(true);
        expect(wasWhatsAppStepPostponed(session({ _id: 'agency-2' }))).toBe(false);
        forgetWhatsAppStepPostponed();
        expect(wasWhatsAppStepPostponed(session())).toBe(false);
    });

    it('survives blocked storage', () => {
        vi.stubGlobal('sessionStorage', undefined);
        expect(() => rememberWhatsAppStepPostponed(session())).not.toThrow();
        expect(wasWhatsAppStepPostponed(session())).toBe(false);
    });
});
