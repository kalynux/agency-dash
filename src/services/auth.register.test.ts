/**
 * What sign-up puts on the wire.
 *
 * `authService.register` builds its body field by field, so a field added to
 * `AgencyRegisterInput` alone is never sent — and the server drops an unknown
 * language without an error, so the account would quietly start in English.
 *
 * `fetch` is stubbed; nothing here touches the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const transport = vi.hoisted(() => ({ registerPath: '/auth/register' }));

vi.mock('@/platform/auth/strategy', () => ({
    authStrategy: {
        mode: 'cookie',
        authHeaders: async () => ({}),
        credentials: 'include',
        refresh: async () => {},
        captureTokens: async () => {},
        canAttemptSession: async () => true,
        endSession: async () => {},
        paths: {
            get register() {
                return transport.registerPath;
            },
        },
    },
}));

vi.mock('@/platform/auth/refreshScheduler', () => ({
    refreshSession: async () => {},
    startRefreshScheduler: () => {},
    stopRefreshScheduler: () => {},
}));

vi.mock('@/lib/pushDevice', () => ({ unregisterPushDevice: async () => {} }));

import { authService, type AgencyRegisterInput } from './auth.service';

const input: AgencyRegisterInput = {
    phone: '+237600000000',
    name: 'Test Person',
    agency_name: 'Test Agency',
    password: 'secret1',
    terms_accepted: true,
    preferred_language: 'fr',
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
    fetchMock = vi.fn(
        async () =>
            new Response(JSON.stringify({ success: true, data: {} }), {
                status: 201,
                headers: { 'Content-Type': 'application/json' },
            }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('authService.register', () => {
    it.each([
        ['/auth/register', 'fr'],
        ['/auth/register', 'en'],
        ['/auth/mobile/register', 'fr'],
        ['/auth/mobile/register', 'en'],
    ] as const)('POST %s carries preferred_language "%s"', async (path, language) => {
        transport.registerPath = path;

        await authService.register({ ...input, preferred_language: language });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(url.endsWith(path)).toBe(true);
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body as string)).toMatchObject({
            role: 'agency',
            preferred_language: language,
        });
    });
});
