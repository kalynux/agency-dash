import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Building2, CheckCircle2, Loader2, LogIn, XCircle } from 'lucide-react';
import { AuthError, AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { PasswordInput } from '@/components/ui/password-input';
import { LegalLink } from '@/components/common/LegalLink';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { authService } from '@/services/auth.service';
import { teamInvitationService } from '@/services/team.service';
import { mainSiteLoginUrl } from '@/config/mainSite';
import { getApiErrorMessage, getErrorCode, getFieldErrorMessage } from '@/lib/errors';
import { resolveFileUrl } from '@/services/files.service';
import { formatDate } from '@/lib/format';
import { openHandoff } from '@/lib/handoff';
import { useLanguage } from '@/i18n/useLanguage';
import { isNative } from '@/platform/env';
import { ApiError } from '@/types/api';
import type { TeamInvitationPreview } from '@/types/team.types';
import type { WorkspaceId } from '@/types/workspace.types';

// ─── The invitee's page — `/team-invitation?token=…` (O-11) ──────────────────
//
// The link in the invitation email. The token is the credential, like a
// password-reset link: it is read once, kept in this tab's sessionStorage and
// taken out of the address bar at once, so it is never in history, a
// screenshot or a Referer — and so it survives the trip to the main site's
// sign-in and back (`?return=` names this page, never the token).
//
// Three ways forward, decided by the preview's `accountExists`:
//   • no account  → create a password here (`register`, terms required) and
//                   enter the agency with the ticket that answers;
//   • an account  → `accept` with a session of exactly the invited address,
//                   then switch into the new seat. Without a session: the
//                   browser signs in on the main site and comes back; the
//                   phone app signs in right here;
//   • decline     → either way.

const TOKEN_KEY = 'wi-agency:team-invitation';
const INVITATION_PATH = '/team-invitation';

function takeToken(): string | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('token');
  if (fromUrl) {
    try {
      sessionStorage.setItem(TOKEN_KEY, fromUrl);
    } catch {
      // Private mode without storage: the token still works for this visit.
    }
    url.searchParams.delete('token');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    return fromUrl;
  }
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function forgetToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // nothing to forget
  }
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; preview: TeamInvitationPreview }
  | { kind: 'declined' };

export function TeamInvitation() {
  const { t } = useTranslation(['team', 'auth']);
  const { language } = useLanguage();
  const [token] = useState(takeToken);
  const [phase, setPhase] = useState<Phase>(token ? { kind: 'loading' } : { kind: 'invalid' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const preview = await teamInvitationService.preview(token, language);
        if (!cancelled) setPhase({ kind: 'ready', preview });
      } catch (err) {
        if (cancelled) return;
        if (getErrorCode(err) === 'TEAM_INVITE_NOT_FOUND') {
          forgetToken();
          setPhase({ kind: 'invalid' });
        } else {
          setPhase({ kind: 'error', message: getApiErrorMessage(err) });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, language, attempt]);

  if (phase.kind === 'loading') {
    return (
      <AuthShell title={t('invitation.title')}>
        <div className="flex justify-center py-10">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      </AuthShell>
    );
  }

  if (phase.kind === 'invalid' || phase.kind === 'declined') {
    return (
      <AuthShell title={phase.kind === 'declined' ? t('invitation.declinedTitle') : t('invitation.invalidTitle')}>
        <div className="space-y-5 text-center">
          <XCircle className="mx-auto size-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {phase.kind === 'declined' ? t('invitation.declinedBody') : t('invitation.invalidBody')}
          </p>
        </div>
      </AuthShell>
    );
  }

  if (phase.kind === 'error') {
    return (
      <AuthShell title={t('invitation.title')}>
        <AuthError message={phase.message} />
        <Button className="h-11 w-full" onClick={() => setAttempt((n) => n + 1)}>
          {t('invitation.retry')}
        </Button>
      </AuthShell>
    );
  }

  return (
    <InvitationReady
      token={token!}
      preview={phase.preview}
      onGone={() => {
        forgetToken();
        setPhase({ kind: 'invalid' });
      }}
      onDeclined={() => {
        forgetToken();
        setPhase({ kind: 'declined' });
      }}
    />
  );
}

function InvitationReady({
  token,
  preview,
  onGone,
  onDeclined,
}: {
  token: string;
  preview: TeamInvitationPreview;
  onGone: () => void;
  onDeclined: () => void;
}) {
  const { t } = useTranslation(['team', 'auth']);
  const logoUrl = preview.logo ? resolveFileUrl(preview.logo as never) : null;
  const [declining, setDeclining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decline = async () => {
    setDeclining(true);
    setError(null);
    try {
      await teamInvitationService.decline(token);
      onDeclined();
    } catch (err) {
      if (getErrorCode(err) === 'TEAM_INVITE_NOT_FOUND') onGone();
      else setError(getApiErrorMessage(err));
    } finally {
      setDeclining(false);
    }
  };

  return (
    <AuthShell
      title={t('invitation.joinTitle', { business: preview.businessName })}
      subtitle={
        preview.inviterName
          ? t('invitation.invitedBy', { name: preview.inviterName })
          : t('invitation.invitedGeneric')
      }
    >
      <div className="mb-5 flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-background">
          {logoUrl ? (
            <img src={logoUrl} alt="" className="size-full object-cover" />
          ) : (
            <Building2 className="size-5 text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 text-sm">
          <p className="truncate font-semibold">{preview.businessName}</p>
          {preview.roleLabels.length > 0 && (
            <p className="text-muted-foreground">{t('invitation.asRoles', { roles: preview.roleLabels.join(', ') })}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {t('invitation.validUntil', { date: formatDate(preview.expiresAt) })}
          </p>
        </div>
      </div>

      <AuthError message={error} />

      {preview.accountExists ? (
        <AcceptPanel token={token} preview={preview} onGone={onGone} />
      ) : (
        <RegisterPanel token={token} preview={preview} onGone={onGone} />
      )}

      <Button variant="ghost" className="mt-3 h-11 w-full" onClick={decline} disabled={declining}>
        {declining && <Loader2 className="me-2 size-4 animate-spin" />}
        {t('invitation.decline')}
      </Button>
    </AuthShell>
  );
}

/** Enter the new seat: a fresh agency session, then a full load of the dashboard. */
async function enterSeat(workspaceId: WorkspaceId, onElsewhere: () => void): Promise<void> {
  const result = await authService.switchWorkspace(workspaceId);
  if (result.step === 'signed_in') {
    window.location.assign('/dashboard');
    return;
  }
  if (result.step === 'handoff') {
    if (!openHandoff(result.handoff)) onElsewhere();
    return;
  }
  onElsewhere();
}

function AcceptPanel({
  token,
  preview,
  onGone,
}: {
  token: string;
  preview: TeamInvitationPreview;
  onGone: () => void;
}) {
  const { t } = useTranslation(['team', 'auth']);
  const { logout } = useOnboarding();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [wrongAccount, setWrongAccount] = useState(false);
  const [joined, setJoined] = useState(false);

  const accept = async () => {
    setBusy(true);
    setError(null);
    setWrongAccount(false);
    try {
      const accepted = await teamInvitationService.accept(token);
      forgetToken();
      setJoined(true);
      await enterSeat(accepted.workspaceId, () => navigate('/login', { replace: true }));
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'TEAM_INVITE_NOT_FOUND') {
        onGone();
      } else if (code === 'TEAM_INVITE_ADDRESS_MISMATCH') {
        setWrongAccount(true);
        setError(getApiErrorMessage(err));
      } else if (err instanceof ApiError && err.status === 401) {
        // Nobody is signed in to this app — or not any more.
        setNeedsSignIn(true);
      } else {
        setError(getApiErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  // The browser signs in on the main site and comes back here; `?return=`
  // names this page only — the token waits in sessionStorage.
  const signInOnMainSite = () => {
    window.location.assign(mainSiteLoginUrl(`${window.location.origin}${INVITATION_PATH}`));
  };

  const switchAccount = async () => {
    await logout().catch(() => undefined);
    setWrongAccount(false);
    setError(null);
    setNeedsSignIn(true);
  };

  if (joined) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <CheckCircle2 className="size-8 text-success" />
        <p className="text-sm">{t('invitation.joined')}</p>
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t('invitation.signInWith', { address: preview.maskedAddress })}
      </p>
      <AuthError message={error} />
      {needsSignIn ? (
        isNative ? (
          <NativeSignIn onSignedIn={accept} />
        ) : (
          <Button className="h-11 w-full gap-2" onClick={signInOnMainSite}>
            <LogIn className="size-4" />
            {t('invitation.signInToAccept')}
          </Button>
        )
      ) : (
        <>
          <Button className="h-11 w-full" onClick={accept} disabled={busy}>
            {busy && <Loader2 className="me-2 size-4 animate-spin" />}
            {t('invitation.accept')}
          </Button>
          {wrongAccount && (
            <Button variant="outline" className="h-11 w-full" onClick={switchAccount}>
              {t('invitation.useOtherAccount')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** The phone app has no main site to send people to: sign in right here. */
function NativeSignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const { t } = useTranslation(['team', 'auth']);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!identifier.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      await authService.signInToAccept({ identifier: identifier.trim(), password });
      await onSignedIn();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <AuthError message={error} />
      <div className="space-y-1.5">
        <Label htmlFor="invite-identifier">{t('invitation.identifier')}</Label>
        <Input
          id="invite-identifier"
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="invite-password">{t('invitation.password')}</Label>
        <PasswordInput
          id="invite-password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <Button type="submit" className="h-11 w-full" disabled={busy || !identifier.trim() || !password}>
        {busy && <Loader2 className="me-2 size-4 animate-spin" />}
        {t('invitation.signInAndAccept')}
      </Button>
    </form>
  );
}

/** Password rule of `PasswordStrengthSchema`: 8+, upper, lower, digit, symbol. */
function passwordStrongEnough(value: string): boolean {
  return (
    value.length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value)
  );
}

function RegisterPanel({
  token,
  preview,
  onGone,
}: {
  token: string;
  preview: TeamInvitationPreview;
  onGone: () => void;
}) {
  const { t } = useTranslation(['team', 'auth']);
  const { adoptSession } = useOnboarding();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const submitting = useRef(false);

  const weak = password.length > 0 && !passwordStrongEnough(password);
  const canSubmit = displayName.trim().length > 0 && passwordStrongEnough(password) && terms && !busy;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const registered = await teamInvitationService.register(token, {
        password,
        displayName: displayName.trim(),
        terms_accepted: true,
      });
      forgetToken();
      // The answer is a ticket (no cookie, no tokens): redeem it like a
      // `choose_workspace` sign-in. From here on the address and this password
      // are an ordinary sign-in.
      const entered = await authService.redeemTicket(registered.ticket, registered.workspaceId);
      if (entered.step === 'signed_in') {
        adoptSession(entered.session);
        navigate(entered.session.role_entity.onboarding_step === 0 ? '/dashboard' : '/onboarding', {
          replace: true,
        });
        return;
      }
      navigate('/login', { replace: true });
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'TEAM_INVITE_NOT_FOUND') onGone();
      // A weak password or a missing name names its field; say which.
      else setError(code === 'VALIDATION_ERROR' ? (getFieldErrorMessage(err) ?? getApiErrorMessage(err)) : getApiErrorMessage(err));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">
        {t('invitation.createFor', { address: preview.maskedAddress })}
      </p>
      <AuthError message={error} />
      <div className="space-y-1.5">
        <Label htmlFor="invite-name">{t('invitation.displayName')}</Label>
        <Input
          id="invite-name"
          autoComplete="name"
          maxLength={120}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="invite-new-password">{t('invitation.newPassword')}</Label>
        <PasswordInput
          id="invite-new-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={weak || undefined}
        />
        <p className={weak ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
          {t('invitation.passwordRule')}
        </p>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-start gap-2.5">
          <Checkbox
            id="invite-terms"
            className="mt-0.5"
            checked={terms}
            onCheckedChange={(v) => setTerms(v === true)}
            aria-invalid={(tried && !terms) || undefined}
          />
          <Label htmlFor="invite-terms" className="block text-sm font-normal leading-snug">
            <Trans
              ns="auth"
              i18nKey="register.acceptTerms"
              components={{ terms: <LegalLink doc="terms" />, privacy: <LegalLink doc="privacy" /> }}
            />
          </Label>
        </div>
        {tried && !terms && <p className="text-xs text-destructive">{t('invitation.termsRequired')}</p>}
      </div>
      <Button type="submit" className="h-11 w-full" disabled={busy}>
        {busy && <Loader2 className="me-2 size-4 animate-spin" />}
        {t('invitation.createAndJoin')}
      </Button>
    </form>
  );
}
