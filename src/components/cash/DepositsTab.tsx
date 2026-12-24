import { formatCurrency, formatNumber, formatDateTime as fmtDateTime } from '@/lib/format';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, HandCoins, Loader2, AlertTriangle, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { CodDepositStatusBadge } from '@/components/cash/CodDepositStatusBadge';
import { CodProofImage } from '@/components/cash/CodProofImage';
import { CashFormField } from '@/components/cash/CashFormField';
import { AddRecordButton } from '@/components/common/AddRecordButton';
import { BlockHeading } from '@/components/common/InfoHint';
import { RecordCard, RecordCardList } from '@/components/common/RecordCard';
import { VerifiedBadge } from '@/components/common/VerifiedBadge';
import { ResponsiveActions } from '@/components/common/ResponsiveActions';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import {
  ResponsiveSelect,
  type ResponsiveSelectOption,
} from '@/components/common/ResponsiveSelect';
import {
  FilterOptionGroup,
  FilterSection,
  SearchFilterBar,
} from '@/components/common/SearchFilterBar';
import { compactCardClass, listSurfaceClass } from '@/components/layout/PageContainer';
import { cn } from '@/lib/utils';
import {
  useCreateParam,
  useOpenParam,
  useHighlightRow,
  rowDomId,
  HIGHLIGHT_CLASS,
} from '@/hooks/useOpenParam';

/** DOM-id prefix for a deep-linked hand-over row. */
const DEPOSIT_ROW = 'deposit';
import { useAgentsRoster } from '@/store/agents.store';
import { useCodCashActions } from '@/hooks/useCodCashActions';
import { codCashService } from '@/services/cod-cash.service';
import { getApiErrorMessage } from '@/lib/errors';
import type { CodDeposit, CodDepositStatus, CodListMeta } from '@/types/cod-cash.types';
import { usePageRefresh } from '@/store/pageRefresh.store';

const PAGE_LIMIT = 20;

function formatDateTime(iso: string | null): string {
  return fmtDateTime(iso);
}

export function DepositsTab() {
  const { t } = useTranslation(['cash', 'common']);
  const { agents, refetch: refetchRoster } = useAgentsRoster();
  const actions = useCodCashActions();

  const [deposits, setDeposits] = useState<CodDeposit[]>([]);
  const [meta, setMeta] = useState<CodListMeta>({ total: 0, page: 1, limit: PAGE_LIMIT, pages: 1 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<CodDepositStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [declaredCount, setDeclaredCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useCreateParam();
  const [agentId, setAgentId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const recordPending = actions.pendingKey === 'record-deposit';
  const selectedAgent = agents.find((a) => a.id === agentId);

  const [rejectTarget, setRejectTarget] = useState<CodDeposit | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // `?open=<depositId>` — where `cod.deposit.declared` and
  // `cod.deposit.direct_to_platform` land (`cod/deposits/{id}`,
  // api-doc/notifications/deep-links.md). There is no detail sheet here, so the
  // deep link scrolls to the hand-over and rings it rather than opening one.
  const { openId } = useOpenParam();
  const highlighted = useHighlightRow(DEPOSIT_ROW, openId);

  const statusOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('deposits.allDeposits') },
      { value: 'declared' as const, label: t('deposits.awaitingAnswer') },
      { value: 'confirmed' as const, label: t('depositStatus.confirmed') },
      { value: 'rejected' as const, label: t('depositStatus.rejected') },
    ],
    [t],
  );

  const agentOptions = useMemo(
    (): ResponsiveSelectOption[] =>
      agents.map((a) => ({
        value: a.id,
        label: a.name,
        description: t('deposits.agentHeld', { amount: formatNumber(a.cashHeld) }),
      })),
    [agents, t],
  );

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [list, declared] = await Promise.all([
        codCashService.listDeposits({
          page,
          limit: PAGE_LIMIT,
          status: status === 'all' ? undefined : status,
        }),
        codCashService.listDeposits({ status: 'declared', page: 1, limit: 1 }),
      ]);
      setDeposits(list.data);
      setMeta(list.meta);
      setDeclaredCount(declared.meta.total);
    } catch (err) {
      setLoadError(getApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = () => {
    load();
    refetchRoster();
  };

  usePageRefresh(refresh, isLoading);

  const handleRecord = async () => {
    const amountNum = Number(amount);
    if (!agentId || !amountNum || amountNum <= 0) return;
    const result = await actions.recordDeposit(agentId, amountNum, note.trim() || undefined);
    if (result) {
      setFormOpen(false);
      setAgentId('');
      setAmount('');
      setNote('');
      setPage(1);
      refresh();
    }
  };

  const handleConfirm = async (id: string) => {
    const result = await actions.confirmDeposit(id);
    if (result) refresh();
  };

  const handleReject = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    const result = await actions.rejectDeposit(rejectTarget.id, rejectReason.trim());
    if (result) {
      setRejectTarget(null);
      setRejectReason('');
      refresh();
    }
  };

  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const agentVerified = (id: string) => agents.find((a) => a.id === id)?.verified;

  // The endpoint filters by status only, so text search narrows the loaded page.
  const query = search.trim().toLowerCase();
  const visibleDeposits = query
    ? deposits.filter((d) =>
        [agentName(d.agentId), d.reference, d.note].some((field) =>
          field?.toLowerCase().includes(query),
        ),
      )
    : deposits;

  return (
    <div className="space-y-6">
      {/* Declarations alert */}
      {declaredCount > 0 && (
        <Card className={cn(compactCardClass, 'border-warning-200 bg-warning-50/60 dark:border-warning-500/30 dark:bg-warning-500/10')}>
          <CardContent className="p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-warning-700 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-warning-900 dark:text-warning-200">
                {t('deposits.alertTitle', { count: declaredCount })}
              </p>
              <p className="text-xs text-warning-700 mt-0.5 dark:text-warning-300">{t('deposits.alertBody')}</p>
            </div>
            {status !== 'declared' && (
              <Button
                size="sm"
                variant="outline"
                className="flex-shrink-0"
                onClick={() => {
                  setStatus('declared');
                  setPage(1);
                }}
              >
                {t('deposits.review')}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Search & filter */}
      <div className="space-y-3">
        <BlockHeading title={t('deposits.historyTitle')} />
        <SearchFilterBar
          value={search}
          onChange={setSearch}
          placeholder={t('deposits.searchPlaceholder')}
          searchLabel={t('deposits.searchLabel')}
          activeCount={status === 'all' ? 0 : 1}
          onReset={() => {
            setStatus('all');
            setPage(1);
          }}
          filterDescription={t('deposits.filterDescription')}
          resultCount={query ? visibleDeposits.length : meta.total}
          resultNounKey="common:nouns.deposit"
          trailing={
            <AddRecordButton
              label={t('deposits.record')}
              icon={HandCoins}
              onClick={() => setFormOpen(true)}
            />
          }
        >
          <FilterSection label={t('deposits.status')}>
            <FilterOptionGroup
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={statusOptions}
            />
          </FilterSection>
        </SearchFilterBar>
      </div>

      {/* Mobile: cards. Desktop: the table below. */}
      <Card className={listSurfaceClass}>
        <CardContent className="p-0">
          <RecordCardList>
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4">
                  <div className="h-12 animate-pulse rounded bg-muted" />
                </div>
              ))
            ) : loadError ? (
              <div className="p-8 text-center">
                <p className="mb-4 text-sm text-muted-foreground">{loadError}</p>
                <Button variant="outline" onClick={load}>
                  {t('common:actions.retry')}
                </Button>
              </div>
            ) : visibleDeposits.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                {query ? t('deposits.emptyFiltered') : t('deposits.empty')}
              </p>
            ) : (
              visibleDeposits.map((d) => {
                const isDeclared = d.status === 'declared';
                const isAgencyRecipient = (d.recipient ?? 'agency') === 'agency';
                const actionable = isDeclared && isAgencyRecipient;
                return (
                  <RecordCard
                    key={d.id}
                    id={rowDomId(DEPOSIT_ROW, d.id)}
                    className={cn(highlighted === d.id && HIGHLIGHT_CLASS)}
                    title={agentName(d.agentId)}
                    titleAdornment={<VerifiedBadge verified={agentVerified(d.agentId)} />}
                    badge={d.status ? <CodDepositStatusBadge status={d.status} /> : undefined}
                    primary={formatCurrency(d.amount, d.currency)}
                    meta={[
                      formatDateTime(d.declaredAt ?? d.recordedAt),
                      t(`recipient.${d.recipient ?? 'agency'}` as 'recipient.agency'),
                      d.reference ? t('deposits.table.reference', { reference: d.reference }) : null,
                    ].filter(Boolean)}
                    note={d.rejectionReason ?? d.note}
                    fields={
                      // Only a declaration can carry the agent's photo; a desk
                      // recording (`declaredAt: null`) never does, so it gets
                      // no row rather than a "No photo" that reads as missing.
                      d.declaredAt
                        ? [
                            {
                              label: t('deposits.table.proof'),
                              value: (
                                <CodProofImage
                                  key={d.id}
                                  proof={d.proof}
                                  fetchFile={() => codCashService.getDepositProofFile(d.id)}
                                  autoLoad={actionable}
                                  title={agentName(d.agentId)}
                                />
                              ),
                            },
                          ]
                        : undefined
                    }
                    actions={
                      // The two decisions are a sheet rather than two buttons in
                      // the card: side-by-side "Confirm"/"Reject" at thumb width
                      // are a mis-tap away from each other, and this one is not
                      // an action to get wrong.
                      actionable ? (
                        <ResponsiveActions
                          label={t('deposits.table.actions')}
                          title={agentName(d.agentId)}
                          busy={actions.pendingKey === `confirm:${d.id}`}
                          items={[
                            {
                              key: 'confirm',
                              label: t('deposits.confirm'),
                              icon: <Check />,
                              busy: actions.pendingKey === `confirm:${d.id}`,
                              onSelect: () => handleConfirm(d.id),
                            },
                            {
                              key: 'reject',
                              label: t('deposits.reject'),
                              icon: <X />,
                              destructive: true,
                              onSelect: () => setRejectTarget(d),
                            },
                          ]}
                        />
                      ) : undefined
                    }
                  />
                );
              })
            )}
          </RecordCardList>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-start p-4 text-sm font-medium">{t('deposits.table.agent')}</th>
                  <th className="text-start p-4 text-sm font-medium">{t('deposits.table.amount')}</th>
                  <th className="text-start p-4 text-sm font-medium">{t('deposits.table.recipient')}</th>
                  <th className="text-start p-4 text-sm font-medium">{t('deposits.table.status')}</th>
                  <th className="text-start p-4 text-sm font-medium">{t('deposits.table.date')}</th>
                  <th className="text-start p-4 text-sm font-medium">{t('deposits.table.proof')}</th>
                  <th className="text-end p-4 text-sm font-medium">{t('deposits.table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="border-b">
                      <td colSpan={7} className="p-4">
                        <div className="h-10 bg-muted animate-pulse rounded" />
                      </td>
                    </tr>
                  ))
                ) : loadError ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center">
                      <p className="text-muted-foreground mb-4">{loadError}</p>
                      <Button variant="outline" onClick={load}>
                        {t('common:actions.retry')}
                      </Button>
                    </td>
                  </tr>
                ) : visibleDeposits.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      {query ? t('deposits.emptyFiltered') : t('deposits.empty')}
                    </td>
                  </tr>
                ) : (
                  visibleDeposits.map((d) => {
                    const isDeclared = d.status === 'declared';
                    const isAgencyRecipient = (d.recipient ?? 'agency') === 'agency';
                    const actionable = isDeclared && isAgencyRecipient;
                    return (
                      <tr
                        key={d.id}
                        id={rowDomId(DEPOSIT_ROW, d.id)}
                        className={cn(
                          'border-b hover:bg-muted/50 transition-colors align-top',
                          highlighted === d.id && HIGHLIGHT_CLASS,
                        )}
                      >
                        <td className="p-4 font-medium">
                          <span className="flex max-w-[16rem] items-center gap-1">
                            <span className="truncate" title={agentName(d.agentId)}>{agentName(d.agentId)}</span>
                            <VerifiedBadge verified={agentVerified(d.agentId)} />
                          </span>
                        </td>
                        <td className="p-4">
                          {formatCurrency(d.amount, d.currency)}
                        </td>
                        <td className="p-4 text-sm text-muted-foreground">
                          {t(`recipient.${d.recipient ?? 'agency'}` as 'recipient.agency')}
                          {d.reference && (
                            <div className="text-xs">
                              {t('deposits.table.reference', { reference: d.reference })}
                            </div>
                          )}
                        </td>
                        <td className="p-4">
                          {d.status ? (
                            <CodDepositStatusBadge status={d.status} />
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              {t('common:values.notAvailable')}
                            </span>
                          )}
                          {d.rejectionReason && (
                            <div className="text-xs text-muted-foreground mt-1 max-w-[16rem]">
                              {d.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="p-4 text-sm text-muted-foreground">
                          {formatDateTime(d.declaredAt ?? d.recordedAt)}
                          {d.note && <div className="text-xs">{d.note}</div>}
                        </td>
                        {/* Beside Confirm / Reject on purpose: checking the photo
                            before confirming is the reason it exists, so on a
                            declaration awaiting you it loads by itself. */}
                        <td className="p-4">
                          {d.declaredAt ? (
                            <CodProofImage
                              key={d.id}
                              proof={d.proof}
                              fetchFile={() => codCashService.getDepositProofFile(d.id)}
                              autoLoad={actionable}
                              title={agentName(d.agentId)}
                            />
                          ) : (
                            <span className="text-muted-foreground">
                              {t('common:values.notAvailable')}
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-end">
                          {actionable ? (
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                className="gap-1"
                                disabled={actions.pendingKey === `confirm:${d.id}`}
                                onClick={() => handleConfirm(d.id)}
                              >
                                {actions.pendingKey === `confirm:${d.id}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                {t('deposits.confirm')}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1"
                                onClick={() => setRejectTarget(d)}
                              >
                                <X className="w-3.5 h-3.5" />
                                {t('deposits.reject')}
                              </Button>
                            </div>
                          ) : isDeclared ? (
                            <span className="text-xs text-muted-foreground">
                              {t('deposits.table.awaitingAdmin')}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              {t('common:values.notAvailable')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {!isLoading && !loadError && meta.pages > 1 && (
            <div className="flex items-center justify-between p-4 border-t">
              <p className="text-sm text-muted-foreground">
                {t('common:pagination.pageOf', { page: meta.page, total: meta.pages })}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={t('common:pagination.previous')}>
                  <ChevronLeft className="w-4 h-4 rtl:-scale-x-100" />
                </Button>
                <Button variant="outline" size="sm" disabled={meta.page >= meta.pages} onClick={() => setPage((p) => p + 1)} aria-label={t('common:pagination.next')}>
                  <ChevronRight className="w-4 h-4 rtl:-scale-x-100" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Record a desk deposit — a sheet on a phone, a dialog on desktop. */}
      <ResponsiveModal
        open={formOpen}
        onOpenChange={setFormOpen}
        title={t('deposits.recordTitle')}
        description={t('deposits.recordHint')}
        desktopClassName="sm:max-w-md"
        mobileClassName="h-auto max-h-[92dvh]"
        disableClose={recordPending}
        footer={
          <>
            <Button
              variant="outline"
              className="max-md:w-full"
              disabled={recordPending}
              onClick={() => setFormOpen(false)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="gap-2 max-md:w-full"
              disabled={!agentId || !amount || recordPending}
              onClick={handleRecord}
            >
              {recordPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <HandCoins className="h-4 w-4" />
              )}
              {t('deposits.record')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <CashFormField label={t('deposits.agent')}>
            {/* The held amount rides along as the option's `description`, so it
                is a muted suffix in the dropdown and a second line in the sheet
                — it is the number that tells you whether the hand-over adds up,
                and it should not be something you have to remember. */}
            <ResponsiveSelect
              value={agentId}
              onValueChange={setAgentId}
              options={agentOptions}
              placeholder={t('deposits.selectAgent')}
              title={t('deposits.selectAgent')}
              className="h-10 w-full min-w-0"
            />
          </CashFormField>
          <CashFormField
            label={t('deposits.amount')}
            htmlFor="deposit-amount"
            hint={selectedAgent ? t('deposits.agentHeld', { amount: formatNumber(selectedAgent.cashHeld) }) : undefined}
          >
            <Input
              id="deposit-amount"
              type="number"
              inputMode="numeric"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </CashFormField>
          <CashFormField label={t('deposits.note')} htmlFor="deposit-note" optional>
            <Textarea
              id="deposit-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </CashFormField>
        </div>
      </ResponsiveModal>

      {/* Reject reason — a sheet on a phone, a dialog on desktop. */}
      <ResponsiveModal
        open={!!rejectTarget}
        onOpenChange={(o) => !o && setRejectTarget(null)}
        title={t('deposits.rejectTitle')}
        description={t('deposits.rejectDescription')}
        desktopClassName="sm:max-w-md"
        // The panel holds one textarea; a full-height sheet for that is mostly
        // empty space between the header and the keyboard.
        mobileClassName="h-auto max-h-[92dvh]"
        footer={
          <>
            <Button
              variant="outline"
              className="max-md:w-full"
              onClick={() => setRejectTarget(null)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              variant="destructive"
              className="max-md:w-full"
              disabled={!rejectReason.trim() || (rejectTarget ? actions.pendingKey === `reject:${rejectTarget.id}` : false)}
              onClick={handleReject}
            >
              {rejectTarget && actions.pendingKey === `reject:${rejectTarget.id}` ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                t('deposits.rejectSubmit')
              )}
            </Button>
          </>
        }
      >
        <Textarea
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder={t('deposits.rejectPlaceholder')}
          rows={3}
          maxLength={500}
        />
      </ResponsiveModal>
    </div>
  );
}
