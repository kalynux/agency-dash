import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Bell, Building2, Globe, LogOut } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { ErrorState, LoadingState } from '@/components/common/state-views';
import { SectionHeading } from '@/components/common/InfoHint';
import { sectionGroupClass, sectionSurfaceClass } from '@/components/layout/PageContainer';
import { useResource } from '@/hooks/useResource';
import { useLanguage } from '@/i18n/useLanguage';
import { normalizeLanguage, type LanguageCode } from '@/i18n/config';
import { getApiErrorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { TIMEZONES } from '@/lib/timezones';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { connectionsService } from '@/services/connections.service';
import { usePushRegistration } from '@/hooks/usePushRegistration';
import { ChannelSetupDialog } from '@/components/agency-settings/notifications/ChannelSetupDialog';
import type { MessagingChannel } from '@/types/connection.types';
import { teamMeService } from '@/services/team.service';
import { useTeamContext } from '@/store/teamContext.store';
import type { TeamMembership, TeamPersonalSettings } from '@/types/team.types';

/** "Use the agency's" in a Select, which cannot hold an empty value. */
const BUSINESS_DEFAULT = '__business__';

/**
 * Account → Profile for a TEAM MEMBER. The agency's profile is the owner's
 * (and `GET /agency/profile` needs `magazin.edit` anyway); what is the
 * person's own here is their seat: who they work for and as what, the language
 * and time zone their copies arrive in, the opt-in for the agency's WhatsApp /
 * Telegram / email channel, and leaving. Their sign-in email, phone and
 * password are on Security — those routes act on the person's own account.
 */
export function TeamSeatSettings() {
  const { t } = useTranslation(['team', 'common']);
  const { context } = useTeamContext();
  const seats = useResource(() => teamMeService.memberships(), []);
  const seat = seats.data?.find((m) => m.workspaceId === context?.workspaceId) ?? null;

  if (seats.isLoading && !seats.data) return <LoadingState />;
  if (seats.error && !seats.data) return <ErrorState error={seats.error} onRetry={() => void seats.refetch()} />;
  if (!seat) return <ErrorState error={null} title={t('seat.notFound')} onRetry={() => void seats.refetch()} />;

  return <SeatForm seat={seat} onChanged={(next) => seats.setData((list) => list?.map((m) => (m.id === next.id ? next : m)) ?? list)} />;
}

function SeatForm({ seat, onChanged }: { seat: TeamMembership; onChanged: (seat: TeamMembership) => void }) {
  const { t } = useTranslation(['team', 'common']);
  const { languages, setLanguage } = useLanguage();
  const [saving, setSaving] = useState<keyof TeamPersonalSettings | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const connections = useResource(() => connectionsService.list(), []);
  const connected = (connections.data ?? []).some((c) => c.connected);
  const push = usePushRegistration();
  const [setupChannel, setSetupChannel] = useState<MessagingChannel | null>(null);

  const save = async (patch: Partial<TeamPersonalSettings>, field: keyof TeamPersonalSettings) => {
    setSaving(field);
    try {
      const personal = await teamMeService.updateSettings(patch);
      onChanged({ ...seat, personal });
      if (field === 'language') setLanguage(normalizeLanguage(personal.language ?? undefined));
      toast.success(t('seat.saved'));
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className={sectionGroupClass}>
      <Card className={sectionSurfaceClass}>
        <SectionHeading icon={Building2} title={t('seat.title')} description={t('seat.description')} short={t('seat.short')} />
        <CardContent className="space-y-1 max-md:px-0">
          <p className="text-lg font-semibold">{seat.businessName}</p>
          {seat.roleLabels.length > 0 && <p className="text-sm text-muted-foreground">{seat.roleLabels.join(' · ')}</p>}
          {seat.joinedAt && (
            <p className="text-xs text-muted-foreground">{t('seat.joined', { date: formatDate(seat.joinedAt) })}</p>
          )}
          <p className="pt-2 text-xs text-muted-foreground">
            {t('seat.signInHint')}{' '}
            <Link to="/dashboard/account/security" className="underline">
              {t('seat.securityLink')}
            </Link>
          </p>
        </CardContent>
      </Card>

      <Card className={sectionSurfaceClass}>
        <SectionHeading icon={Bell} title={t('seat.notificationsTitle')} description={t('seat.notificationsDescription')} short={t('seat.notificationsShort')} />
        <CardContent className="space-y-3 max-md:px-0">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="seat-opt-in" className="text-sm font-normal">
              {t('seat.optIn')}
            </Label>
            <Switch
              id="seat-opt-in"
              checked={seat.personal.notificationOptIn}
              disabled={saving !== null}
              onCheckedChange={(on) => void save({ notificationOptIn: on }, 'notificationOptIn')}
            />
          </div>
          {seat.personal.notificationOptIn && connections.data && !connected && (
            <p className="text-xs text-warning">{t('seat.notConnected')}</p>
          )}
          {/* The person's OWN WhatsApp / Telegram — where the agency's channel
              reaches them once they opt in. Personal routes, so a team member
              connects here; the agency's switches stay the owner's. */}
          <div className="divide-y rounded-xl border">
            {(['whatsapp', 'telegram'] as const).map((channel) => {
              const isConnected = (connections.data ?? []).some((c) => c.channel === channel && c.connected);
              return (
                <div key={channel} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{t(`seat.channels.${channel}`)}</p>
                    <p className="text-xs text-muted-foreground">
                      {isConnected ? t('seat.channels.connected') : t('seat.channels.notConnected')}
                    </p>
                  </div>
                  {!isConnected && (
                    <Button size="sm" variant="outline" onClick={() => setSetupChannel(channel)}>
                      {t('seat.channels.connect')}
                    </Button>
                  )}
                </div>
              );
            })}
            <div className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t('seat.push.title')}</p>
                <p className="text-xs text-muted-foreground">
                  {push.status === 'registered'
                    ? t('seat.push.on')
                    : push.status === 'unsupported' || push.status === 'unconfigured' || push.status === 'denied'
                      ? t('seat.push.unavailable')
                      : t('seat.push.off')}
                </p>
              </div>
              {push.status === 'registered' ? (
                <Button size="sm" variant="outline" disabled={push.isBusy} onClick={push.disable}>
                  {t('seat.push.disable')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    push.isBusy ||
                    push.status === 'unsupported' ||
                    push.status === 'unconfigured' ||
                    push.status === 'denied'
                  }
                  onClick={push.enable}
                >
                  {t('seat.push.enable')}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className={sectionSurfaceClass}>
        <SectionHeading icon={Globe} title={t('seat.localizationTitle')} description={t('seat.localizationDescription')} short={t('seat.localizationShort')} />
        <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-4 max-md:px-0">
          <div className="space-y-2">
            <Label htmlFor="seat-language">{t('seat.language')}</Label>
            <Select
              value={seat.personal.language ?? BUSINESS_DEFAULT}
              onValueChange={(v) =>
                void save({ language: v === BUSINESS_DEFAULT ? null : (v as LanguageCode) }, 'language')
              }
              disabled={saving !== null}
            >
              <SelectTrigger id="seat-language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BUSINESS_DEFAULT}>{t('seat.businessDefault')}</SelectItem>
                {languages.map((l) => (
                  <SelectItem key={l.code} value={l.code} lang={l.code} dir={l.dir}>
                    {l.nativeName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="seat-timezone">{t('seat.timezone')}</Label>
            <Select
              value={seat.personal.timezone ?? BUSINESS_DEFAULT}
              onValueChange={(v) => void save({ timezone: v === BUSINESS_DEFAULT ? null : v }, 'timezone')}
              disabled={saving !== null}
            >
              <SelectTrigger id="seat-timezone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BUSINESS_DEFAULT}>{t('seat.businessDefault')}</SelectItem>
                {TIMEZONES.map((tz) => (
                  <SelectItem key={tz.value} value={tz.value}>
                    {tz.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card className={sectionSurfaceClass}>
        <SectionHeading icon={LogOut} title={t('seat.leaveTitle')} description={t('seat.leaveDescription')} short={t('seat.leaveShort')} />
        <CardContent className="max-md:px-0">
          <Button variant="outline" className="text-destructive" onClick={() => setLeaveOpen(true)}>
            {t('seat.leave', { business: seat.businessName })}
          </Button>
        </CardContent>
      </Card>

      <LeaveDialog seat={seat} open={leaveOpen} onOpenChange={setLeaveOpen} />
      <ChannelSetupDialog
        channel={setupChannel}
        verified={false}
        onRefresh={async () => {
          const list = await connectionsService.list();
          connections.setData(list);
          return list.some((c) => c.channel === setupChannel && c.connected);
        }}
        onClose={() => setSetupChannel(null)}
      />
    </div>
  );
}

function LeaveDialog({
  seat,
  open,
  onOpenChange,
}: {
  seat: TeamMembership;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation(['team', 'common']);
  const { logout } = useOnboarding();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Closing clears the last refusal, so reopening starts clean.
  const change = (next: boolean) => {
    if (!next) setError(null);
    onOpenChange(next);
  };

  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      await teamMeService.leave(seat.id);
      // This session's next request would be refused (AUTH_TEAM_MEMBER_REMOVED);
      // end it ourselves so the way out reads as a choice, not an error.
      toast.success(t('seat.left', { business: seat.businessName }));
      await logout();
    } catch (err) {
      setError(getApiErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={change}
      disableClose={busy}
      title={t('seat.leaveConfirmTitle', { business: seat.businessName })}
      description={t('seat.leaveConfirmBody')}
      mobileClassName="h-auto max-h-[92dvh]"
      footer={
        <>
          <Button variant="outline" onClick={() => change(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button variant="destructive" onClick={leave} disabled={busy}>
            {busy && <Spinner className="me-2 size-4" />}
            {t('seat.leaveConfirm')}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <span />
      )}
    </ResponsiveModal>
  );
}
