import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { ArrowRightIcon, FileTextIcon, PencilLineIcon, PlusIcon, SendIcon, XIcon } from 'lucide-react';
import type { Quotation } from '../../../types/records';

import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useBoqs, useContracts, useQuotations } from '../../handoff/api';
import { FormDialog } from '../../../components/ui/FormDialog';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { errorText } from '../../../lib/api/errorText';
import { useClientById } from '../../../hooks/useLookups';
import { presalesRepository } from '../../presales/repository';
import { generateQuotationSchema } from '../../presales/schemas';
import { reasonSchema } from '../schemas';
import { boqTotals } from '../../../utils/boq';
import { QuotationDialog } from '../components/QuotationDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { salesRepository } from '../../../features/sales/repository';
import { useSalesEngineerList } from '../../../hooks/useLookups';
import { FilterChips } from '../../../components/ui/FilterChips';
import { matchesSalesSearch, parseQuotationsSearch } from '../../../lib/drilldownSearch';
import { useSalesDrilldown } from '../useSalesDrilldown';
import { useOpenRecord } from '../../../hooks/useOpenRecord';

const quotationId = (q: Quotation) => q.id;
const quotationKeys = (q: Quotation) => [q.code];

const statuses = ['draft', 'pendingApproval', 'approved', 'rejected', 'expired', 'cancelled'] as const;

export function QuotationsPage() {
  const drill = useSalesDrilldown(parseQuotationsSearch);
  const salesEngineers = useSalesEngineerList();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, canSeeCost, canNav, ownDataOnly } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<Quotation>();
  const { data, isLoading, isError, refetch } = useQuotations();
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const generate = useCommand(presalesRepository.generateQuotation);
  const boqs = useBoqs().data;
  const clientById = useClientById();
  // Quick New → Quotation opens the form here.
  usePendingForm('quotation', () => setGenerating(true));
  // Only a BOQ the Technical Manager approved can be quoted (the engine refuses any other).
  const boqOptions = useMemo(
    () =>
      (boqs ?? [])
        .filter((b) => b.status === 'approved' && inScope(b))
        .map((b) => ({
          value: b.code,
          label: t('crmForms.quote.option', {
            code: b.code,
            version: f.number(b.version),
            client: f.l(clientById(b.clientId)?.name),
            net: f.money(boqTotals(b).net)
          })
        })),
    [boqs, inScope, clientById, f, t]
  );
  const submit = useCommand(salesRepository.submitQuotations, (ids: string[]) => ({ ids }));
  const revise = useCommand(salesRepository.reviseQuotation);
  const [revising, setRevising] = useState<Quotation | null>(null);
  const contracts = useContracts().data;
  /** After the customer signs, the price changes only by a project variation. */
  const signed = (q: Quotation) =>
    contracts?.some((c) => c.quotationId === q.id && (c.status === 'signed' || c.status === 'converted')) ?? false;
  const cancel = useCommand(salesRepository.cancelQuotation);
  const [cancelling, setCancelling] = useState<Quotation | null>(null);
  const rows = useMemo(
    () => (data ?? []).filter((r) => inScope(r) && matchesSalesSearch(r, drill.search)),
    [data, inScope, drill.search]
  );
  // Newest version first, so `?open=<code>` and `?code=` open the current version.
  const scoped = useMemo(() => data?.filter(inScope).sort((a, b) => b.version - a.version), [data, inScope]);
  const details = useOpenRecord(scoped, quotationId, { keys: quotationKeys, drill: drill.search.code });
  const canEdit = can('sales', 'edit');
  const noAccess = t('common.noPermission');

  const runSubmit = (list: Quotation[], clear?: () => void) => {
    const drafts = list.filter((q) => q.status === 'draft');
    if (drafts.length === 0) return;
    submit.mutateAsync(drafts.map((q) => q.id)).then(
      () => {
        toast.success(t('quotes.submittedToast'), { description: t('quotes.submittedBody') });
        clear?.();
      },
      (error) => toast.error(errorText(t, error))
    );
  };
  const isSubmitting = (id: string) => submit.pendingInputs.some((ids) => ids.includes(id));

  const columns = useMemo<ColumnDef<Quotation>[]>(
    () => [
      k.code(t('quotes.col.code'), (r) => r.code),
      k.number('version', t('quotes.col.version'), (r) => r.version),
      k.text('boq', t('quotes.col.boq'), (r) => `${r.boqCode} · v${r.boqVersion}`),
      k.client(t('quotes.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.text('title', t('quotes.col.title'), (r) => f.l(r.title)),
      k.money('net', t('quotes.col.net'), (r) => r.net),
      k.percent('discount', t('quotes.col.discount'), (r) => r.discount),
      ...(canSeeCost
        ? [k.percent('margin', t('quotes.col.margin'), (r) => (r.net > 0 ? ((r.net - r.cost) / r.net) * 100 : 0))]
        : []),
      k.status('status', t('quotes.col.status'), (r) => r.status),
      k.employee('owner', t('quotes.col.owner'), (r) => r.ownerId),
      k.actions((r) => (
        <div className="flex justify-end gap-1">
          {quoteAction(r)}
          {r.status === 'approved' && !signed(r) && reviseButton(r)}
          {r.status !== 'cancelled' && !signed(r) && (
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() => setCancelling(r)}
            >
              {t('quotes.cancel.action')}
            </Button>
          )}
        </div>
      ))
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit, canSeeCost, submit.pendingInputs, contracts]
  );

  function reviseButton(r: Quotation) {
    return (
      <Button
        size="xs"
        icon={<PencilLineIcon />}
        disabledReason={canEdit ? undefined : noAccess}
        onClick={() => setRevising(r)}
      >
        {t('quotes.revise')}
      </Button>
    );
  }

  function quoteAction(r: Quotation) {
    return r.status === 'draft' ? (
      <Button
        size="xs"
        variant="primary"
        icon={<SendIcon />}
        loading={isSubmitting(r.id)}
        disabledReason={canEdit ? undefined : noAccess}
        onClick={() => runSubmit([r])}
      >
        {t('quotes.submit')}
      </Button>
    ) : r.status === 'rejected' || r.status === 'expired' || r.status === 'cancelled' ? (
      reviseButton(r)
    ) : r.status === 'approved' && canNav('contracts') ? (
      <Button
        size="xs"
        variant="ghost"
        icon={<ArrowRightIcon className="rtl:rotate-180" />}
        onClick={() => navigate({ to: '/sales/contracts' })}
      >
        {t('quotes.toContract')}
      </Button>
    ) : null;
  }

  const open =
    details.record ??
    (openCode ? rows.filter((q) => q.code === openCode).sort((a, b) => b.version - a.version)[0] : undefined) ??
    null;
  const sum = (list: Quotation[]) => list.reduce((s, q) => s + q.net, 0);
  const by = (s: string) => rows.filter((q) => q.status === s);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('quotes.title')}
        description={ownDataOnly ? t('quotes.subtitleOwn') : t('quotes.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setGenerating(true)}
            disabledReason={canEdit ? undefined : noAccess}
          >
            {t('quotes.fromBoqAction')}
          </Button>
        }
      />
      <FilterChips chips={drill.chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('status.draft'),
            value: f.money(sum(by('draft')), { compact: true }),
            sub: t('quotes.count', { n: f.number(by('draft').length) })
          },
          {
            label: t('status.pendingApproval'),
            value: f.money(sum(by('pendingApproval')), { compact: true }),
            sub: t('quotes.count', { n: f.number(by('pendingApproval').length) })
          },
          {
            label: t('status.approved'),
            value: f.money(sum(by('approved')), { compact: true }),
            sub: t('quotes.count', { n: f.number(by('approved').length) })
          },
          {
            label: t('quotes.approvalRate'),
            value: f.percent(rows.length ? (by('approved').length / rows.length) * 100 : 0, 1),
            sub: t('quotes.approvalRateSub')
          }
        ]}
      />

      <DataTable<Quotation>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="quotations"
        exportName="quotations"
        exportTitle={t('quotes.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('quotes.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('quotes.col.status'),
            options: statuses.map((s) => ({ value: s, label: t(`status.${s}`) }))
          },
          {
            columnId: 'owner',
            label: t('quotes.col.owner'),
            options: salesEngineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <Button
            size="xs"
            icon={<SendIcon />}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => runSubmit(selected, clear)}
          >
            {t('quotes.submit')}
          </Button>
        )}
        emptyState={
          <EmptyState icon={FileTextIcon} title={t('quotes.emptyTitle')} description={t('quotes.emptyBody')} />
        }
      />

      <QuotationDialog
        quotation={open}
        onClose={() => {
          details.close();
          setOpenCode(null);
        }}
      />

      <FormDialog
        schema={generateQuotationSchema}
        serverError={generate.error}
        open={generating}
        onClose={() => setGenerating(false)}
        title={t('crmForms.quote.title')}
        description={t('crmForms.quote.hint')}
        submitLabel={t('crmForms.quote.submit')}
        busy={generate.isPending}
        fields={[
          {
            name: 'code',
            label: t('crmForms.quote.boq'),
            type: 'select',
            required: true,
            full: true,
            options: boqOptions,
            hint: boqOptions.length === 0 ? t('crmForms.quote.none') : undefined
          }
        ]}
        onSubmit={({ code }) =>
          generate.mutate(
            { code },
            {
              onSuccess: (q) => {
                toast.success(t('crmForms.quote.created', { code: q.code }), {
                  description: t('crmForms.quote.createdBody')
                });
                setGenerating(false);
                setOpenCode(q.code);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={`revise-${revising?.id ?? 'none'}`}
        schema={reasonSchema}
        serverError={revise.error}
        open={revising !== null}
        onClose={() => setRevising(null)}
        title={t('quotes.versions.reviseTitle')}
        description={revising ? `${revising.code} · v${f.number(revising.version)}` : undefined}
        submitLabel={t('quotes.revise')}
        busy={revise.isPending}
        fields={[
          {
            name: 'reason',
            label: t('quotes.versions.reason'),
            type: 'textarea',
            required: true,
            hint: t(revising?.status === 'approved' ? 'quotes.versions.hintApproved' : 'quotes.versions.hint')
          }
        ]}
        onSubmit={(v) =>
          revising &&
          revise.mutate(
            { id: revising.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('quotes.revisedToast'));
                setRevising(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={`cancel-${cancelling?.id ?? 'none'}`}
        schema={reasonSchema}
        serverError={cancel.error}
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('quotes.cancel.title')}
        description={cancelling ? `${cancelling.code} · v${f.number(cancelling.version)}` : undefined}
        submitLabel={t('quotes.cancel.action')}
        submitTone="danger"
        busy={cancel.isPending}
        fields={[
          {
            name: 'reason',
            label: t('quotes.cancel.reason'),
            type: 'textarea',
            required: true,
            hint: t('quotes.cancel.hint')
          }
        ]}
        onSubmit={(v) =>
          cancelling &&
          cancel.mutate(
            { id: cancelling.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('quotes.cancel.done', { code: cancelling.code }));
                setCancelling(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
