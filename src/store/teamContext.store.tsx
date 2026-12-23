// What THIS session may do inside its business — `GET /api/me/team-context`
// (team accounts, api-doc/auth/workspaces.md). Drives navigation and buttons;
// the server still refuses on every route, so this only ever hides things.
//
// ─── Owners must see no change ───────────────────────────────────────────────
//
// An owner gets `isOwner: true` and every permission, so `can()` is true for
// them anyway. The two states this store adds on top are chosen for the same
// outcome: while the context is loading, and when it cannot be read at all (a
// server that predates team accounts answers 404), `can()` answers true. A
// staff member may therefore glimpse a menu entry for a moment — harmless, the
// route refuses — while an owner never sees anything flicker or disappear.
// Screens that must not even ASK before knowing (the media library) wait on
// `status === 'ready'` instead.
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

export interface TeamContextState {
  /** `loading` until the first answer for this session; `ready` after (even a failed one). */
  status: 'idle' | 'loading' | 'ready';
  /** `null` while loading, signed out, or when the server could not say. */
  context: TeamContext | null;
  /** True unless the server said this is a staff session. */
  isOwner: boolean;
  /**
   * Whether this session holds `permission`. Optimistic until known — see above.
   * `OWNER_ONLY` asks whether this is the owner, `STAFF_ONLY` the opposite.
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
  const navigate = useNavigate();
  const [status, setStatus] = useState<TeamContextState['status']>('idle');
  const [context, setContext] = useState<TeamContext | null>(null);

  /** The workspace this tab started in — the reference for "another tab switched". */
  const startedIn = useRef<string | null>(null);
  const lastCheck = useRef(0);
  /** Bumped per session so a late answer for a previous one is dropped. */
  const generation = useRef(0);

  // Keyed on the identity of the session, not the object: profile edits rebuild
  // the session object without changing who or where we are.
  const sessionKey = session ? `${session.user?._id ?? ''}:${session.role_entity?._id ?? ''}` : null;

  const load = useCallback(async (gen: number) => {
    lastCheck.current = Date.now();
    try {
      const next = await authService.getTeamContext();
      if (gen !== generation.current) return;
      if (startedIn.current && next.workspaceId && next.workspaceId !== startedIn.current) {
        // Another tab moved this browser to a different workspace.
        navigate(WORKSPACES_PATH, { replace: true, state: { changedElsewhere: true } });
        return;
      }
      startedIn.current = next.workspaceId ?? startedIn.current;
      setContext(next);
    } catch {
      // A session-ending refusal has already been acted on by the API layer
      // (`auth:logout`). Anything else — an older server, a network blip —
      // leaves us not knowing, which reads as "owner" (see the header).
      if (gen !== generation.current) return;
      setContext(null);
    } finally {
      if (gen === generation.current) setStatus('ready');
    }
  }, [navigate]);

  useEffect(() => {
    generation.current += 1;
    startedIn.current = null;
    setContext(null);
    if (!sessionKey) {
      setStatus('idle');
      return;
    }
    setStatus('loading');
    void load(generation.current);
  }, [sessionKey, load]);

  useEffect(() => {
    if (!sessionKey) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastCheck.current < FOCUS_RECHECK_MIN_MS) return;
      void load(generation.current);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [sessionKey, load]);

  const refresh = useCallback(() => load(generation.current), [load]);

  const value = useMemo<TeamContextState>(() => {
    const isOwner = context ? context.isOwner : true;
    const granted = context && !context.isOwner ? new Set(context.permissions) : null;
    return {
      status,
      context,
      isOwner,
      can: (permission: string) =>
        permission === OWNER_ONLY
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
