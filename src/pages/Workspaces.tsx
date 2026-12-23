import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { AuthError, AuthShell } from '@/components/auth/AuthShell';
import { WorkspacePicker } from '@/components/auth/WorkspacePicker';
import { Button } from '@/components/ui/button';
import { authService } from '@/services/auth.service';
import { getApiErrorMessage } from '@/lib/errors';
import { handoffAppKey, openHandoff } from '@/lib/handoff';
import type { Workspace } from '@/types/workspace.types';

/**
 * `/workspaces` — the workspace picker for a session the server still accepts:
 * the header's "Switch workspace", and where a tab lands when another tab moved
 * this browser to a different workspace.
 *
 * (A session the server REFUSES — a suspended or removed seat, a suspended
 * business owner — cannot list or switch, so its way back to a picker is
 * signing in again; see `signOutDestination`.)
 *
 * A pick in this app gets a new session — cookies replaced, or tokens returned —
 * and the page RELOADS into the dashboard rather than navigating: every store
 * below the shell (shipments, magazin, notifications, …) holds the previous
 * business's data, and a reload is the one reset that cannot miss any of them.
 */
export function Workspaces() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const location = useLocation();
  const changedElsewhere = (location.state as { changedElsewhere?: boolean } | null)?.changedElsewhere;

  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await authService.listWorkspaces();
      setWorkspaces(list.workspaces.map((w) => ({ ...w, current: w.current ?? w.id === list.current })));
    } catch (err) {
      setWorkspaces([]);
      setError(`${t('workspace.loadFailed')} ${getApiErrorMessage(err)}`);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = async (workspace: Workspace) => {
    if (pending) return;
    if (workspace.current) {
      // Staying put. After another tab switched, "current" is the workspace
      // the browser is in NOW, so the dashboard has to be rebuilt for it.
      if (changedElsewhere) window.location.assign('/dashboard');
      else navigate('/dashboard');
      return;
    }
    setPending(workspace.id);
    setError(null);
    try {
      const result = await authService.switchWorkspace(workspace.id);
      if (result.step === 'signed_in') {
        window.location.assign(result.session.role_entity.onboarding_step === 0 ? '/dashboard' : '/onboarding');
        return;
      }
      if (result.step === 'handoff') {
        const app = t(handoffAppKey(result.handoff.app));
        if (await openHandoff(result.handoff)) toast.message(t('workspace.handoffOpening', { app }));
        else setError(t('workspace.handoffNoUrl', { app }));
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setPending(null);
    }
  };

  return (
    <AuthShell
      title={t('workspace.switchTitle')}
      subtitle={changedElsewhere ? t('workspace.changedElsewhere') : t('workspace.switchSubtitle')}
    >
      <AuthError message={error} />
      {workspaces === null ? (
        <div className="flex justify-center py-6">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <WorkspacePicker workspaces={workspaces} pending={pending} onPick={(ws) => void pick(ws)} />
      )}
      {!changedElsewhere && (
        <Button
          type="button"
          variant="ghost"
          className="mt-3 w-full gap-1.5 text-muted-foreground"
          disabled={pending !== null}
          onClick={() => navigate('/dashboard')}
        >
          <ArrowLeft className="size-4 rtl:rotate-180" />
          {t('workspace.backToDashboard')}
        </Button>
      )}
    </AuthShell>
  );
}
