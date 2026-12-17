import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LandmarkIcon, PlusIcon } from 'lucide-react';
import type { GuaranteeKind, GuaranteeStatus, GuaranteeView } from '../../../types/contracting';
import { guaranteeKinds, guaranteeStatuses } from '../../../types/contracting';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatTiles } from '../../../components/ui/StatTiles';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useProjectList } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import {
  dayText,
  guaranteeClaimSchema,
  guaranteeExtendSchema,
  guaranteeReleaseSchema,
  guaranteeSchema,
  guaranteeTone,
  reasonSchema,
  useGuarantees,
  useTenders
} from '../api';
import { businessToday } from '../calendar';
import { guaranteeTotals } from '../guarantee';
import { contractingRepository } from '../repository';
import { HistoryList } from '../components/Sections';

const byId = (g: GuaranteeView) => g.id;
const byKeys = (g: GuaranteeView) => [g.code, g.bankReference];
/** A business day at noon, so the date column shows the same day in any time zone. */
const noon = (day: string) => `${day}T12:00:00`;

/**
 * Contracting › Letters of guarantee: the bank guarantees issued on the company's behalf, with their expiry and the
 * cash margin the banks hold. Accounts registers each one and records the bank's extensions, its release, a claim or a
 * cancellation; the project and sales teams follow them.
 */
export function GuaranteesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const may = (operation: string) => mayCall(role, 'contracting', operation, false);
  const guarantees = useGuarantees();
  const tenders = useTenders(may('registerGuarantee'));
  const projects = useProjectList();
  const recordLinks = useRecordLinks();
  const kit = useColumnKit<GuaranteeView>();
  const register = useCommand(contractingRepository.registerGuarantee);
  const extend = useCommand(contractingRepository.extendGuarantee);
  const release = useCommand(contractingRepository.releaseGuarantee);
  const claim = useCommand(contractingRepository.claimGuarantee);
  const cancel = useCommand(contractingRepository.cancelGuarantee);
  const { record: v, open, close } = useOpenRecord(guarantees.data, byId, { keys: byKeys });
  const [adding, setAdding] = useState(false);
  const [dialog, setDialog] = useState<'extend' | 'release' | 'claim' | 'cancel' | null>(null);
  const today = businessToday();
  const rows = useMemo(() => guarantees.data ?? [], [guarantees.data]);
  const kindLabel = (k: GuaranteeKind) => t(`contracting.lg.kinds.${k}`);
  const statusLabel = (s: GuaranteeStatus) => t(`contracting.lg.statuses.${s}`);
  const forText = (g: GuaranteeView) => {
    const target = g.project ?? g.deal;
    return target ? `${target.code} · ${f.l(target.title)}` : '—';
  };
  const money = (n: number) => f.money(n, { decimals: 2 });
  const said = (message: string, done?: () => void) => ({
    onSuccess: () => {
      toast.success(message);
      done?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const closeDialog = () => setDialog(null);

  const tiles = useMemo(() => {
    const totals = guaranteeTotals(rows, today);
    return [
      {
        label: t('contracting.lg.tiles.exposure'),
        value: f.money(totals.exposure),
        sub: t('contracting.lg.tiles.active', { n: f.number(totals.active) })
      },
      {
        label: t('contracting.lg.tiles.margin'),
        value: f.money(totals.marginHeld),
        sub: t('contracting.lg.tiles.marginSub')
      },
      {
        label: t('contracting.lg.tiles.expiring'),
        value: f.money(totals.expiringAmount),
        sub: t('contracting.lg.tiles.guarantees', { n: f.number(totals.expiring) })
      },
      {
        label: t('contracting.lg.tiles.expired'),
        value: f.number(totals.expired),
        sub: t('contracting.lg.tiles.expiredSub')
      }
    ];
  }, [rows, today, t, f]);

  const columns = useMemo<ColumnDef<GuaranteeView>[]>(
    () => [
      kit.code(t('contracting.lg.code'), (r) => r.code),
      kit.label(
        'kind',
        t('contracting.lg.kind'),
        (r) => r.kind,
        (r) => kindLabel(r.kind)
      ),
      kit.text(
        'bank',
        t('contracting.lg.bankName'),
        (r) => r.bankName,
        false,
        (r) => r.bankReference
      ),
      kit.text('bankReference', t('contracting.lg.bankReference'), (r) => r.bankReference),
      kit.text('beneficiary', t('contracting.lg.beneficiary'), (r) => r.beneficiary, true),
      kit.text('for', t('contracting.lg.for'), forText),
      kit.money('amount', t('contracting.lg.amount'), (r) => r.amount),
      kit.money('margin', t('contracting.lg.margin'), (r) => r.margin),
      kit.date('issueDate', t('contracting.lg.issueDate'), (r) => noon(r.issueDate)),
      kit.date('expiryDate', t('contracting.lg.expiryDate'), (r) => noon(r.expiryDate)),
      {
        id: 'daysLeft',
        // Only a live guarantee counts down; the others sort after it.
        accessorFn: (r) => (r.effectiveStatus === 'active' ? r.daysToExpiry : Number.MAX_SAFE_INTEGER),
        header: t('contracting.lg.daysLeft'),
        meta: {
          label: t('contracting.lg.daysLeft'),
          align: 'end',
          exportValue: (r) => (r.effectiveStatus === 'active' ? r.daysToExpiry : '')
        },
        cell: ({ row }) => {
          const g = row.original;
          if (g.effectiveStatus !== 'active') return <span className="text-fg-subtle">—</span>;
          return g.expiringSoon ? (
            <StatusBadge status="expiring" tone="warning" label={f.number(g.daysToExpiry)} />
          ) : (
            <span className="text-fg-muted">{f.number(g.daysToExpiry)}</span>
          );
        }
      },
      {
        id: 'status',
        accessorFn: (r) => r.effectiveStatus,
        filterFn: 'equalsString',
        header: t('contracting.lg.status'),
        meta: { label: t('contracting.lg.status'), exportValue: (r) => statusLabel(r.effectiveStatus) },
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.effectiveStatus}
            tone={guaranteeTone[row.original.effectiveStatus]}
            label={statusLabel(row.original.effectiveStatus)}
          />
        )
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, t, f]
  );

  /**
   * The projects a guarantee may secure: the running ones first, then those handed over (a retention guarantee is
   * given at handover, in place of the retention money). A bid bond names an open tender instead.
   */
  const projectOptions = [...projects]
    .sort((x, y) => Number(x.status === 'completed') - Number(y.status === 'completed'))
    .map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }));
  const tenderOptions = (tenders.data ?? []).map((d) => ({ value: d.id, label: `${d.code} · ${f.l(d.title)}` }));

  const live = v?.status === 'active';
  const events = v
    ? [
        { action: 'registered', by: v.createdBy, at: v.createdAt },
        ...v.extensions.map((x) => ({
          action: 'extended',
          by: x.by,
          at: x.at,
          note: [t('contracting.lg.history.extendedValue', { from: dayText(f, x.from), to: dayText(f, x.to) }), x.note]
            .filter(Boolean)
            .join(' · ')
        })),
        ...(v.release ? [{ action: 'released', by: v.release.by, at: v.release.at, note: v.release.note }] : []),
        ...(v.claim ? [{ action: 'claimed', by: v.claim.by, at: v.claim.at, note: v.claim.note }] : []),
        ...(v.cancellation
          ? [{ action: 'cancelled', by: v.cancellation.by, at: v.cancellation.at, note: v.cancellation.reason }]
          : [])
      ]
    : [];

  return (
    <div className={page}>
      <PageHeader
        title={t('contracting.lg.title')}
        description={t('contracting.lg.subtitle')}
        actions={
          may('registerGuarantee') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setAdding(true)}>
              {t('contracting.lg.new')}
            </Button>
          )
        }
      />
      <StatTiles tiles={tiles} isLoading={guarantees.isLoading} />
      <DataTable<GuaranteeView>
        data={rows}
        columns={columns}
        getRowId={byId}
        isLoading={guarantees.isLoading}
        isError={guarantees.isError}
        onRetry={() => void guarantees.refetch()}
        onRowClick={open}
        exportName="letters-of-guarantee"
        exportTitle={t('contracting.lg.title')}
        initialHidden={['bankReference', 'margin', 'issueDate']}
        filters={[
          {
            columnId: 'status',
            label: t('contracting.lg.status'),
            options: guaranteeStatuses.map((s) => ({ value: s, label: statusLabel(s) }))
          },
          {
            columnId: 'kind',
            label: t('contracting.lg.kind'),
            options: guaranteeKinds.map((k) => ({ value: k, label: kindLabel(k) }))
          }
        ]}
        emptyState={<EmptyState icon={LandmarkIcon} title={t('contracting.lg.empty')} />}
      />

      <RecordDetails
        open={v !== null}
        onClose={close}
        size="lg"
        title={v ? `${v.code} · ${kindLabel(v.kind)}` : ''}
        subtitle={
          v && (
            <span className="flex flex-wrap gap-2">
              <StatusBadge
                status={v.effectiveStatus}
                tone={guaranteeTone[v.effectiveStatus]}
                label={statusLabel(v.effectiveStatus)}
              />
              {v.expiringSoon && (
                <StatusBadge status="expiring" tone="warning" label={t('contracting.lg.expiringSoon')} />
              )}
            </span>
          )
        }
        fields={
          v
            ? [
                {
                  label: t('contracting.lg.bankName'),
                  value: t('contracting.lg.bankValue', { bank: v.bankName, reference: v.bankReference })
                },
                { label: t('contracting.lg.beneficiary'), value: v.beneficiary },
                { label: v.project ? t('contracting.lg.project') : t('contracting.lg.deal'), value: forText(v) },
                { label: t('contracting.lg.amount'), value: money(v.amount) },
                { label: t('contracting.lg.issueDate'), value: dayText(f, v.issueDate) },
                {
                  label: t('contracting.lg.expiryDate'),
                  value:
                    v.effectiveStatus === 'active'
                      ? `${dayText(f, v.expiryDate)} · ${t('contracting.lg.daysLeft')}: ${f.number(v.daysToExpiry)}`
                      : dayText(f, v.expiryDate)
                },
                {
                  label: t('contracting.lg.margin'),
                  value: t('contracting.lg.marginValue', {
                    amount: money(v.margin),
                    percent: f.percent(v.marginPercent, 2)
                  })
                },
                ...(v.claim
                  ? [
                      {
                        label: t('contracting.lg.claimAmount'),
                        value: t('contracting.lg.claimValue', {
                          amount: money(v.claim.amount),
                          date: dayText(f, v.claim.date)
                        })
                      }
                    ]
                  : []),
                ...(v.release ? [{ label: t('contracting.lg.releaseDate'), value: dayText(f, v.release.date) }] : []),
                ...(v.notes ? [{ label: t('contracting.lg.notes'), value: v.notes, full: true }] : [])
              ]
            : []
        }
        links={
          v
            ? recordLinks([
                {
                  nav: 'projects',
                  label: forText(v),
                  to: v.projectId && `/projects/${encodeURIComponent(v.projectId)}`
                },
                {
                  nav: 'pipeline',
                  label: forText(v),
                  to: !v.projectId && v.dealId && `/sales/pipeline?open=${encodeURIComponent(v.dealId)}`
                }
              ])
            : []
        }
        actions={
          v &&
          live && (
            <>
              {may('cancelGuarantee') && (
                <Button size="sm" variant="ghost" onClick={() => setDialog('cancel')}>
                  {t('contracting.lg.cancel')}
                </Button>
              )}
              {may('claimGuarantee') && v.effectiveStatus === 'active' && (
                <Button size="sm" variant="secondary" onClick={() => setDialog('claim')}>
                  {t('contracting.lg.claim')}
                </Button>
              )}
              {may('extendGuarantee') && (
                <Button size="sm" variant="secondary" onClick={() => setDialog('extend')}>
                  {t('contracting.lg.extend')}
                </Button>
              )}
              {may('releaseGuarantee') && (
                <Button size="sm" variant="primary" onClick={() => setDialog('release')}>
                  {t('contracting.lg.release')}
                </Button>
              )}
            </>
          )
        }
      >
        {v && (
          <HistoryList
            title={t('contracting.lg.history.title')}
            events={events}
            label={(action) => t(`contracting.lg.history.${action}`)}
          />
        )}
      </RecordDetails>

      <FormDialog
        key={adding ? 'lg-new' : 'lg-closed'}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('contracting.lg.new')}
        description={t('contracting.lg.newHint')}
        submitLabel={t('contracting.lg.register')}
        size="lg"
        busy={register.isPending}
        serverError={register.error}
        schema={guaranteeSchema}
        initial={{ kind: 'performance', issueDate: today, marginPercent: '10' }}
        fields={[
          {
            name: 'kind',
            label: t('contracting.lg.kind'),
            type: 'select',
            required: true,
            options: guaranteeKinds.map((k) => ({ value: k, label: kindLabel(k) }))
          },
          { name: 'beneficiary', label: t('contracting.lg.beneficiary'), required: true },
          { name: 'bankName', label: t('contracting.lg.bankName'), required: true },
          { name: 'bankReference', label: t('contracting.lg.bankReference'), required: true },
          {
            name: 'projectId',
            label: t('contracting.lg.project'),
            type: 'select',
            full: true,
            hint: t('contracting.lg.projectHint'),
            options: projectOptions
          },
          {
            name: 'dealId',
            label: t('contracting.lg.deal'),
            type: 'select',
            full: true,
            hint: t('contracting.lg.dealHint'),
            options: tenderOptions,
            showWhen: (values) => values.kind === 'bidBond'
          },
          { name: 'amount', label: t('contracting.lg.amount'), type: 'amount', required: true },
          { name: 'marginPercent', label: t('contracting.lg.marginPercent'), type: 'percent', required: true },
          { name: 'issueDate', label: t('contracting.lg.issueDate'), type: 'date', required: true },
          { name: 'expiryDate', label: t('contracting.lg.expiryDate'), type: 'date', required: true },
          { name: 'notes', label: t('contracting.lg.notes'), type: 'textarea', full: true }
        ]}
        onSubmit={(values) =>
          register.mutate(values, {
            onSuccess: (g) => {
              toast.success(t('contracting.lg.registered'));
              setAdding(false);
              open(g);
            },
            onError: (error: Error) => toast.error(errorText(t, error))
          })
        }
      />
      <FormDialog
        key={dialog === 'extend' ? `lg-extend-${v?.id}` : 'lg-extend-closed'}
        open={dialog === 'extend' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.lg.extend')} · ${v?.code ?? ''}`}
        description={t('contracting.lg.extendHint', { date: dayText(f, v?.expiryDate) })}
        submitLabel={t('contracting.lg.extend')}
        busy={extend.isPending}
        serverError={extend.error}
        schema={guaranteeExtendSchema(v?.expiryDate ?? '')}
        fields={[
          { name: 'expiryDate', label: t('contracting.lg.newExpiry'), type: 'date', required: true },
          { name: 'note', label: t('contracting.lg.note'), full: true }
        ]}
        onSubmit={(values) =>
          v && extend.mutate({ id: v.id, ...values }, said(t('contracting.lg.extendedDone'), closeDialog))
        }
      />
      <FormDialog
        key={dialog === 'release' ? `lg-release-${v?.id}` : 'lg-release-closed'}
        open={dialog === 'release' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.lg.release')} · ${v?.code ?? ''}`}
        description={t('contracting.lg.releaseHint')}
        submitLabel={t('contracting.lg.release')}
        busy={release.isPending}
        serverError={release.error}
        schema={guaranteeReleaseSchema}
        initial={{ date: today }}
        fields={[
          { name: 'date', label: t('contracting.lg.releaseDate'), type: 'date', required: true },
          { name: 'note', label: t('contracting.lg.note'), full: true }
        ]}
        onSubmit={(values) =>
          v && release.mutate({ id: v.id, ...values }, said(t('contracting.lg.releasedDone'), closeDialog))
        }
      />
      <FormDialog
        key={dialog === 'claim' ? `lg-claim-${v?.id}` : 'lg-claim-closed'}
        open={dialog === 'claim' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.lg.claim')} · ${v?.code ?? ''}`}
        description={t('contracting.lg.claimHint', { amount: money(v?.amount ?? 0) })}
        submitLabel={t('contracting.lg.claim')}
        submitTone="danger"
        busy={claim.isPending}
        serverError={claim.error}
        schema={guaranteeClaimSchema(v?.amount ?? 0)}
        initial={{ amount: String(v?.amount ?? ''), date: today }}
        fields={[
          { name: 'amount', label: t('contracting.lg.claimAmount'), type: 'amount', required: true },
          { name: 'date', label: t('contracting.lg.claimDate'), type: 'date', required: true },
          { name: 'note', label: t('contracting.lg.note'), type: 'textarea', full: true }
        ]}
        onSubmit={(values) =>
          v && claim.mutate({ id: v.id, ...values }, said(t('contracting.lg.claimedDone'), closeDialog))
        }
      />
      <FormDialog
        key={dialog === 'cancel' ? `lg-cancel-${v?.id}` : 'lg-cancel-closed'}
        open={dialog === 'cancel' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.lg.cancel')} · ${v?.code ?? ''}`}
        description={t('contracting.lg.cancelHint')}
        submitLabel={t('contracting.lg.cancel')}
        submitTone="danger"
        busy={cancel.isPending}
        serverError={cancel.error}
        schema={reasonSchema}
        fields={[
          { name: 'reason', label: t('contracting.lg.cancelReason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(values) =>
          v && cancel.mutate({ id: v.id, reason: values.reason }, said(t('contracting.lg.cancelledDone'), closeDialog))
        }
      />
    </div>
  );
}
