import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm, useWatch, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Bike, ExternalLink, Loader2, ShoppingBag, Store, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';

import { AuthError, AuthLink, AuthShell } from '@/components/auth/AuthShell';
import { FieldLabel, FieldMessage, PasswordField } from '@/components/auth/AuthFields';
import { BiometricOptIn, BiometricSignInButton } from '@/components/auth/BiometricSignIn';
import { WorkspacePicker } from '@/components/auth/WorkspacePicker';
import { PhoneInput } from '@/components/common/PhoneInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { authService } from '@/services/auth.service';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { getApiErrorMessage } from '@/lib/errors';
import { signedOutError } from '@/lib/roleClosure';
import { handoffAppKey, openHandoff } from '@/lib/handoff';
import { openExternal } from '@/platform/browser';
import { MAIN_SITE_LINKS, mainSiteLoginUrl } from '@/config/mainSite';
import { elsewhereAppsOf, signInRefusalOf, type ElsewhereApp } from '@/types/api';
import type { Handoff, SignInResult, Workspace } from '@/types/workspace.types';
import {
  OUTCOME_MESSAGE,
  biometricSignInStatus,
  enableBiometricSignIn,
  forgetBiometricSignIn,
  unlockForSignIn,
  type BiometricSignInStatus,
} from '@/lib/biometricUnlock';
import { buildLoginSchema, type LoginFormValues } from '@/lib/validation-schemas';
import { ApiError, type AgencyAuthSession } from '@/types/api';

/**
 * `AUTH_ROLE_NOT_FOUND` from `/auth/login` means the password was RIGHT and the
 * account simply has no agency role — the backend checks the password first
 * (AuthService.login), so this reader has proved the account is theirs and may
 * be told what it lacks, and how to add it.
 *
 * Password form only. `errors:codes.AUTH_ROLE_NOT_FOUND` stays generic because
 * the same code is any `requireRole` 403 in the API, and the fingerprint path
 * keeps it too: there it means a stored credential whose role has since gone.
 */
const LOGIN_ERROR_OVERRIDES: Record<string, string> = {
  AUTH_ROLE_NOT_FOUND: 'auth:login.errors.roleMissing',
};

/**
 * A pending `choose_workspace` step. The ticket lasts `ticketExpiresIn` seconds
 * and works once; `expiresAt` lets a pick made too late go straight back to the
 * form instead of spending a request to be told so.
 */
interface WorkspaceChoice {
  ticket: string;
  expiresAt: number;
  workspaces: Workspace[];
}

/** A little under the server's clock, so a pick at the last second is not refused. */
const TICKET_MARGIN_MS = 5_000;

/**
 * Sign in to the agency dashboard.
 *
 * Until now this screen redirected to the main Wi-Mall site, because the
 * dashboard was only ever opened from there. A packaged mobile app has no such
 * place to be sent to, so sign-in has to live here — and once it does, the web
 * build gets it too. Registration and password reset are its siblings
 * (`/register`, `/forgot-password`).
 *
 * `app: 'agency'` is fixed by `authService.login` (team accounts): the server
 * lists only agency workspaces — the person's own agency and any agency seats —
 * and answers with the picker when there are several. A workspace of another
 * app is handed off to that app, never signed into here.
 *
 * ── Fingerprint sign-in ──────────────────────────────────────────────────────
 *
 * Two surfaces, both absent unless the device actually has enrolled biometry
 * (`biometricSignInStatus`, which answers "no" on the web):
 *
 *   - a **button below the form** once there is something to unlock — the fast
 *     path, and the reason the feature exists;
 *   - an **opt-in checkbox inside the form** when there is not — offered here,
 *     on the one screen where the password is in hand, because a credential can
 *     only be stored after it has been proven to work against the server.
 *
 * Never both at once: the checkbox asks to turn on the thing the button already
 * is. `biometricSignInStatus()` resolves which, in one native round trip, and
 * this screen owns that state because both controls read it.
 */
export function Login() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const location = useLocation();
  const { session, adoptSession } = useOnboarding();
  const [apiError, setApiError] = useState<string | null>(null);
  /**
   * The refusal said there is nothing to open in this app, and where to go
   * instead (`signInRefusalOf`): `customer_only` (a shopper account — a former
   * team member, O-24, or an ordinary shopper) or `other_app`. Since 2026-12-24
   * it also names the apps (`elsewhereAppsOf`), one button each; without them
   * the generic link stays — the storefront, or the main site's sign-in, which
   * lists every workspace and hands the person to the app that holds theirs.
   */
  const [elsewhere, setElsewhere] = useState<{
    refusal: 'customer_only' | 'other_app';
    apps: ElsewhereApp[];
  } | null>(null);
  const [choice, setChoice] = useState<WorkspaceChoice | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  /** A handoff whose app the server has no address for — "open that app". */
  const [handoffElsewhere, setHandoffElsewhere] = useState<Handoff | null>(null);

  /**
   * Why the session ended, when the app bounced the user here rather than the
   * user arriving on their own.
   *
   * Read straight off the router state that `App.tsx` attaches to the
   * `auth:logout` navigation. It matters most for the two terminal codes a
   * generic "please sign in" actively misleads about: `AUTH_PASSWORD_CHANGED`
   * (to someone who did not change theirs, the first sign that somebody else
   * did) and `AUTH_SESSION_CAP_REACHED` (the 90-day ceiling — no credential can
   * fix it, so "try again" is the wrong instinct to leave them with).
   *
   * Resolved through the shared error catalogue, so it is the same sentence the
   * code would have produced anywhere else in the app.
   */
  //
  // Also how a staff session the server stopped accepting arrives — a seat
  // suspended or removed, or the business owner suspended ("This business is
  // unavailable right now", O-26). That session can no longer list or switch
  // workspaces, so signing in here IS the way back to the picker, which then
  // shows the unavailable business greyed out and the person's others open.
  const signedOutCause = signedOutError(location.state);
  const signedOutMessage = signedOutCause ? getApiErrorMessage(signedOutCause) : null;

  /** `null` until the native round trip answers — neither control renders yet. */
  const [biometry, setBiometry] = useState<BiometricSignInStatus | null>(null);
  /** The opt-in on *this* sign-in. Only meaningful while `canOptIn` is true. */
  const [remember, setRemember] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);

  // Rebuilt on a language switch so field errors follow the UI.
  const schema = useMemo(() => buildLoginSchema(t), [t]);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { identifier_type: 'phone', identifier: '', password: '' },
  });

  // `useWatch`, not `watch()` — the latter returns a fresh function every render
  // and the React Compiler refuses to memoize a component that calls it.
  const identifierType = useWatch({ control, name: 'identifier_type' });

  // Resolved once on mount and never re-polled: a control that appears and then
  // vanishes mid-form is worse than one that arrives a frame late.
  useEffect(() => {
    let cancelled = false;
    void biometricSignInStatus().then((status) => {
      if (!cancelled) setBiometry(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Install a session and go wherever it belongs. Shared by the password form
   * and the biometric button — both arrive holding the same envelope, and the
   * routing rule below is the part that must not diverge between them.
   */
  const enterWith = (session: AgencyAuthSession) => {
    const step = session.role_entity.onboarding_step;
    adoptSession(session);

    // A guard that bounced someone here stashed where they were going. Honour
    // it only once onboarding is finished — an unfinished agency has exactly
    // one legal destination and it is not their bookmark.
    //
    // ⚠ **The query string is part of the destination, not decoration.** Every
    // deep link that names a record resolves to a list screen plus `?open=<id>`
    // (see `resolveDeepLink`), so dropping `search` here turns "the shipment the
    // notification was about" into "the shipment list" — which is most of the
    // way back to the silent-wrong-page this whole contract exists to prevent.
    // `OnboardingGuard` stashes the whole `location`, so the search is there to
    // be used; this is the common path on mobile, where a notification tap
    // cold-starts an app whose session has lapsed.
    const stashed = (
      location.state as { from?: { pathname?: string; search?: string } } | null
    )?.from;
    const from = stashed?.pathname
      ? `${stashed.pathname}${stashed.search ?? ''}`
      : undefined;
    const target =
      step === 0 ? (from && !from.startsWith('/login') ? from : '/dashboard') : '/onboarding';
    navigate(target, { replace: true });
  };

  /** Phrase a refusal, and remember whether it pointed somewhere else. */
  const showError = (err: unknown, overrides?: Record<string, string>) => {
    setApiError(phraseSignInError(err, overrides));
  };

  /**
   * The copy of a sign-in refusal. An unknown workspace hint is phrased as
   * `other_app` here (and only here — the same code means something else on a
   * personal route).
   */
  const phraseSignInError = (err: unknown, overrides?: Record<string, string>) => {
    const refusal = signInRefusalOf(err);
    setElsewhere(refusal ? { refusal, apps: elsewhereAppsOf(err) } : null);
    return getApiErrorMessage(
      err,
      refusal
        ? { ...overrides, AUTH_WORKSPACE_UNAVAILABLE: `errors:detailed.AUTH_WORKSPACE_UNAVAILABLE.${refusal}` }
        : overrides,
    );
  };

  const clearErrors = () => {
    setApiError(null);
    setElsewhere(null);
    setHandoffElsewhere(null);
  };

  /** Leave for the app a workspace lives in, or say which app when there is no address. */
  const goElsewhere = async (handoff: Handoff) => {
    setChoice(null);
    if (await openHandoff(handoff)) {
      toast.message(t('workspace.handoffOpening', { app: t(handoffAppKey(handoff.app)) }));
    } else {
      setHandoffElsewhere(handoff);
    }
  };

  /**
   * One of the three sign-in answers (team accounts). The password was proven
   * in all three, so everything credential-related has already happened by the
   * time this runs.
   */
  const handleResult = async (result: SignInResult) => {
    if (result.step === 'signed_in') {
      enterWith(result.session);
    } else if (result.step === 'choose_workspace') {
      setChoice({
        ticket: result.ticket,
        expiresAt: Date.now() + result.ticketExpiresIn * 1000 - TICKET_MARGIN_MS,
        workspaces: result.workspaces,
      });
    } else {
      await goElsewhere(result.handoff);
    }
  };

  /**
   * Enter the picked workspace. The ticket is spent by the attempt whatever the
   * answer, so ANY refusal goes back to the form — retrying with the same
   * ticket can only fail again.
   */
  const pickWorkspace = async (workspace: Workspace) => {
    if (!choice || picking) return;
    if (Date.now() >= choice.expiresAt) {
      setChoice(null);
      setApiError(t('workspace.expired'));
      return;
    }
    clearErrors();
    setPicking(workspace.id);
    try {
      await handleResult(await authService.redeemTicket(choice.ticket, workspace.id));
    } catch (err) {
      setChoice(null);
      showError(err);
    } finally {
      setPicking(null);
    }
  };

  const onSubmit = async (values: LoginFormValues) => {
    clearErrors();
    // Built explicitly rather than by rest-spread, so `identifier_type` — a UI
    // concern — cannot leak onto the wire or into the Keystore.
    const credential = { identifier: values.identifier, password: values.password };

    try {
      const result = await authService.login(credential);

      // A *different* account just signed in on this phone. The biometric gate
      // proves "someone enrolled on this device", not "the person who saved
      // this credential" — so on a handset with more than one finger enrolled,
      // leaving the previous credential behind would let whoever holds the
      // phone next open an account that is not theirs.
      if (biometry?.identifier && biometry.identifier !== credential.identifier) {
        await forgetBiometricSignIn();
      }

      // Only after the server has accepted it. Storing an unverified password
      // would leave someone unable to tell a wrong password from a broken
      // sensor on every future launch.
      if (remember && biometry?.canOptIn) {
        const outcome = await enableBiometricSignIn(credential);
        if (outcome === 'ok') toast.success(t('biometric.optInDone'));
        // A cancel is a decision, not a fault — they dismissed the dialog and
        // know they did. Anything else means the switch did not flip and they
        // would otherwise find out on the next launch.
        else if (outcome !== 'cancelled') toast.error(t('biometric.optInFailed'));
      }

      await handleResult(result);
    } catch (err) {
      // Covers the 429 too: the credential bucket is 20/min/IP, and
      // `getApiErrorMessage` interpolates `Retry-After` into the copy. A 429 is
      // NOT a sign-out — see api.ts → classifyAuthError.
      showError(err, LOGIN_ERROR_OVERRIDES);
    }
  };

  const onBiometricSignIn = async () => {
    setBiometricError(null);
    setUnlocking(true);
    try {
      const unlock = await unlockForSignIn();

      if (!unlock.ok) {
        const key = OUTCOME_MESSAGE[unlock.outcome];
        if (key) setBiometricError(t(key));
        // Biometry is gone from the device — `unlockForSignIn` has already
        // dropped the credential, so retire the button rather than leave one
        // that can only fail.
        if (unlock.outcome === 'unavailable') {
          setBiometry((prev) => (prev ? { ...prev, offer: false, canOptIn: false } : prev));
        }
        return;
      }

      try {
        // A stored credential signs in from scratch; without one there is a
        // token pair in the Keystore that the gate bounced us off, and
        // `getAuthMeAgency` is the same call the cold-start path makes — which
        // also re-issues both tokens at full lifetime, sliding the 30-day
        // window forward instead of living off the token that was already there.
        if (unlock.credential) {
          clearErrors();
          await handleResult(await authService.login(unlock.credential));
        } else {
          enterWith((await authService.getAuthMeAgency()).data);
        }
      } catch (err) {
        // The stored credential is stale — a password changed on another device
        // revokes it — or the saved session is simply older than 30 days.
        // Nothing a fingerprint can fix, so the feature retires itself and says
        // why; re-prompting a thumb against a dead credential is a loop.
        if (err instanceof ApiError && err.isUnauthorized) {
          await forgetBiometricSignIn();
          setBiometry((prev) => (prev ? { ...prev, offer: false, canOptIn: true } : prev));
          setBiometricError(t('biometric.error.expired'));

          // Half the form is already known — carry it over so only the part
          // that actually changed has to be typed. The tab has to follow it: an
          // email dropped into the phone field would fail validation for a
          // reason that has nothing to do with why they are back here.
          if (unlock.credential) {
            const mode = unlock.credential.identifier.includes('@') ? 'email' : 'phone';
            setValue('identifier_type', mode);
            setValue('identifier', unlock.credential.identifier);
            setFocus('password');
          }
          return;
        }
        setBiometricError(phraseSignInError(err));
      }
    } finally {
      setUnlocking(false);
    }
  };

  // Already signed in — nothing to do here. Happens on a back-navigation to
  // /login after a successful sign-in.
  if (session) {
    return (
      <Navigate
        to={session.role_entity.onboarding_step === 0 ? '/dashboard' : '/onboarding'}
        replace
      />
    );
  }

  const isPhone = identifierType === 'phone';
  const busy = isSubmitting || unlocking;

  // The `choose_workspace` step: the password is proven, nothing is installed
  // yet, and the ticket is the only thing in hand.
  if (choice) {
    return (
      <AuthShell title={t('workspace.title')} subtitle={t('workspace.subtitle')}>
        <WorkspacePicker
          workspaces={choice.workspaces}
          pending={picking}
          onPick={(ws) => void pickWorkspace(ws)}
        />
        <Button
          type="button"
          variant="ghost"
          className="mt-3 w-full gap-1.5 text-muted-foreground"
          disabled={picking !== null}
          onClick={() => setChoice(null)}
        >
          <ArrowLeft className="size-4 rtl:rotate-180" />
          {t('workspace.back')}
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t('login.title')}
      subtitle={t('login.subtitle')}
      footer={
        <>
          {t('login.noAccount')} <AuthLink to="/register">{t('login.createAccount')}</AuthLink>
        </>
      }
    >
      {/* Why the session ended, when we brought them here. Suppressed once they
          have actually tried to sign in — at that point `apiError` is the newer
          and more relevant answer, and stacking two red boxes reads as two
          faults. */}
      {!apiError && signedOutMessage && <AuthError message={signedOutMessage} />}
      <AuthError message={apiError} />
      {handoffElsewhere && (
        <AuthError
          message={t('workspace.handoffNoUrl', { app: t(handoffAppKey(handoffElsewhere.app)) })}
        />
      )}
      {/* Nothing to open in this app — a way to where the person's account is:
          one entry per app the server named, else the generic link. */}
      {elsewhere && elsewhere.apps.length > 0 && <ElsewhereApps apps={elsewhere.apps} />}
      {elsewhere?.refusal === 'customer_only' && elsewhere.apps.length === 0 && (
        <Button
          type="button"
          variant="outline"
          className="mb-4 h-11 w-full"
          onClick={() => void openExternal(MAIN_SITE_LINKS.market)}
        >
          <ShoppingBag className="size-4" />
          {t('shopper.storefront')}
        </Button>
      )}
      {elsewhere?.refusal === 'other_app' && elsewhere.apps.length === 0 && (
        <Button
          type="button"
          variant="outline"
          className="mb-4 h-11 w-full"
          onClick={() => void openExternal(mainSiteLoginUrl())}
        >
          <ExternalLink className="size-4 rtl:-scale-x-100" />
          {t('shopper.otherApp')}
        </Button>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Phone or email — the server takes either in one field, but the two
            need different inputs, so the form asks rather than guesses. Phone
            leads because it is the identifier every agency has: registration
            requires a number and leaves email optional. */}
        <Controller
          control={control}
          name="identifier_type"
          render={({ field }) => (
            <Tabs
              value={field.value}
              onValueChange={(next) => {
                field.onChange(next);
                // The old value is meaningless in the other mode — an E.164
                // number is not an email, and leaving it behind would submit a
                // phone as an email or vice versa.
                setValue('identifier', '', { shouldValidate: false });
              }}
            >
              {/* Height on the list, not the triggers: they are `h-full` by
                  default and sit inside the list's own 1-unit padding. Matched
                  to the 44px fields below it. */}
              <TabsList className="grid h-11 w-full grid-cols-2">
                <TabsTrigger value="phone">{t('login.usePhone')}</TabsTrigger>
                <TabsTrigger value="email">{t('login.useEmail')}</TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        />

        <div className="space-y-1.5">
          <FieldLabel htmlFor="identifier" required>
            {isPhone ? t('login.phone') : t('login.email')}
          </FieldLabel>

          <Controller
            control={control}
            name="identifier"
            render={({ field }) =>
              isPhone ? (
                // Emits E.164 directly, so nothing downstream re-normalises.
                <PhoneInput
                  id="identifier"
                  className="h-11"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  hasError={Boolean(errors.identifier)}
                  describedBy="identifier-message"
                />
              ) : (
                <Input
                  id="identifier"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={t('login.emailPlaceholder')}
                  className="h-11"
                  aria-invalid={Boolean(errors.identifier)}
                  aria-describedby="identifier-message"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                />
              )
            }
          />

          <FieldMessage
            id="identifier-message"
            error={errors.identifier?.message}
            hint={isPhone ? t('login.phoneHint') : t('login.emailHint')}
          />
        </div>

        <PasswordField
          id="password"
          label={t('login.password')}
          placeholder={t('login.passwordPlaceholder')}
          autoComplete="current-password"
          error={errors.password?.message}
          registration={register('password')}
        />

        {/* In the card, under the field it is about, rather than down in the
            page footer beside "create an account": it is a recovery path for the
            form already on screen, not a second destination. */}
        <div className="flex justify-end">
          <AuthLink to="/forgot-password">{t('login.forgotPassword')}</AuthLink>
        </div>

        {biometry?.canOptIn && (
          <BiometricOptIn
            kind={biometry.kind}
            checked={remember}
            onCheckedChange={setRemember}
            disabled={busy}
          />
        )}

        {/* Disabled while in flight: the credential bucket is 20/min/IP and a
            double-submit spends two of them for one sign-in. */}
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {isSubmitting && <Loader2 className="size-4 animate-spin" />}
          {t('login.submit')}
        </Button>
      </form>

      {biometry?.offer && (
        <BiometricSignInButton
          status={biometry}
          busy={busy}
          error={biometricError}
          onUnlock={() => void onBiometricSignIn()}
        />
      )}
    </AuthShell>
  );
}

type ElsewhereKind = 'vendor' | 'agent' | 'customer' | 'other';

const ELSEWHERE_ICON: Record<ElsewhereKind, LucideIcon> = {
  vendor: Store,
  agent: Bike,
  customer: ShoppingBag,
  other: ExternalLink,
};

function elsewhereKind(app: string): ElsewhereKind {
  return app === 'vendor' || app === 'agent' || app === 'customer' ? app : 'other';
}

/**
 * The apps a sign-in refusal named (`details.apps`): a button to each one's
 * plain sign-in address, or — when the server has no address for it — the app
 * named in plain text. The link carries no code; the person signs in again there.
 */
function ElsewhereApps({ apps }: { apps: ElsewhereApp[] }) {
  const { t } = useTranslation('auth');
  return (
    <div className="mb-4 space-y-2">
      {apps.map(({ app, url }) => {
        const kind = elsewhereKind(app);
        const Icon = ELSEWHERE_ICON[kind];
        const name = t(handoffAppKey(app));
        return url ? (
          <Button
            key={app}
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => void openExternal(url)}
          >
            <Icon className={kind === 'other' ? 'size-4 rtl:-scale-x-100' : 'size-4'} />
            {t(`shopper.open.${kind}`)}
          </Button>
        ) : (
          <p
            key={app}
            className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground"
          >
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {kind === 'customer'
              ? t('shopper.noUrl.customer', { app: name })
              : t('shopper.noUrl.workspace', { app: name })}
          </p>
        );
      })}
    </div>
  );
}
