import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, LogIn, ShoppingBag } from 'lucide-react';

import { AuthError, AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { getApiErrorMessage } from '@/lib/errors';
import { signedOutError } from '@/lib/roleClosure';
import { MAIN_SITE_LINKS } from '@/config/mainSite';

/**
 * Where `/login` lands **in the browser** — the native app keeps the in-app
 * sign-in form (`Login.tsx`); `App.tsx` picks between the two on `isNative`.
 *
 * On the web, signing in belongs to the main Wi-Mall site, so a signed-out
 * visitor (explicit logout, expired session, or a guard bounce) is offered a
 * way back there instead of a credentials form.
 *
 * It is also the web's way back to the workspace picker: a staff session the
 * server stopped accepting (seat suspended or removed, business owner suspended
 * — O-26) lands here with that cause, and the main site's sign-in lists every
 * workspace, the unavailable one greyed out.
 */
export function SignedOut() {
  const { t } = useTranslation('auth');
  const location = useLocation();
  const { session } = useOnboarding();

  // Same cause `Login` shows — `AUTH_PASSWORD_CHANGED` and friends are worth
  // saying even when there is no form to retry with. The hint rides along so
  // "this business is unavailable right now" reads as itself.
  const cause = signedOutError(location.state);
  const signedOutMessage = cause ? getApiErrorMessage(cause) : null;

  // Still signed in (a back-navigation to /login) — nothing to do here.
  if (session) {
    return (
      <Navigate
        to={session.role_entity.onboarding_step === 0 ? '/dashboard' : '/onboarding'}
        replace
      />
    );
  }

  return (
    <AuthShell title={t('signedOut.title')} subtitle={t('signedOut.subtitle')}>
      <AuthError message={signedOutMessage} />
      <p className="mb-5 text-center text-sm text-muted-foreground">{t('signedOut.body')}</p>
      <div className="space-y-3">
        <Button asChild className="h-11 w-full">
          <a href={MAIN_SITE_LINKS.login}>
            <LogIn className="size-4" />
            {t('signedOut.login')}
          </a>
        </Button>
        <Button asChild variant="outline" className="h-11 w-full">
          <a href={MAIN_SITE_LINKS.home}>
            <Home className="size-4" />
            {t('signedOut.home')}
          </a>
        </Button>
        <Button asChild variant="outline" className="h-11 w-full">
          <a href={MAIN_SITE_LINKS.market}>
            <ShoppingBag className="size-4" />
            {t('signedOut.market')}
          </a>
        </Button>
      </div>
    </AuthShell>
  );
}
