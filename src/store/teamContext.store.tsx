// What THIS session may do inside its business — `GET /api/me/team-context`
// (team accounts, api-doc/auth/workspaces.md). Drives navigation and buttons;
// the server still refuses on every route, so this only ever hides things.
//
// ─── Nothing may flash ───────────────────────────────────────────────────────
//
// The menu a staff member sees must look final from its first frame: an entry
// that appears and then vanishes reads as a glitch, and shows them screens they
// cannot open. So:
//
//   - while the context is LOADING, `can()` answers false (and `isOwner` too):
//     gated entries stay out until the answer is in, and the dashboard's route
//     gate shows a spinner instead of a page it might then have to take back;
//   - the last answer for the same person in the same workspace is kept on the
//     device (`CACHE_KEY`) and used at once, so a reload or a cold start already
//     knows — only the very first session on a device ever waits;
//   - it is read ONCE per session, not per screen. (It used to be re-read on
//     every menu click, because `useNavigate()` changes identity with the
//     pathname and the loader depended on it — and each re-read reset the
//     context to "unknown", which then meant "show everything".)
//
// When the context cannot be read at all (a server that predates team accounts
// answers 404, a network blip with nothing cached), `can()` answers true: that
// is an owner's view, exactly what every screen showed before team accounts.
// The server still refuses on every route; all of this only ever hides things.
//
// ─── Another tab switched ────────────────────────────────────────────────────
//
// One workspace per browser (Q-5): a switch in one tab replaces the cookies
// every tab rides on. When the tab comes back to the foreground the context is
// read again, and a different `workspaceId` than this tab started with sends it
// to the workspace picker rather than letting it act on a business it is not
// showing.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '@/services/auth.service';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { OWNER_ONLY, STAFF_ONLY, type TeamContext } from '@/types/workspace.types';

/** The picker for a session that is still accepted — see `pages/Workspaces.tsx`. */
export const WORKSPACES_PATH = '/workspaces';

/** Re-reading on every focus would be one request per alt-tab. */
const FOCUS_RECHECK_MIN_MS = 15_000;

/**
 * The last context read, with the session identity it belongs to. One entry:
 * another person or workspace on this device simply does not match it. Not a
 * secret — it only decides what the menu hides; the server decides the rest.
 */
const CACHE_KEY = 'wi-agency:team-context';

function readCachedContext(sessionKey: string): TeamContext | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { key?: unknown; context?: unknown };
    const ctx = parsed.context as TeamContext | undefined;
    return parsed.key === sessionKey &&
      ctx &&
      typeof ctx === 'object' &&
      typeof ctx.isOwner === 'boolean' &&
      Array.isArray(ctx.permissions)
      ? ctx
      : null;
  } catch {
    return null;
  }
}

function writeCachedContext(sessionKey: string, context: TeamContext) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ key: sessionKey, context }));
  } catch {
    // Storage full or blocked — next start simply waits for the request.
  }
}

export interface TeamContextState {
  /** `loading` until the first answer for this session; `ready` after (even a failed one). */
  status: 'idle' | 'loading' | 'ready';
  /** `null` while loading, signed out, or when the server could not say. */
  context: TeamContext | null;
  /** True unless the server said this is a staff session. */
  isOwner: boolean;
  /**
   * Whether this session holds `permission`. False while loading, true when the
   * server could not say — see above. `OWNER_ONLY` asks whether this is the
   * owner, `STAFF_ONLY` the opposite (both false while loading).
   */
  can: (permission: string) => boolean;
  /**
   * The answer is in (`status === 'ready'`). Data that a refused request would
   * only waste — the badge pollers, a screen's secondary panels — waits on this
   * so a staff session never fires the request at all.
   */
  known: boolean;
  /** Read it again (after a role change, say). */
  refresh: () => Promise<void>;
}

const TeamContextCtx = createContext<TeamContextState | null>(null);

export function TeamContextProvider({ children }: { children: ReactNode }) {
  const { session } = useOnboarding();

  // ⚠ Through a ref, never a dependency: `useNavigate()` returns a new function
  // on every pathname change, and a loader depending on it re-ran the session
  // effect on every menu click — resetting the context to "unknown" each time.
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  // Keyed on the identity of the session, not the object: profile edits rebuild
  // the session object without changing who or where we are.
  const sessionKey = session ? `${session.user?._id ?? ''}:${session.role_entity?._id ?? ''}` : null;

  /** The server's answer, and the session it is for. */
  const [loaded, setLoaded] = useState<{ key: string; context: TeamContext | null } | null>(null);
  /** What this device last knew for this session — usable on the first frame. */
  const cached = useMemo(() => (sessionKey ? readCachedContext(sessionKey) : null), [sessionKey]);

  // Derived during render, not set from an effect, so there is never a frame in
  // which a new session reads as the previous one — or as "unknown".
  let status: TeamContextState['status'];
  let context: TeamContext | null;
  if (!sessionKey) {
    status = 'idle';
    context = null;
  } else if (loaded?.key === sessionKey) {
    status = 'ready';
    context = loaded.context;
  } else {
    status = cached ? 'ready' : 'loading';
    context = cached;
  }

  /** The workspace this tab started in — the reference for "another tab switched". */
  const startedIn = useRef<string | null>(null);
  const lastCheck = useRef(0);
  /** Bumped per session so a late answer for a previous one is dropped. */
  const generation = useRef(0);

  const load = useCallback(async (gen: number, key: string) => {
    lastCheck.current = Date.now();
    try {
      const next = await authService.getTeamContext();
      if (gen !== generation.current) return;
      if (startedIn.current && next.workspaceId && next.workspaceId !== startedIn.current) {
        // Another tab moved this browser to a different workspace.
        navigateRef.current(WORKSPACES_PATH, { replace: true, state: { changedElsewhere: true } });
        return;
      }
      startedIn.current = next.workspaceId ?? startedIn.current;
      writeCachedContext(key, next);
      setLoaded({ key, context: next });
    } catch {
      // A session-ending refusal has already been acted on by the API layer
      // (`auth:logout`). Anything else — an older server, a network blip —
      // keeps what we last knew for this session, else reads as "owner".
      if (gen !== generation.current) return;
      setLoaded((prev) => ({
        key,
        context: prev?.key === key ? prev.context : readCachedContext(key),
      }));
    }
  }, []);

  useEffect(() => {
    generation.current += 1;
    startedIn.current = null;
    if (sessionKey) void load(generation.current, sessionKey);
  }, [sessionKey, load]);

  useEffect(() => {
    if (!sessionKey) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastCheck.current < FOCUS_RECHECK_MIN_MS) return;
      void load(generation.current, sessionKey);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [sessionKey, load]);

  const refresh = useCallback(
    () => (sessionKey ? load(generation.current, sessionKey) : Promise.resolve()),
    [load, sessionKey],
  );

  const value = useMemo<TeamContextState>(() => {
    const loading = status === 'loading';
    const isOwner = context ? context.isOwner : !loading;
    const granted = context && !context.isOwner ? new Set(context.permissions) : null;
    return {
      status,
      context,
      isOwner,
      can: (permission: string) =>
        loading
          ? false
          : permission === OWNER_ONLY
            ? isOwner
            : permission === STAFF_ONLY
              ? !isOwner
              : granted
                ? granted.has(permission)
                : true,
      known: status === 'ready',
      refresh,
    };
  }, [status, context, refresh]);

  return <TeamContextCtx.Provider value={value}>{children}</TeamContextCtx.Provider>;
}

/**
 * Read the session's team context. Outside the provider (a test, a screen
 * rendered on its own) it answers as an owner whose context is known, which is
 * exactly what every screen showed before team accounts existed.
 */
export function useTeamContext(): TeamContextState {
  return useContext(TeamContextCtx) ?? OWNER_FALLBACK;
}

const OWNER_FALLBACK: TeamContextState = {
  status: 'ready',
  context: null,
  isOwner: true,
  can: () => true,
  known: true,
  refresh: async () => {},
};

/**
 * `wait` until the session's team context is known, then whether it holds
 * `permission`. For data a staff session would only be refused: the badge
 * pollers and a screen's secondary panels fetch on `yes` only, so a refused
 * request is never sent — and an owner waits one request (the context) at most.
 */
export type PermissionGate = 'wait' | 'yes' | 'no';

export function usePermissionGate(permission: string): PermissionGate {
  const { known, can } = useTeamContext();
  if (!known) return 'wait';
  return can(permission) ? 'yes' : 'no';
}
