import { useTranslation } from 'react-i18next';
import { ChevronDown, Clock, Gauge, Phone, Route, User } from 'lucide-react';
import { SHIPMENT_STATUS_STYLE } from '@/components/shipments/shipment-status';
import { VehicleIcon } from '@/components/agents/VehicleIcon';
import { formatVehicleType } from '@/components/agents/vehicle.constants';
import { PinMark } from '@/components/tracking/PinMark';
import { formatDistance, formatFixAge } from '@/components/tracking/format';
import {
  isActionableCause,
  STALL_CAUSE_NOTE_KEY,
} from '@/components/tracking/stall-cause';
import { useStallDiagnosis } from '@/hooks/useStallDiagnosis';
import { cn } from '@/lib/utils';
import { VerifiedBadge } from '@/components/common/VerifiedBadge';
import { isConclusiveRevoke } from '@/types/tracking.types';
import type {
  AgentLiveFix,
  TrackingBoardAgent,
  TrackingBoardShipment,
  TrackingRevokeReason,
} from '@/types/tracking.types';

/**
 * One agent on the board, as a **collapsed row** until selected.
 *
 * Density is the whole design here: an agent can be carrying fifteen deliveries,
 * and a card that renders all of them at all times turns a roster of four agents
 * into a page of scrolling. So the closed row is the agent's identity card —
 * name, vehicle, phone, signal — and the deliveries plus live telemetry appear
 * only for the selected one.
 */

interface TrackedAgentCardProps {
  agent: TrackingBoardAgent;
  /** Live fix from the socket, if the agent is broadcasting. */
  fix?: AgentLiveFix;
  /**
   * Why the socket dropped this agent's subscription, or `null` if it has not.
   *
   * ⚠ **Not a boolean, deliberately.** All three reasons drop the marker, but
   * only `shipment_completed` says anything about the delivery — the other two
   * mean the server could not confirm us as a viewer and failed closed, which is
   * a statement about our token or about jovi-mall's availability and says
   * nothing whatsoever about the parcel. This card used to render "Tracking
   * ended (shipment finished)" for all three, which is precisely how a dashboard
   * comes to tell an operator a delivery completed because an access token aged
   * out. See api-doc/MIGRATION-2026-08.md § 2.
   */
  revokeReason: TrackingRevokeReason | null;
  isSelected: boolean;
  selectedShipmentId: string | null;
  isDark: boolean;
  onSelectAgent: () => void;
  /** Passing the already-selected shipment id clears the selection. */
  onSelectShipment: (shipmentId: string) => void;
}

function ShipmentRow({
  shipment,
  isActive,
  isDark,
  onSelect,
  eta,
}: {
  shipment: TrackingBoardShipment;
  isActive: boolean;
  isDark: boolean;
  onSelect: () => void;
  eta?: { seconds?: number; metres?: number };
}) {
  const { t } = useTranslation(['tracking', 'shipments']);
  const origin = shipment.origin?.address ?? null;
  const destination = shipment.destination;
  const originText = origin?.label || origin?.formattedAddress || t('shipment.originUnknown');
  const destText =
    destination?.label || destination?.formattedAddress || t('shipment.destinationUnknown');
  const style = SHIPMENT_STATUS_STYLE[shipment.status];
  const extraPickups = Math.max(0, (shipment.origin?.count ?? 1) - 1);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      aria-pressed={isActive}
      title={`${originText} → ${destText}`}
      className={cn(
        'flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-start transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isActive ? 'bg-primary/10 ring-1 ring-primary/40' : 'hover:bg-accent/40',
      )}
    >
      {/* The status is a dot plus a coloured label, not a badge: on a fifteen-row
          list the badge's tint and border are all chrome. Both colours are the
          badge's own, from the shared status map. */}
      {/* <span
        className={cn('mt-[5px] h-2 w-2 shrink-0 rounded-full', style.dot)}
        aria-hidden="true"
      /> */}

      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-mono text-[11px] leading-4">
            {shipment.trackingNumber ?? shipment.orderNumber ?? shipment.shipmentId.slice(-8)}
          </span>
          <span className={cn('shrink-0 text-[10px] font-medium leading-4', style.text)}>
            {t(`shipments:status.${shipment.status}` as 'shipments:status.pending')}
          </span>
        </span>

        {/* Pickup and drop-off are two different places, so they get a rule
            between them — run together they read as one wrapped address. */}
        <span className="mt-1 flex items-stretch gap-1.5 text-[11px] leading-4 text-muted-foreground">
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <PinMark glyph="store" isDark={isDark} height={13} />
            <span className="min-w-0 flex-1 truncate">{originText}</span>
            {/* The start pin is only the FIRST collection point when there are
                several — without this the map silently under-reports the route. */}
            {extraPickups > 0 && (
              <span
                className="shrink-0 rounded bg-muted px-1 text-[9px] font-semibold leading-4"
                title={t('shipment.morePickups', { count: extraPickups })}
              >
                +{extraPickups}
              </span>
            )}
          </span>
          <span className="w-px shrink-0 bg-border" aria-hidden="true" />
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <PinMark glyph="person" isDark={isDark} height={13} />
            <span className="min-w-0 flex-1 truncate">{destText}</span>
          </span>
        </span>

        {isActive && (typeof eta?.seconds === 'number' || typeof eta?.metres === 'number') && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] font-medium leading-4 text-primary">
            {typeof eta.seconds === 'number' && (
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {t('agent.eta', { minutes: Math.round(eta.seconds / 60) })}
              </span>
            )}
            {typeof eta.metres === 'number' && (
              <span className="flex items-center gap-1">
                <Route className="h-3 w-3" />
                {formatDistance(eta.metres)}
              </span>
            )}
          </span>
        )}

        {!shipment.mappable && (
          <span className="mt-0.5 block text-[10px] leading-4 text-warning-700 dark:text-warning-500">
            {t('shipment.notMappable')}
          </span>
        )}
      </span>
    </button>
  );
}

export function TrackedAgentCard({
  agent,
  fix,
  revokeReason,
  isSelected,
  selectedShipmentId,
  isDark,
  onSelectAgent,
  onSelectShipment,
}: TrackedAgentCardProps) {
  const { t } = useTranslation('tracking');
  const count = agent.shipments.length;
  const isRevoked = revokeReason !== null;
  // Only a conclusive revocation may be shown as "Ended". The inconclusive two
  // are dimmer versions of "no signal" — which is exactly what they are: we
  // stopped receiving, and nobody has told us why.
  const isEnded = revokeReason !== null && isConclusiveRevoke(revokeReason);
  const signalLabel = fix ? t('agent.live') : isEnded ? t('agent.ended') : t('agent.noSignal');
  // The sentence under the telemetry row. Each reason gets its own, because the
  // three call for three different reactions from whoever is reading it.
  //
  // `null` is the fifth case and the only one the server has volunteered
  // nothing about: no fix, and no revocation to explain its absence. That one is
  // asked about rather than guessed at — see `diagnosis` below.
  const stateNote = fix
    ? t('agent.updated', { when: formatFixAge(fix.receivedAt) })
    : revokeReason === 'shipment_completed'
      ? t('agent.trackingEnded')
      : revokeReason === 'authorization_expired'
        ? t('agent.trackingReauthorizing')
        : revokeReason === 'authorization_unavailable'
          ? t('agent.trackingUnavailable')
          : null;

  // The unexplained silence, and the one thing on this card that costs a
  // request. It buys nothing for an agent who is reporting or whose
  // subscription was revoked with a reason, so it is not asked for then — a
  // board where everyone is moving issues no requests at all.
  const diagnosis = useStallDiagnosis(agent.agentId, {
    stalled: stateNote === null,
    expanded: isSelected,
  });

  /**
   * What to say about that silence, in priority order: the causes if we have
   * any; "still asking" while the two reads are in flight; and — when both
   * failed, or answered nothing that explains the freeze — an admission that we
   * could not find out, which is at least a fact about us rather than a
   * non-statement about the agent.
   *
   * The old bare "awaiting a position" survives only as the `idle` fallback,
   * which this card cannot actually reach: these notes render only while it is
   * expanded, and an expanded stalled card is `loading` from its first frame.
   */
  const stallNotes: { id: string; text: string; actionable: boolean }[] =
    diagnosis.causes.length > 0
      ? diagnosis.causes.map((cause) => ({
          id: cause,
          text: t(STALL_CAUSE_NOTE_KEY[cause]),
          actionable: isActionableCause(cause),
        }))
      : diagnosis.state === 'loading'
        ? [{ id: 'checking', text: t('agent.causeChecking'), actionable: false }]
        : diagnosis.state === 'idle'
          ? [{ id: 'awaiting', text: t('agent.awaitingPosition'), actionable: false }]
          : [{ id: 'unknown', text: t('agent.causeUnknown'), actionable: false }];

  const notes = stateNote !== null
    ? [{ id: 'state', text: stateNote, actionable: false }]
    : stallNotes;

  return (
    <div
      id={`track-agent-${agent.agentId}`}
      className={cn(
        'overflow-hidden rounded-lg border bg-card transition-colors',
        isRevoked && 'opacity-60',
        isSelected ? 'border-primary/60 shadow-sm' : 'hover:border-border',
      )}
    >
      {/* The header is a click target that CONTAINS a `tel:` link, and an anchor
          inside a button is invalid. So the button is an overlay above the
          content, and only the phone link lifts itself back over it. */}
      <div className="group relative">
        <div
          className={cn(
            'flex items-start gap-2 px-2 py-1.5 transition-colors',
            isSelected ? 'bg-primary/5' : 'group-hover:bg-accent/30',
          )}
        >
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
            {agent.avatar?.url ? (
              <img
                src={agent.avatar.url}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-4 w-4 text-muted-foreground" />
            )}
          </span>

          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-[13px] font-medium leading-4">
              <span className="truncate">{agent.name}</span>
              <VerifiedBadge verified={agent.verified} />
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-4 text-muted-foreground">
              <span className="flex items-center gap-1">
                <VehicleIcon vehicleType={agent.vehicleType} className="h-3 w-3" />
                {agent.vehicleType ? formatVehicleType(agent.vehicleType) : t('agent.noVehicle')}
              </span>
              {agent.phone && (
                <a
                  href={`tel:${agent.phone}`}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-20 flex items-center gap-1 hover:text-foreground hover:underline"
                >
                  <Phone className="h-3 w-3" />
                  {agent.phone}
                </a>
              )}
            </span>
          </span>

          <span className="flex items-center gap-1.5 self-center">
            {/* Signal as a dot with an accessible name — the word "Live" on
                every row costs more width than it earns. */}
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full',
                fix
                  ? 'animate-pulse bg-success-500'
                  : // Grey means "this is over". An inconclusive revocation is
                    // not over — it stays amber, alongside every other agent we
                    // are simply not hearing from.
                    isEnded
                    ? 'bg-muted-foreground/50'
                    : 'bg-warning-400',
              )}
              title={signalLabel}
              aria-label={signalLabel}
              role="img"
            />
            {count > 0 && (
              <span
                className="shrink-0 rounded bg-muted px-1.5 text-[10px] font-semibold leading-[18px] text-muted-foreground tabular-nums"
                title={t('shipment.heading', { count })}
              >
                {count}
              </span>
            )}
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform',
                isSelected && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </span>
        </div>

        <button
          type="button"
          onClick={onSelectAgent}
          aria-expanded={isSelected}
          aria-label={agent.name}
          className="absolute inset-0 z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
      </div>

      {isSelected && (
        <div className="border-t px-2 py-1.5">
          {/* Telemetry only for the agent being watched — one line, no grid.
              The state sentences below it take a line each: a phone can have
              two things wrong with it, and two causes run together read as one
              confused one. */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-0.5 pb-1.5 text-[11px] leading-4 text-muted-foreground">
            {typeof fix?.speedMps === 'number' && (
              <span className="flex items-center gap-1">
                <Gauge className="h-3 w-3" />
                {t('agent.speed', { value: (fix.speedMps * 3.6).toFixed(0) })}
              </span>
            )}
            {notes.map((note) => (
              <span
                key={note.id}
                // Amber is reserved for the causes a person has to go and fix,
                // so "call this agent" and "nothing is wrong" cannot be mistaken
                // for each other at a glance.
                className={cn(
                  notes.length > 1 && 'w-full',
                  note.actionable && 'text-warning-700 dark:text-warning-500',
                )}
              >
                {note.text}
              </span>
            ))}
            {/* A one-off blip and a phone that keeps losing signal produce the
                same frozen marker; only this separates them. */}
            {diagnosis.drops > 0 && (
              <span className="w-full">{t('agent.droppedTimes', { count: diagnosis.drops })}</span>
            )}
          </div>

          {count > 0 ? (
            <div className="space-y-0.5">
              {agent.shipments.map((shipment) => (
                  <ShipmentRow
                    key={shipment.shipmentId}
                    shipment={shipment}
                    isActive={shipment.shipmentId === selectedShipmentId}
                    isDark={isDark}
                    onSelect={() => onSelectShipment(shipment.shipmentId)}
                    eta={{
                      seconds: fix?.etaSeconds,
                      metres: fix?.distanceMeters,
                    }}
                  />
              ))}
            </div>
          ) : (
            <p className="px-0.5 pb-0.5 text-[11px] text-muted-foreground">{t('shipment.none')}</p>
          )}
        </div>
      )}
    </div>
  );
}
