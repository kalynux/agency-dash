import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';

import { AuthError, AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { authService } from '@/services/auth.service';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { getApiErrorMessage } from '@/lib/errors';
import { openHandoff } from '@/lib/handoff';

/** Read the code and take it off the URL in the same step. */
function takeCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (code) {
    // The code is a credential for 60 seconds. Out of the address bar and the
    // history entry BEFORE anything else happens, so a back button, a shared
    // screenshot or a synced history never carries it.
    params.delete('code');
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
  }
  return code;
}

/**
 * `/auth/handoff?code=…` — where another app (the storefront, the vendor
 * dashboard) sends a person who chose one of their AGENCY workspaces there.
 *
 * The code lasts 60 seconds and works ONCE, which shapes two details:
 *   - it is redeemed exactly once per page load, even under StrictMode's double
 *     effect — a second attempt would spend nothing and fail, replacing the
 *     signed-in result with "this link has expired";
 *   - it is taken off the URL before the request, not after.
 *
 * Sits outside every guard: there is no session yet, and any session this
 * browser had is replaced by the one the code names (one workspace per browser).
 */
export function AuthHandoff() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const { adoptSession } = useOnboarding();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const code = takeCodeFromUrl();

    void (async () => {
      if (!code) {
        setError(t('handoff.missing'));
        return;
      }
      try {
        const result = await authService.redeemHandoff(code);
        if (result.step === 'signed_in') {
          adoptSession(result.session);
          navigate(result.session.role_entity.onboarding_step === 0 ? '/dashboard' : '/onboarding', {
            replace: true,
          });
        } else if (result.step === 'handoff') {
          // Not expected — the code names a workspace of THIS app — but the
          // server is the judge of where it lives.
          if (!(await openHandoff(result.handoff))) setError(t('handoff.missing'));
        } else {
          setError(t('handoff.missing'));
        }
      } catch (err) {
        // `401 AUTH_HANDOFF_CODE_INVALID` (expired, used, unknown), or a refusal
        // of the workspace itself — `403 AUTH_WORKSPACE_UNAVAILABLE` with
        // `business_unavailable` when the owner is suspended (O-26).
        setError(getApiErrorMessage(err));
      }
    })();
  }, [adoptSession, navigate, t]);

  return (
    <AuthShell title={t('handoff.title')} subtitle={error ? undefined : t('handoff.subtitle')}>
      {error ? (
        <>
          <AuthError message={error} />
          <Button className="h-11 w-full" onClick={() => navigate('/login', { replace: true })}>
            {t('handoff.backToSignIn')}
          </Button>
        </>
      ) : (
        <div className="flex justify-center py-6" aria-live="polite">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      )}
    </AuthShell>
  );
}
