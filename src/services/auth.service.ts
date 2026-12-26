import { api, replaceCredential } from './api';
import { authStrategy } from '@/platform/auth/strategy';
import { startRefreshScheduler, stopRefreshScheduler } from '@/platform/auth/refreshScheduler';
import { unregisterPushDevice } from '@/lib/pushDevice';
import type { LanguageCode } from '@/i18n/config';
import { ApiError, type AgencyAuthResponse, type AuthMeAgencyResponse } from '@/types/api';
import type {
    SignInResult,
    SignInWireBody,
    TeamContext,
    WorkspaceId,
    WorkspaceList,
    WorkspaceSession,
} from '@/types/workspace.types';

/**
 * Which app this is, on every login / switch / workspace list (owner decision
 * O-4): the server lists only agency workspaces, signs in only to those, and
 * hands anything else off to its own app. See api-doc/auth/workspaces.md
 * § Per-app lists.
 */
export const WORKSPACE_APP = 'agency';

/**
 * The workspace this device's session acts in, as the last session-bearing
 * answer named it. Used to put a bearer client back in the SAME workspace when
 * it has to sign in again after its own password change — without it a person
 * with two agency seats would get the picker in the middle of Security settings.
 */
let currentWorkspaceId: WorkspaceId | null = null;

/** Remember the workspace a session answer or the team context named. */
export function rememberWorkspace(id: WorkspaceId | null | undefined): void {
    if (id) currentWorkspaceId = id;
}

interface SignInEnvelope {
    success: boolean;
    data: SignInWireBody & Partial<WorkspaceSession>;
}

/**
 * Read one of the three sign-in answers. The signed-in body has NO `step`
 * (except the O-24 shopper answer, `step: "signed_in"`, which the website gets);
 * the other two carry no cookie and no tokens, so nothing is captured for them.
 */
async function readSignIn(res: SignInEnvelope): Promise<SignInResult> {
    const d = res.data ?? ({} as SignInEnvelope['data']);
    if (d.step === 'choose_workspace' && d.ticket && Array.isArray(d.workspaces)) {
        return {
            step: 'choose_workspace',
            ticket: d.ticket,
            ticketExpiresIn: d.ticketExpiresIn ?? 300,
            workspaces: d.workspaces,
        };
    }
    if (d.handoff) {
        // `switch-workspace` without `app` answers `{ handoff }` with no step; we
        // always send `app`, but reading the field rather than the step costs
        // nothing and survives either shape.
        return { step: 'handoff', handoff: d.handoff };
    }
    const captured = await captureSession(res as unknown as AgencyAuthResponse);
    const session = captured.data as WorkspaceSession;
    rememberWorkspace(session.workspaceId);
    return { step: 'signed_in', session };
}

/**
 * Every endpoint whose path differs between the cookie and bearer transports is
 * read off `authStrategy.paths`, so one implementation serves both. The rest of
 * this file (`forgot-password`, `reset-password`, `/me/password`,
 * `send-email-verification`) lives in the base namespace and is identical either
 * way. See CAPACITOR-PLAN.md → P1.7.
 */

/** `identifier` is a phone in E.164 **or** an email — the server picks by the `@`. */
export interface AgencyLoginInput {
    identifier: string;
    password: string;
    /**
     * Enter this workspace directly instead of being offered the picker. Only
     * ever an id the API returned — never built here.
     */
    workspaceId?: WorkspaceId;
}

export interface AgencyRegisterInput {
    /** E.164. The account's unique key; validated against the country's plan client-side. */
    phone: string;
    /** The person, min 2 chars. Lands on the role profile as its display name. */
    name: string;
    /** The business. Seeds `Magazin.name` on a separate document — 2–100 enforced client-side. */
    agency_name: string;
    /** Min 6 — registration's rule, which is looser than password reset's. */
    password: string;
    /** Optional for agencies; required for vendors only. */
    email?: string;
    /**
     * Terms of Service / Privacy Policy consent. Typed as the literal `true`:
     * the server rejects a missing or false value with a `VALIDATION_ERROR` on
     * `terms_accepted`, so there is nothing else worth sending.
     */
    terms_accepted: true;
    /** From `?ref=` or typed. A bad one is ignored by the server, never refused. */
    referral_code?: string;
    /**
     * The language on screen; the profile starts in it. The short code only: the
     * server ignores `fr-FR` without an error and starts the account in English.
     */
    preferred_language: LanguageCode;
}

/**
 * Take the tokens off any response that carried them, then confirm we actually
 * hold a session.
 *
 * The confirmation is not paranoia about the happy path: on the bearer transport
 * the ONLY thing that makes a 200 a signed-in state is the `tokens` envelope, so
 * a response that omitted it would otherwise produce a "successful" login into an
 * app that behaves as signed-out — a bug that shows up one screen later, far from
 * its cause. On cookies `canAttemptSession()` is always true, so this is inert.
 */
async function captureSession(res: AgencyAuthResponse): Promise<AgencyAuthResponse> {
    await authStrategy.captureTokens(res.data?.tokens);
    if (!(await authStrategy.canAttemptSession())) {
        // Client-minted: no server said this. The status was a success.
        throw new ApiError(
            500,
            'AUTH_NO_SESSION',
            'Signed in, but the server returned no session tokens.',
        );
    }
    // The one place a new access-token deadline ever comes into existence —
    // login, register and auth-me all funnel through here — so it is also the
    // only place the proactive refresh timer needs re-arming (P2.5). Idempotent,
    // and inert on cookies, where there is no expiry to schedule against.
    startRefreshScheduler();
    return res;
}

export const authService = {
    /**
     * Sign in to the agency app. Sends `app: "agency"` and no `role` (team
     * accounts, O-4): `role` is legacy, and with it an owner who also holds a
     * staff seat in another agency would be signed straight into their own
     * profile, never offered the seat.
     *
     * Three answers ({@link SignInResult}):
     *   - `signed_in` — exactly as before; one agency workspace;
     *   - `choose_workspace` — several agency workspaces: show the picker, then
     *     {@link redeemTicket} (5 minutes, once — any refusal means sign in again);
     *   - `handoff` — the named workspace lives in another app.
     *
     * Refusals worth knowing: `403 AUTH_WORKSPACE_UNAVAILABLE` with
     * `details.hint` — `customer_only` (a shopper account only: a former staff
     * member, O-24, or an ordinary shopper), `other_app` (the workspaces are in
     * another Wi-Mall app), `business_unavailable` (the owner is suspended, O-26),
     * `suspended`, `no_workspace`. See `signInRefusalOf`. Login no longer answers
     * `400 AUTH_ROLE_REQUIRED`.
     *
     * Rate limit: the credential bucket, 20/min/IP. Disable submit while in
     * flight and surface `Retry-After` on 429 — a 429 here is NOT a sign-out
     * (see api.ts → classifyAuthError).
     *
     * Route on `role_entity.onboarding_step`: `0` → `/dashboard`, anything
     * else → `/onboarding`.
     */
    login(input: AgencyLoginInput): Promise<SignInResult> {
        return api
            .post<SignInEnvelope>(authStrategy.paths.login, {
                identifier: input.identifier,
                password: input.password,
                app: WORKSPACE_APP,
                ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
            })
            .then(readSignIn);
    },

    /**
     * Team invitation, on the phone app only: a session on ANY of the person's
     * workspaces — just enough to `accept`, after which `switchWorkspace` moves
     * to the new seat. Sent WITHOUT `app`: an invitee has no agency workspace
     * yet, so `app: "agency"` would refuse them (`customer_only` / `other_app` / `no_workspace`).
     * The browser signs in on the main site instead (see TeamInvitation).
     */
    async signInToAccept(input: { identifier: string; password: string }): Promise<void> {
        const first = await api
            .post<SignInEnvelope>(authStrategy.paths.login, {
                identifier: input.identifier,
                password: input.password,
            })
            .then(readSignIn);
        if (first.step === 'signed_in') return;
        if (first.step === 'choose_workspace') {
            const pick = first.workspaces.find((w) => w.available);
            if (pick) {
                const entered = await this.redeemTicket(first.ticket, pick.id);
                if (entered.step === 'signed_in') return;
            }
        }
        throw new ApiError(403, 'AUTH_WORKSPACE_UNAVAILABLE', 'No workspace to accept the invitation from', {
            hint: 'no_workspace',
        });
    },

    /**
     * `POST …/workspace { ticket, workspaceId }` — enter the workspace picked from
     * a `choose_workspace` answer (or from an invitation's `register`). The ticket
     * is spent by the attempt whatever the outcome; on any refusal, sign in again.
     * A workspace of another app answers `handoff`.
     */
    redeemTicket(ticket: string, workspaceId: WorkspaceId): Promise<SignInResult> {
        return api
            .post<SignInEnvelope>(authStrategy.paths.workspace, { ticket, workspaceId })
            .then(readSignIn);
    },

    /**
     * `POST …/switch-workspace` — from a live session. An agency workspace
     * answers a NEW session (cookies replaced / tokens returned — one workspace
     * per browser); anything else answers `handoff` and leaves the current
     * session as it is. Never resets the 90-day sign-in cap.
     */
    switchWorkspace(workspaceId: WorkspaceId): Promise<SignInResult> {
        return api
            .post<SignInEnvelope>(authStrategy.paths.switchWorkspace, {
                workspaceId,
                app: WORKSPACE_APP,
            })
            .then(readSignIn);
    },

    /**
     * `POST …/handoff/redeem { code }` — the `/auth/handoff?code=…` page. The code
     * lasts 60 seconds and works once; `401 AUTH_HANDOFF_CODE_INVALID` otherwise.
     */
    redeemHandoff(code: string): Promise<SignInResult> {
        return api
            .post<SignInEnvelope>(authStrategy.paths.handoffRedeem, { code })
            .then(readSignIn);
    },

    /** `GET /api/me/workspaces?app=agency` — the header switcher's list. */
    async listWorkspaces(): Promise<WorkspaceList> {
        const res = await api.get<{ success: boolean; data: WorkspaceList }>(
            `/me/workspaces?app=${WORKSPACE_APP}`,
        );
        return res.data;
    },

    /**
     * `GET /api/me/team-context` — what this session may do. Readable in a
     * `readonly` maintenance window.
     */
    async getTeamContext(): Promise<TeamContext> {
        const res = await api.get<{ success: boolean; data: TeamContext }>('/me/team-context');
        rememberWorkspace(res.data?.workspaceId);
        return res.data;
    },

    /**
     * Create an agency account. Answers 201 with the same envelope as login.
     *
     * A fresh agency comes back at `onboarding_step: 1` (logistics), so this
     * flows straight into the existing onboarding subsystem. Phone/WhatsApp
     * verification is NOT part of registration — onboarding opens with it
     * (`onboarding/steps/ConfirmWhatsApp.tsx`).
     *
     * `role` is fixed: `RegisterSchema` defaults it to `'vendor'`, so omitting it
     * would silently register the wrong kind of account.
     */
    register(input: AgencyRegisterInput): Promise<AgencyAuthResponse> {
        return api
            .post<AgencyAuthResponse>(authStrategy.paths.register, {
                phone: input.phone,
                name: input.name,
                agency_name: input.agency_name,
                password: input.password,
                // Dropped by JSON.stringify when undefined, which is what the
                // optional-email schema expects — not an empty string.
                email: input.email || undefined,
                role: 'agency',
                terms_accepted: input.terms_accepted,
                // Dropped when empty. Registration-only: adding a role never
                // takes one, and nothing in the response reports on it.
                referral_code: input.referral_code || undefined,
                preferred_language: input.preferred_language,
            })
            .then(captureSession);
    },

    /**
     * Restores the session and returns the envelope containing user +
     * role_entity. Use `data.role_entity.onboarding_step` for routing.
     *
     * This is also the launch-time refresh: the server re-issues BOTH tokens at
     * full lifetime here, which is what restarts the 30-day window. Capturing
     * them is not optional — skip it and a bearer client runs on its login token
     * until that expires, then signs out for no visible reason.
     */
    getAuthMeAgency(): Promise<AuthMeAgencyResponse> {
        return api
            .get<AuthMeAgencyResponse>(authStrategy.paths.authMe('agency'))
            .then(captureSession);
    },

    /**
     * End the session. On cookies only the server can clear an httpOnly cookie,
     * so it is asked; on bearer, discarding the pair IS the logout and there is
     * no call to make. Best-effort in both cases — it never throws.
     */
    async logout(): Promise<void> {
        // FIRST, and awaited (P4.1). `DELETE /agency/devices` is an
        // authenticated call, so on the bearer transport it authenticates with
        // the exact credential the next two lines destroy. Reversed, it 401s and
        // the device stays subscribed — signed out of the app, still receiving
        // its notifications. Never throws, so it cannot block a sign-out.
        await unregisterPushDevice();
        // Before the credential goes, so a timer that is mid-wait cannot fire a
        // refresh against a session we just ended. (The `auth:logout` event does
        // this too, but an explicit logout does not always dispatch one.)
        stopRefreshScheduler();
        return authStrategy.endSession();
    },

    /**
     * POST /auth/forgot-password — email or E.164 phone in one field.
     *
     * **Always answers 200**, whether or not the account exists. Never branch the
     * UI on the response: a different message for "no such account" turns this
     * into an account-enumeration oracle. Show the same "check your messages"
     * screen every time.
     *
     * A malformed identifier is still a 400 — that is a statement about the
     * input, not about who has an account.
     */
    forgotPassword(identifier: string): Promise<{ success: boolean; message?: string }> {
        return api.post<{ success: boolean; message?: string }>('/auth/forgot-password', {
            identifier,
        });
    },

    /**
     * POST /auth/reset-password — completes a reset from the emailed token.
     *
     * ⚠ `newPassword` is held to a **stricter** rule than registration: 8 chars
     * with an upper, a lower, a digit and a symbol (`PasswordStrengthSchema`),
     * against registration's bare min-6. The two genuinely disagree server-side,
     * so mirroring the loose rule client-side would let someone submit a password
     * the API then rejects.
     *
     * Worth telling the user: a successful reset signs out every other device.
     */
    resetPassword(
        token: string,
        newPassword: string,
    ): Promise<{ success: boolean; message?: string }> {
        return api.post<{ success: boolean; message?: string }>('/auth/reset-password', {
            token,
            newPassword,
        });
    },

    /**
     * POST /auth/send-email-verification — email the current role entity a
     * verification link (valid 24h). userId/role are read from the JWT.
     */
    sendEmailVerification(): Promise<{ success: boolean; data: { message: string } }> {
        return api.post<{ success: boolean; data: { message: string } }>('/auth/send-email-verification');
    },

    /**
     * PATCH /me/password — shared, role-agnostic; the password lives on the
     * User record, so one call covers every role. 403 USER_INVALID_PASSWORD
     * when `oldPassword` is wrong. Everyone else holding a token for this
     * account is signed out with `AUTH_PASSWORD_CHANGED`.
     *
     * **Keeping THIS device signed in depends on the transport.** The change
     * revokes the pair the request rode on and re-issues one as cookies only:
     *
     *   - cookie — the replacement is already installed when this resolves;
     *   - bearer — nothing came back, so the old pair is dead. We sign in again
     *     with the new password (`identifier` is the account's sign-in phone or
     *     email) as soon as the 200 lands, inside `replaceCredential` so a poll
     *     refused in between is replayed instead of signing the user out.
     *
     * Resolves `signedIn: false` — rather than throwing — when the password DID
     * change but that re-sign-in failed: the caller must still treat the change
     * as done (the new password is live), and send the user to sign in.
     *
     * See api-doc/me/password.md ("A BEARER client is signed out by its own
     * password change").
     */
    async changePassword(
        oldPassword: string,
        newPassword: string,
        identifier: string,
    ): Promise<{ signedIn: boolean }> {
        await api.patch<{ success: boolean; message: string }>('/me/password', {
            oldPassword,
            newPassword,
        });
        if (authStrategy.reissuedOnPasswordChange) return { signedIn: true };

        try {
            // Back into the SAME workspace: a person with several agency seats
            // would otherwise get `choose_workspace` here, which holds no session.
            const result = await replaceCredential(() =>
                authService.login({
                    identifier,
                    password: newPassword,
                    ...(currentWorkspaceId ? { workspaceId: currentWorkspaceId } : {}),
                }),
            );
            return { signedIn: result.step === 'signed_in' };
        } catch (err) {
            console.error('[auth] password changed, but signing back in failed', err);
            return { signedIn: false };
        }
    },
};
