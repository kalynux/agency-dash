import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ChevronRight, Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';

import { PhoneInput } from '@/components/common/PhoneInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useAccountStanding } from '@/hooks/useAccountStanding';
import { getApiErrorMessage } from '@/lib/errors';
import { formatTime } from '@/lib/format';
import { formatPhoneDisplay, isValidPhone } from '@/lib/phone';
import { SUPPORT_EMAIL } from '@/lib/support';
import { OnboardingLayout } from '@/onboarding/OnboardingLayout';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { RESEND_COOLDOWN_SECONDS, readSendRefusal, unmaskPhone } from '@/onboarding/whatsapp-step';
import { contactService } from '@/services/contact.service';
import { phoneVerificationService } from '@/services/phone-verification.service';
import { ApiError } from '@/types/api';
import { CODE_DESTROYING_ERRORS, readAttemptsLeft } from '@/types/phone-verification.types';

const CODE_LENGTH = 6;
const FORM_ID = 'confirm-whatsapp-form';

/** `send` — show the number. `code` — type the code. `number` — correct the number. */
type Phase = 'send' | 'code' | 'number';

const hasCode = (err: unknown, code: string) => err instanceof ApiError && err.code === code;

/**
 * "Confirm your WhatsApp number" — the first part of onboarding, in front of
 * step 1. Rendered by `OnboardingRouter`; the rules are in `whatsapp-step.ts`.
 *
 * One screen, one main button, three short phases. Account → Security has the
 * same flow as a settings row (`ContactChangeCard`) over the same services.
 *
 * ⛔ A refused send never says "message our WhatsApp bot": the server has tried
 * every route by then (api-doc/me/phone-verification.md).
 */
export function ConfirmWhatsApp() {
    const { t } = useTranslation(['onboarding', 'account', 'common']);
    const { session, whatsAppStep, postponeWhatsAppStep, finishWhatsAppStep } = useOnboarding();
    const { awaitingActivation, nameSet } = useAccountStanding();
    const canPostpone = whatsAppStep.state === 'show' && whatsAppStep.canPostpone;

    const [loading, setLoading] = useState(true);
    const [phase, setPhase] = useState<Phase>('send');
    const [busy, setBusy] = useState<null | 'send' | 'confirm' | 'number'>(null);
    const [formError, setFormError] = useState<string | null>(null);

    // ── The number ────────────────────────────────────────────────────────────
    const [masked, setMasked] = useState<string | null>(null);
    /** A change waits for its code, so the code proves the new number. */
    const [changePending, setChangePending] = useState(false);
    /** The number as typed here — the one case where the full number is certain. */
    const [typedNumber, setTypedNumber] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [numberError, setNumberError] = useState<string | null>(null);
    /** The account has no number: nothing to go back to from the number field. */
    const [noNumber, setNoNumber] = useState(false);

    // ── The code ──────────────────────────────────────────────────────────────
    const [code, setCode] = useState('');
    const [codeError, setCodeError] = useState<string | null>(null);
    const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
    /** Set while a code sent to the number on screen is live. */
    const [expiresAt, setExpiresAt] = useState<string | null>(null);
    /** See `readSendRefusal`: false once the number changed after the last code. */
    const codeMatchesNumber = useRef(true);

    // ── Waiting and refusals ──────────────────────────────────────────────────
    const [cooldownEndsAt, setCooldownEndsAt] = useState(0);
    const [now, setNow] = useState(() => Date.now());
    const [deliveryError, setDeliveryError] = useState<string | null>(null);
    /** Support is offered from the second refusal in a row, as the doc asks. */
    const [deliveryFailures, setDeliveryFailures] = useState(0);

    const cooldownLeft = Math.max(0, Math.ceil((cooldownEndsAt - now) / 1000));
    const startCooldown = (seconds: number) => {
        setCooldownEndsAt(Date.now() + seconds * 1000);
        setNow(Date.now());
    };

    useEffect(() => {
        if (cooldownEndsAt <= Date.now()) return;
        const id = setInterval(() => {
            setNow(Date.now());
            if (Date.now() >= cooldownEndsAt) clearInterval(id);
        }, 1000);
        return () => clearInterval(id);
    }, [cooldownEndsAt]);

    useEffect(() => {
        let cancelled = false;
        phoneVerificationService
            .getState()
            .then((state) => {
                if (cancelled) return;
                setMasked(state.phoneMasked);
                setChangePending(state.completesPendingChange);
                if (!state.phoneMasked) {
                    setNoNumber(true);
                    setPhase('number');
                } else if (state.pending) {
                    // Reading the code means leaving for WhatsApp, and a phone may
                    // drop this page meanwhile. Back here, the code still works.
                    setExpiresAt(state.expiresAt);
                    setPhase('code');
                }
            })
            // The server picks the number to send to, so the button works without it.
            .catch(() => undefined)
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const fullNumber =
        typedNumber ??
        (changePending
            ? null
            : unmaskPhone(masked, [session?.user.login_phone, session?.role_entity.phone]));
    const phone = fullNumber ? formatPhoneDisplay(fullNumber) : masked;

    const clearCode = () => {
        setCode('');
        setCodeError(null);
        setAttemptsLeft(null);
    };

    const sendCode = async () => {
        setBusy('send');
        setFormError(null);
        setDeliveryError(null);
        try {
            const result = await phoneVerificationService.request();
            codeMatchesNumber.current = true;
            setMasked(result.phoneMasked);
            setExpiresAt(result.expiresAt);
            startCooldown(RESEND_COOLDOWN_SECONDS);
            setDeliveryFailures(0);
            clearCode();
            setPhase('code');
        } catch (err) {
            const refusal = readSendRefusal(err, codeMatchesNumber.current);
            switch (refusal.kind) {
                case 'delivery':
                    setDeliveryError(getApiErrorMessage(err));
                    setDeliveryFailures((n) => n + 1);
                    break;
                case 'wait':
                    startCooldown(refusal.seconds);
                    setPhase(refusal.codeWaiting ? 'code' : 'send');
                    break;
                case 'noNumber':
                    setNoNumber(true);
                    setPhase('number');
                    break;
                default:
                    setFormError(getApiErrorMessage(err));
            }
        } finally {
            setBusy(null);
        }
    };

    const submitCode = async (value: string) => {
        if (busy !== null || value.length !== CODE_LENGTH) return;
        setBusy('confirm');
        setCodeError(null);
        setAttemptsLeft(null);
        try {
            const result = await phoneVerificationService.confirm(value);
            if (await finishWhatsAppStep(result)) {
                toast.success(t('account:contact.phone.verify.verifiedToast'));
                return;
            }
            // Accepted, yet the server still wants the number: the code is spent.
            clearCode();
            setExpiresAt(null);
            setCooldownEndsAt(0);
            setPhase('send');
            setFormError(t('whatsapp.stillUnconfirmed'));
        } catch (err) {
            setCode('');
            setCodeError(getApiErrorMessage(err));
            if (err instanceof ApiError) {
                setAttemptsLeft(readAttemptsLeft(err.details) ?? null);
                // The code is gone, and its wait with it: offer a new one at once.
                if (CODE_DESTROYING_ERRORS.has(err.code)) {
                    setExpiresAt(null);
                    setCooldownEndsAt(0);
                }
            }
        } finally {
            setBusy(null);
        }
    };

    const openNumber = () => {
        setDraft('');
        setNumberError(null);
        setFormError(null);
        setDeliveryError(null);
        setPhase('number');
    };

    /**
     * Ask for the change. Returns whether the number to confirm is a different
     * one from before; throws what the server refused.
     */
    const changeNumber = async (): Promise<boolean> => {
        try {
            await contactService.changePhone({ phone: draft });
            setChangePending(true);
            return draft !== typedNumber;
        } catch (err) {
            // They typed the number the account already has. With no change waiting
            // that is simply "yes, this one"; otherwise it means going back to it,
            // which is dropping the change.
            if (!hasCode(err, 'CONTACT_CHANGE_SAME_IDENTIFIER')) throw err;
            if (!changePending) return false;
            try {
                await contactService.cancelPhoneChange();
            } catch (cancelErr) {
                if (!hasCode(cancelErr, 'CONTACT_CHANGE_NOT_PENDING')) throw cancelErr;
            }
            setChangePending(false);
            return true;
        }
    };

    const submitNumber = async () => {
        if (busy !== null || !isValidPhone(draft)) return;
        setBusy('number');
        setNumberError(null);
        try {
            if (await changeNumber()) {
                codeMatchesNumber.current = false;
                setExpiresAt(null);
            }
        } catch (err) {
            setNumberError(getApiErrorMessage(err));
            setBusy(null);
            return;
        }
        setTypedNumber(draft);
        setNoNumber(false);
        clearCode();
        setPhase('send');
        // `PATCH /me/phone` sends nothing by itself, so the code is asked for here.
        await sendCode();
    };

    // ── The buttons ───────────────────────────────────────────────────────────

    const primaryClass = 'w-full h-12 rounded-xl font-semibold gap-2';
    const secondaryClass = 'w-full h-11 text-sm text-muted-foreground hover:text-foreground';

    const ctaSlot = (
        <div className="md:px-6 md:pb-6 md:pt-2 space-y-2">
            {phase === 'send' && (
                <Button
                    type="button"
                    disabled={loading || busy !== null || cooldownLeft > 0}
                    onClick={() => void sendCode()}
                    className={primaryClass}
                >
                    {busy === 'send' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {cooldownLeft > 0
                        ? t('whatsapp.sendIn', { seconds: cooldownLeft })
                        : deliveryError
                          ? t('common:actions.retry')
                          : t('whatsapp.send')}
                    {busy === null && cooldownLeft === 0 && !deliveryError && (
                        <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                    )}
                </Button>
            )}
            {phase === 'code' && (
                <Button
                    type="submit"
                    form={FORM_ID}
                    disabled={busy !== null || code.length !== CODE_LENGTH}
                    className={primaryClass}
                >
                    {busy === 'confirm' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t('whatsapp.confirm')}
                </Button>
            )}
            {phase === 'number' && (
                <Button
                    type="submit"
                    form={FORM_ID}
                    disabled={busy !== null || !isValidPhone(draft)}
                    className={primaryClass}
                >
                    {busy !== null && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t('whatsapp.send')}
                </Button>
            )}
            {/* One way out at a time: Cancel while correcting the number, Later otherwise. */}
            {phase === 'number' && !noNumber ? (
                <Button
                    type="button"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => setPhase(expiresAt ? 'code' : 'send')}
                    className={secondaryClass}
                >
                    {t('common:actions.cancel')}
                </Button>
            ) : (
                canPostpone && (
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={busy !== null}
                        onClick={postponeWhatsAppStep}
                        className={secondaryClass}
                    >
                        {t('whatsapp.later')}
                    </Button>
                )
            )}
        </div>
    );

    const wrongNumber = (
        <Button
            type="button"
            variant="link"
            disabled={busy !== null}
            onClick={openNumber}
            className="h-10 p-0 text-sm"
        >
            {t('whatsapp.wrongNumber')}
        </Button>
    );

    const title =
        phase === 'code'
            ? t('whatsapp.codeTitle')
            : phase === 'number'
              ? t('whatsapp.numberTitle')
              : t('whatsapp.title');
    const description =
        phase === 'code'
            ? phone
                ? t('account:contact.phone.verify.sentTo', { phone })
                : t('whatsapp.codeSent')
            : phase === 'number'
              ? t('whatsapp.numberDescription')
              : // Only promised when the code really is all that is missing.
                awaitingActivation && nameSet
                ? t('whatsapp.descriptionActivates')
                : t('whatsapp.description');

    return (
        <OnboardingLayout ctaSlot={ctaSlot}>
            <div className="md:px-6 md:pt-6 pb-3 md:pb-4 border-b border-border/60">
                <div className="flex items-center gap-2 mb-1">
                    <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
                        <MessageCircle className="w-4 h-4 text-primary" />
                    </div>
                    <h1 className="text-lg font-bold text-foreground">{title}</h1>
                </div>
                <p className="text-sm text-muted-foreground">{description}</p>
            </div>

            <div className="md:px-6 pt-5 pb-6 space-y-4">
                {formError && (
                    <div
                        role="alert"
                        className="p-3 text-sm bg-destructive/10 text-destructive rounded-lg border border-destructive/30"
                    >
                        {formError}
                    </div>
                )}

                {phase === 'send' &&
                    (loading ? (
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-32" />
                            <Skeleton className="h-7 w-52" />
                        </div>
                    ) : (
                        <div>
                            {phone && (
                                <>
                                    <p className="text-sm text-muted-foreground">{t('whatsapp.numberLabel')}</p>
                                    {/* `ltr`: a phone number reads left to right in Arabic too. */}
                                    <p dir="ltr" className="text-xl font-semibold tabular-nums rtl:text-end">
                                        {phone}
                                    </p>
                                </>
                            )}
                            {wrongNumber}
                        </div>
                    ))}

                {phase === 'code' && (
                    <form
                        id={FORM_ID}
                        noValidate
                        onSubmit={(e) => {
                            e.preventDefault();
                            void submitCode(code);
                        }}
                        className="space-y-3"
                    >
                        <div className="space-y-2">
                            <Label htmlFor="whatsapp-code">{t('account:contact.phone.verify.codeLabel')}</Label>
                            <Input
                                id="whatsapp-code"
                                value={code}
                                onChange={(e) => {
                                    // Digits only, so a pasted "123 456" works.
                                    const next = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
                                    setCode(next);
                                    setCodeError(null);
                                    // Sent on the sixth digit: on a phone the keyboard
                                    // hides the button bar.
                                    if (next.length === CODE_LENGTH && next !== code) void submitCode(next);
                                }}
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                enterKeyHint="done"
                                autoFocus
                                placeholder={t('account:contact.phone.verify.codePlaceholder')}
                                aria-invalid={!!codeError}
                                aria-describedby={codeError ? 'whatsapp-code-error' : undefined}
                                // Not `disabled`: that would drop the focus and close the keyboard.
                                readOnly={busy === 'confirm'}
                                className="h-14 max-w-[15rem] text-center indent-[0.35em] font-mono text-2xl md:text-2xl tracking-[0.35em] placeholder:text-muted-foreground/40"
                            />
                            {codeError ? (
                                <p id="whatsapp-code-error" role="alert" className="text-sm text-destructive">
                                    {codeError}
                                    {attemptsLeft !== null &&
                                        ` ${t('account:contact.phone.verify.attemptsLeft', { count: attemptsLeft })}`}
                                </p>
                            ) : (
                                expiresAt && (
                                    <p className="text-sm text-muted-foreground">
                                        {t('whatsapp.codeExpires', { time: formatTime(expiresAt) })}
                                    </p>
                                )
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-6">
                            <Button
                                type="button"
                                variant="link"
                                disabled={busy !== null || cooldownLeft > 0}
                                onClick={() => void sendCode()}
                                className="h-10 p-0 text-sm tabular-nums"
                            >
                                {busy === 'send' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                {cooldownLeft > 0
                                    ? t('account:contact.phone.verify.resendIn', { seconds: cooldownLeft })
                                    : t('account:contact.phone.verify.resend')}
                            </Button>
                            {wrongNumber}
                        </div>
                    </form>
                )}

                {phase === 'number' && (
                    <form
                        id={FORM_ID}
                        noValidate
                        onSubmit={(e) => {
                            e.preventDefault();
                            void submitNumber();
                        }}
                        className="space-y-2"
                    >
                        <Label htmlFor="whatsapp-number">{t('whatsapp.numberLabel')}</Label>
                        <PhoneInput
                            id="whatsapp-number"
                            variant="onboarding"
                            value={draft}
                            onChange={(next) => {
                                setDraft(next);
                                setNumberError(null);
                            }}
                            hasError={!!numberError}
                            describedBy={numberError ? 'whatsapp-number-error' : undefined}
                            disabled={busy !== null}
                            autoFocus
                        />
                        {numberError && (
                            <p id="whatsapp-number-error" role="alert" className="text-sm text-destructive">
                                {numberError}
                            </p>
                        )}
                    </form>
                )}

                {/* A warning, not an error: a refused send is temporary, and a code
                    that arrived earlier still works. */}
                {deliveryError && (
                    <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-900 dark:border-warning-900 dark:bg-warning-950/40 dark:text-warning-200"
                    >
                        <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                        <div className="space-y-1">
                            <p>{deliveryError}</p>
                            {deliveryFailures > 1 && (
                                <p>
                                    {t('whatsapp.support')}{' '}
                                    <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium underline">
                                        {SUPPORT_EMAIL}
                                    </a>
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </OnboardingLayout>
    );
}
