/**
 * Team accounts — the refusals that end a staff session, the ones that must
 * NOT, and the copy each one resolves to.
 *
 * The line this file guards: `403 AUTH_WORKSPACE_UNAVAILABLE` ends the session
 * only with `hint: business_unavailable` (the owner is suspended, O-26); the
 * same code on a personal route (`team_workspace_required`, …) and a team
 * permission refusal (`AUTH_TEAM_PERMISSION_FORBIDDEN`, O-25) are about one
 * request and must never sign anyone out.
 */
import { describe, it, expect } from 'vitest';
import { classifyAuthError } from './api';
import {
    ApiError,
    elsewhereAppsOf,
    isSessionEndingWorkspaceRefusal,
    signInRefusalOf,
    workspaceHintOf,
} from '@/types/api';
import { getApiErrorMessage, isTeamPermissionError } from '@/lib/errors';
import { signOutDestination, signedOutError } from '@/lib/roleClosure';
import { visibleNav, PRIMARY_NAV } from '@/config/navigation';
import { MEDIA_LIBRARY_PERMISSION } from '@/types/workspace.types';

const err = (status: number, code: string, details?: unknown) => new ApiError(status, code, '', details);

describe('classifyAuthError — team accounts', () => {
    it('ends the session on business_unavailable (O-26)', () => {
        expect(
            classifyAuthError(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'business_unavailable' })),
        ).toBe('signOut');
    });

    it.each(['team_workspace_required', 'own_workspace_required', 'other_app', undefined])(
        'propagates AUTH_WORKSPACE_UNAVAILABLE with hint %s — one request, not the session',
        (hint) => {
            expect(
                classifyAuthError(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', hint ? { hint } : undefined)),
            ).toBe('propagate');
        },
    );

    it.each([
        [403, 'AUTH_TEAM_MEMBER_SUSPENDED'],
        [403, 'AUTH_TEAM_MEMBER_REMOVED'],
        [401, 'AUTH_TEAM_SESSION_INVALID'],
    ])('ends the session on %i %s — never retried', (status, code) => {
        expect(classifyAuthError(err(status, code))).toBe('signOut');
    });

    it('never signs out on a team permission refusal (O-25)', () => {
        expect(
            classifyAuthError(err(403, 'AUTH_TEAM_PERMISSION_FORBIDDEN', { required: 'magazin.edit' })),
        ).toBe('propagate');
    });

    it('ignores all of it on a sessionless call (a ticket or handoff redeem)', () => {
        expect(
            classifyAuthError(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'business_unavailable' }), {
                carriesSession: false,
            }),
        ).toBe('propagate');
    });
});

describe('workspace hints', () => {
    it('reads the hint only off AUTH_WORKSPACE_UNAVAILABLE', () => {
        expect(workspaceHintOf(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'other_app' }))).toBe('other_app');
        expect(workspaceHintOf(err(403, 'SOMETHING_ELSE', { hint: 'other_app' }))).toBeUndefined();
        expect(workspaceHintOf(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', ['not', 'an', 'object']))).toBeUndefined();
        expect(isSessionEndingWorkspaceRefusal(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'suspended' }))).toBe(false);
    });

    it('phrases business_unavailable, customer_only and other_app as themselves', () => {
        expect(
            getApiErrorMessage(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'business_unavailable' })),
        ).toMatch(/This business is unavailable right now/);
        expect(getApiErrorMessage(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'customer_only' }))).toBe(
            'This is a shopper account. To shop, use the Wi-Mall website.',
        );
        expect(getApiErrorMessage(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'other_app' }))).toBe(
            'Your workspaces are in another Wi-Mall app.',
        );
        // Never "now": an ordinary shopper gets customer_only too.
        expect(getApiErrorMessage(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', { hint: 'customer_only' }))).not.toMatch(/\bnow\b/);
        // Unknown hint → the code's own copy, never raw server text.
        expect(
            getApiErrorMessage(new ApiError(403, 'AUTH_WORKSPACE_UNAVAILABLE', 'raw server text', { hint: 'new_value' })),
        ).toBe("You can't open this workspace right now.");
    });

    it('tells the sign-in screen where to send the person (2026-12-23)', () => {
        const refusal = (hint?: string) =>
            signInRefusalOf(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', hint ? { hint } : undefined));
        expect(refusal('customer_only')).toBe('customer_only');
        expect(refusal('other_app')).toBe('other_app');
        // An unknown hint is read as other_app ("treat an unknown hint like other_app").
        expect(refusal('some_future_hint')).toBe('other_app');
        // The ones that mean something else point nowhere.
        for (const hint of ['business_unavailable', 'no_workspace', 'suspended', 'business_suspended', 'team_workspace_required', 'own_workspace_required']) {
            expect(refusal(hint)).toBeUndefined();
        }
        expect(refusal()).toBeUndefined();
        expect(signInRefusalOf(err(403, 'AUTH_TEAM_PERMISSION_FORBIDDEN', { hint: 'other_app' }))).toBeUndefined();
        expect(signInRefusalOf(new Error('network'))).toBeUndefined();
    });

    it('names the apps the person has a workspace in (2026-12-24)', () => {
        const refused = (details: unknown) => elsewhereAppsOf(err(403, 'AUTH_WORKSPACE_UNAVAILABLE', details));
        expect(
            refused({
                hint: 'other_app',
                apps: [
                    { app: 'vendor', url: 'https://vendor.wi-mall.com' },
                    { app: 'agent', url: null },
                    { app: 'customer', url: 'https://wi-mall.com' },
                ],
            }),
        ).toEqual([
            { app: 'vendor', url: 'https://vendor.wi-mall.com' },
            { app: 'agent', url: null },
            { app: 'customer', url: 'https://wi-mall.com' },
        ]);
        expect(refused({ hint: 'customer_only', apps: [{ app: 'customer', url: 'https://wi-mall.com' }] })).toEqual([
            { app: 'customer', url: 'https://wi-mall.com' },
        ]);
        // An older server sends no list — the caller falls back to the generic link.
        expect(refused({ hint: 'other_app' })).toEqual([]);
        // Never this app, never twice, never a non-http link, never a malformed entry.
        expect(
            refused({
                hint: 'other_app',
                apps: [
                    { app: 'agency', url: 'https://agency.wi-mall.com' },
                    { app: 'vendor', url: 'javascript:alert(1)' },
                    { app: 'vendor', url: 'https://vendor.wi-mall.com' },
                    { url: 'https://x.example' },
                    null,
                    { app: 'future', url: 'https://future.wi-mall.com' },
                ],
            }),
        ).toEqual([
            { app: 'vendor', url: null },
            { app: 'future', url: 'https://future.wi-mall.com' },
        ]);
        // Only on a refusal that points elsewhere.
        expect(refused({ hint: 'no_workspace', apps: [{ app: 'vendor', url: 'https://vendor.wi-mall.com' }] })).toEqual([]);
    });

    it('carries the hint from the logout event to the sign-in screen', () => {
        const { state } = signOutDestination('AUTH_WORKSPACE_UNAVAILABLE', 'business_unavailable');
        expect(state).toEqual({ signedOutBy: 'AUTH_WORKSPACE_UNAVAILABLE', signedOutHint: 'business_unavailable' });
        const rebuilt = signedOutError(state);
        expect(rebuilt && getApiErrorMessage(rebuilt)).toMatch(/This business is unavailable right now/);
    });
});

describe('the media library permission (O-25)', () => {
    it('recognises the refusal by its required key, split on |', () => {
        const refusal = err(403, 'AUTH_TEAM_PERMISSION_FORBIDDEN', { required: 'magazin.edit' });
        expect(isTeamPermissionError(refusal, MEDIA_LIBRARY_PERMISSION)).toBe(true);
        expect(isTeamPermissionError(refusal, 'cod.manage')).toBe(false);
        expect(
            isTeamPermissionError(
                err(403, 'AUTH_TEAM_PERMISSION_FORBIDDEN', { required: 'catalog.manage|store.edit' }),
                'store.edit',
            ),
        ).toBe(true);
        expect(getApiErrorMessage(refusal)).toBe("You don't have access.");
    });

    it('hides the Media entry from a staff session without magazin.edit, and only that', () => {
        const hasMedia = (items: typeof PRIMARY_NAV) => items.some((i) => i.path === '/dashboard/media');
        const staff = visibleNav(PRIMARY_NAV, (p) => p !== MEDIA_LIBRARY_PERMISSION);
        expect(hasMedia(staff)).toBe(false);
        expect(staff).toHaveLength(PRIMARY_NAV.length - 1);
        // An owner — or an unknown context — sees the menu exactly as before.
        expect(visibleNav(PRIMARY_NAV, () => true)).toEqual(PRIMARY_NAV);
    });
});
