import { useEffect, useState } from 'react';
import { authService } from '@/services/auth.service';
import { useOnboarding } from '@/onboarding/store/onboarding.store';

/**
 * Whether to offer "Switch workspace": only when this person has more than one
 * agency workspace (`GET /api/me/workspaces?app=agency`). An owner with one
 * workspace — nearly everyone — sees nothing new.
 *
 * Read once per session and never retried: a failure just means the entry is
 * not offered, and the list rarely changes under a running app.
 */
export function useCanSwitchWorkspace(): boolean {
  const { session } = useOnboarding();
  const sessionKey = session ? `${session.user?._id ?? ''}:${session.role_entity?._id ?? ''}` : null;
  // Keyed by the session it answers for, so a previous session's answer is
  // never shown for the next one — without resetting state inside the effect.
  const [answer, setAnswer] = useState<{ key: string; canSwitch: boolean } | null>(null);

  useEffect(() => {
    if (!sessionKey) return;
    let cancelled = false;
    authService
      .listWorkspaces()
      .then((list) => {
        if (!cancelled) setAnswer({ key: sessionKey, canSwitch: list.workspaces.length > 1 });
      })
      .catch(() => {
        if (!cancelled) setAnswer({ key: sessionKey, canSwitch: false });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionKey]);

  return answer !== null && answer.key === sessionKey && answer.canSwitch;
}
