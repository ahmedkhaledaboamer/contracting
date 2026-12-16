import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  BoxesIcon,
  CalculatorIcon,
  CheckIcon,
  FileCheckIcon,
  PaperclipIcon,
  PencilLineIcon,
  PlusIcon,
  SendIcon,
  TableIcon,
  XIcon,
  LinkIcon
} from 'lucide-react';
import type { CatalogPricingMode, CatalogProduct, SystemId } from '../../../types/domain';
import type { Submittal, SubmittalKind } from '../../../types/records';
import type { BoqDocument } from '../../../data/boq';

import { systemById, systems } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { boqTotals } from '../../../utils/boq';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog, type FormField } from '../../../components/ui/FormDialog';
import { Tabs } from '../../../components/ui/Tabs';
import { MaterialPriceHistory } from '../components/MaterialPriceHistory';
import { MaterialAlternatives } from '../components/MaterialAlternatives';
import { mayCall } from '../../../lib/accessPolicy';
import { PRICING_MODES } from '../catalogPricing';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useBoqs, useSurveys } from '../../handoff/api';
import {
  useCreateMaterial,
  useCreateSubmittal,
  useMaterials,
  useSetSubmittalStatus,
  useSubmittals,
  useUpdateMaterial
} from '../recordsApi';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { presalesRepository } from '../repository';
import { SubmittalFilesDialog } from '../components/SubmittalFilesDialog';
import { page } from '../../../lib/layout';
import {
  useClientById,
  useClientList,
  useEmployeeById,
  useEmployeeList,
  usePartnerList
} from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';

import { materialNoCostSchema, materialSchema, startBoqSchema, submittalSchema } from '../schemas';
import { SubmittalDecisionLog } from '../components/SubmittalDecisionLog';
import { mayDecideSubmittal, maySubmitSubmittal, revisionFiles } from '../submittalRules';
import { reasonSchema } from '../../sales/schemas';

const byId = (r: { id: string }) => r.id;
const byCode = (r: { code: string }) => [r.code];
const kinds: SubmittalKind[] = ['systemDesign', 'shopDrawing', 'submittal', 'materialSpec'];

/** Register of every BOQ; each row opens the builder. */
export function BoqListPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, canSeeCost, ownDataOnly } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<BoqDocument>();
  const { data, isLoading, isError, refetch } = useBoqs();
  const rows = useMemo(() => (data ?? []).filter((b) => inScope(b)), [data, inScope]);
  const count = (s: string) => f.number(rows.filter((r) => r.status === s).length);
  const clientById = useClientById();
  const surveys = useSurveys().data;
  const start = useCommand(presalesRepository.startBoq);
  const [starting, setStarting] = useState(false);
  const canStart = can('presales', 'create');
  // Quick New → BOQ opens the form here.
  usePendingForm('boq', () => setStarting(true));
  const boqOfSurvey = useMemo(() => new Map((data ?? []).map((b) => [b.surveyCode, b])), [data]);
  const surveyOptions = useMemo(() => {
    const label = (s: { code: string; clientId: string }) => `${s.code} · ${f.l(clientById(s.clientId)?.name)}`;
    const open = (surveys ?? []).filter(inScope);
    const completed = open.filter((s) => s.status === 'completed');
    return [
      ...completed
        .filter((s) => !boqOfSurvey.has(s.code))
        .map((s) => ({ value: s.id, label: t('crmForms.boq.optNew', { label: label(s) }) })),
      ...completed
        .filter((s) => boqOfSurvey.has(s.code))
        .map((s) => {
          const boq = boqOfSurvey.get(s.code);
          return {
            value: s.id,
            label: t('crmForms.boq.optExisting', {
              label: label(s),
              code: boq?.code,
              status: t(`status.${boq?.status ?? 'draft'}`)
            })
          };
        }),
      ...open
        .filter((s) => s.status !== 'completed')
        .map((s) => ({ value: s.id, label: t('crmForms.boq.optPending', { label: label(s) }), disabled: true }))
    ];
  }, [surveys, inScope, boqOfSurvey, clientById, f, t]);
  const openBoq = (code: string) => navigate({ to: '/presales/boq/$code', params: { code } });

  const columns = useMemo<ColumnDef<BoqDocument>[]>(
    () => [
      k.code(t('boqList.col.code'), (r) => r.code),
      k.client(t('boqList.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.text('title', t('boqList.col.title'), (r) => f.l(r.title)),
      k.code(t('boqList.col.survey'), (r) => r.surveyCode, 'survey'),
      k.number('lines', t('boqList.col.lines'), (r) => r.items.length),
      k.money('net', t('boqList.col.net'), (r) => boqTotals(r).net),
      ...(canSeeCost ? [k.percent('margin', t('boqList.col.margin'), (r) => boqTotals(r).margin)] : []),
      k.status('status', t('boqList.col.status'), (r) => r.status)
    ],

    [k, f, t, canSeeCost]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('boqList.title')}
        description={ownDataOnly ? t('boqList.subtitleOwn') : t('boqList.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setStarting(true)}
            disabledReason={canStart ? undefined : t('common.noPermission')}
          >
            {t('crmForms.boq.new')}
          </Button>
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.draft'), value: count('draft') },
          // Submitted still waits for the Technical Manager; only an approved BOQ is ready to be priced.
          { label: t('status.submitted'), value: count('submitted'), sub: t('boqList.awaitingTechnical') },
          { label: t('status.approved'), value: count('approved'), sub: t('boqList.readyForQuote') },
          { label: t('status.quoted'), value: count('quoted') }
        ]}
      />

      <DataTable<BoqDocument>
        data={rows}
        columns={columns}
        getRowId={(r) => r.code}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="boq-register"
        exportTitle={t('boqList.title')}
        canExport={can('presales', 'export')}
        searchPlaceholder={t('boqList.search')}
        onRowClick={(r) => navigate({ to: '/presales/boq/$code', params: { code: r.code } })}
        filters={[
          {
            columnId: 'status',
            label: t('boqList.col.status'),
            options: ['draft', 'submitted', 'approved', 'rejected', 'quoted'].map((v) => ({
              value: v,
              label: t(`status.${v}`)
            }))
          }
        ]}
        emptyState={
          <EmptyState icon={TableIcon} title={t('boqList.emptyTitle')} description={t('boqList.emptyBody')} />
        }
      />

      <FormDialog
        schema={startBoqSchema}
        serverError={start.error}
        open={starting}
        onClose={() => setStarting(false)}
        title={t('crmForms.boq.title')}
        description={t('crmForms.boq.hint')}
        submitLabel={t('crmForms.boq.submit')}
        busy={start.isPending}
        fields={[
          {
            name: 'surveyId',
            label: t('crmForms.boq.survey'),
            type: 'select',
            required: true,
            full: true,
            options: surveyOptions,
            hint: surveyOptions.length === 0 ? t('crmForms.boq.none') : undefined
          }
        ]}
        onSubmit={({ surveyId }) => {
          const survey = (surveys ?? []).find((s) => s.id === surveyId);
          const existing = survey && boqOfSurvey.get(survey.code);
          if (existing) {
            setStarting(false);
            void openBoq(existing.code);
            return;
          }
          start.mutate(
            { surveyId },
            {
              onSuccess: (doc) => {
                toast.success(t('crmForms.boq.started', { code: doc.code }));
                setStarting(false);
                void openBoq(doc.code);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          );
        }}
      />
    </div>
  );
}

export function CostEstimationPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<BoqDocument>();
  const { data, isLoading, isError, refetch } = useBoqs();
  const rows = useMemo(() => (data ?? []).filter((b) => inScope(b)), [data, inScope]);
  const margins = rows.map((r) => boqTotals(r).margin);

  const columns = useMemo<ColumnDef<BoqDocument>[]>(
    () => [
      k.code(t('boqList.col.code'), (r) => r.code),
      k.client(t('boqList.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.money('materials', t('estimate.col.materials'), (r) => boqTotals(r).materialsCost),
      k.money('labor', t('estimate.col.labor'), (r) => r.costs.labor),
      k.money('programming', t('estimate.col.programming'), (r) => r.costs.programming),
      k.money('other', t('estimate.col.other'), (r) => r.costs.other),
      k.money('cost', t('estimate.col.cost'), (r) => boqTotals(r).totalCost),
      k.money('sell', t('estimate.col.sell'), (r) => boqTotals(r).net),
      k.percent('margin', t('boqList.col.margin'), (r) => boqTotals(r).margin),
      k.percent('target', t('estimate.col.target'), (r) => r.targetMargin)
    ],

    [k, t]
  );

  return (
    <div className={page}>
      <PageHeader title={t('estimate.title')} description={t('estimate.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('estimate.estimates'), value: f.number(rows.length) },
          {
            label: t('estimate.avgMargin'),
            value: f.percent(margins.length ? margins.reduce((a, b) => a + b, 0) / margins.length : 0, 1)
          },
          {
            label: t('estimate.below'),
            value: f.number(rows.filter((r) => boqTotals(r).margin < r.targetMargin).length),
            sub: t('estimate.belowSub')
          },
          { label: t('status.draft'), value: f.number(rows.filter((r) => r.status === 'draft').length) }
        ]}
      />

      <DataTable<BoqDocument>
        data={rows}
        columns={columns}
        getRowId={(r) => r.code}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="cost-estimation"
        exportTitle={t('estimate.title')}
        canExport={can('presales', 'export')}
        searchPlaceholder={t('boqList.search')}
        onRowClick={(r) => navigate({ to: '/presales/boq/$code', params: { code: r.code } })}
        emptyState={<EmptyState icon={CalculatorIcon} title={t('estimate.emptyTitle')} />}
      />
    </div>
  );
}

export function SubmittalsPage() {
  const partners = usePartnerList();
  const clientById = useClientById();
  const clients = useClientList();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user, role } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<Submittal>();
  const { data, isLoading, isError, refetch } = useSubmittals();
  const create = useCreateSubmittal();
  const setStatus = useSetSubmittalStatus();
  const [adding, setAdding] = useState(false);
  const [filesOf, setFilesOf] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Submittal | null>(null);
  const rows = useMemo(() => (data ?? []).filter(inScope), [data, inScope]);
  const details = useOpenRecord(data ? rows : undefined, byId, { keys: byCode });
  const recordLinks = useRecordLinks();
  const employeeById = useEmployeeById();
  const canEdit = can('presales', 'edit');
  const noAccess = t('common.noPermission');
  const consultants = partners.filter((p) => p.type === 'consultant');
  const update = (ids: string[], status: Submittal['status'], clear?: () => void, reason?: string) =>
    setStatus.mutate(
      { ids, status, reason },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          clear?.();
          setRejecting(null);
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  const maySubmit = maySubmitSubmittal(role);

  const rowActions = (r: Submittal) => (
    <>
      <Button
        size="xs"
        variant="ghost"
        icon={<PaperclipIcon />}
        aria-label={t('crmForms.submittalFiles.title')}
        onClick={() => setFilesOf(r.id)}
      >
        {f.number(r.files?.length ?? 0)}
      </Button>
      {r.status === 'draft' ? (
        <Button
          size="xs"
          icon={<SendIcon />}
          disabledReason={
            !maySubmit ? noAccess : revisionFiles(r).length === 0 ? t('submittals.blocked.noFile') : undefined
          }
          onClick={() => update([r.id], 'submitted')}
        >
          {t('submittals.submit')}
        </Button>
      ) : r.status === 'submitted' ? (
        // Only the reviewer decides, never on their own submittal; everyone else sees who it waits for.
        mayDecideSubmittal(role, user.id, r) ? (
          <>
            <Button size="xs" icon={<CheckIcon />} onClick={() => update([r.id], 'approved')}>
              {t('submittals.approved')}
            </Button>
            <Button size="xs" variant="ghost" icon={<XIcon />} onClick={() => setRejecting(r)}>
              {t('submittals.rejected')}
            </Button>
          </>
        ) : (
          <span className="text-xs text-fg-subtle">{t('submittals.awaitingReview')}</span>
        )
      ) : r.status === 'rejected' ? (
        <Button size="xs" disabledReason={maySubmit ? undefined : noAccess} onClick={() => update([r.id], 'draft')}>
          {t('submittals.newRevision')}
        </Button>
      ) : null}
    </>
  );

  const columns = useMemo<ColumnDef<Submittal>[]>(
    () => [
      k.code(t('submittals.col.code'), (r) => r.code),
      k.text('title', t('submittals.col.title'), (r) => f.l(r.title), true),
      k.label(
        'kind',
        t('submittals.col.kind'),
        (r) => r.kind,
        (r) => t(`submittals.kind.${r.kind}`)
      ),
      k.client(t('submittals.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.label(
        'system',
        t('submittals.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system].label)
      ),
      k.number('revision', t('submittals.col.revision'), (r) => r.revision),
      k.employee('engineer', t('submittals.col.engineer'), (r) => r.engineerId),
      k.status('status', t('submittals.col.status'), (r) => r.status),
      k.date('date', t('submittals.col.date'), (r) => r.date),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('submittals.title')}
        description={t('submittals.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('presales', 'create') ? undefined : noAccess}
          >
            {t('submittals.new')}
          </Button>
        }
      />

      <DataTable<Submittal>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="submittals"
        exportTitle={t('submittals.title')}
        canExport={can('presales', 'export')}
        searchPlaceholder={t('submittals.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'kind',
            label: t('submittals.col.kind'),
            options: kinds.map((v) => ({ value: v, label: t(`submittals.kind.${v}`) }))
          },
          {
            columnId: 'status',
            label: t('submittals.col.status'),
            options: ['draft', 'submitted', 'approved', 'rejected'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            columnId: 'system',
            label: t('submittals.col.system'),
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <Button
            size="xs"
            icon={<SendIcon />}
            disabledReason={maySubmit ? undefined : noAccess}
            onClick={() =>
              update(
                selected.filter((s) => s.status === 'draft').map((s) => s.id),
                'submitted',
                clear
              )
            }
          >
            {t('submittals.submit')}
          </Button>
        )}
        emptyState={
          <EmptyState icon={FileCheckIcon} title={t('submittals.emptyTitle')} description={t('submittals.emptyBody')} />
        }
      />

      <FormDialog
        schema={submittalSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('submittals.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        fields={[
          { name: 'title', label: t('submittals.col.title'), required: true, full: true },
          {
            name: 'kind',
            label: t('submittals.col.kind'),
            type: 'select',
            required: true,
            options: kinds.map((v) => ({ value: v, label: t(`submittals.kind.${v}`) }))
          },
          {
            name: 'system',
            label: t('submittals.col.system'),
            type: 'select',
            required: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          {
            name: 'clientId',
            label: t('submittals.col.client'),
            type: 'select',
            required: true,
            options: clients.map((c) => ({ value: c.id, label: f.l(c.name) }))
          },
          {
            name: 'consultantId',
            label: t('submittals.consultant'),
            type: 'select',
            required: true,
            options: consultants.map((c) => ({ value: c.id, label: f.l(c.name) }))
          }
        ]}
        onSubmit={(v) =>
          create.mutate(
            {
              title: { en: v.title, ar: v.title },
              kind: v.kind as SubmittalKind,
              system: v.system as SystemId,
              clientId: v.clientId,
              ownerId: clients.find((c) => c.id === v.clientId)?.ownerId ?? user.id,
              engineerId:
                user.dept === 'presales' ? user.id : (employees.find((e) => e.dept === 'presales')?.id ?? user.id),
              consultantId: v.consultantId
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />

      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.title)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('submittals.col.kind'), value: t(`submittals.kind.${details.record.kind}`) },
            { label: t('submittals.col.client'), value: f.l(clientById(details.record.clientId)?.name) },
            { label: t('submittals.col.system'), value: f.l(systemById[details.record.system].label) },
            { label: t('submittals.col.revision'), value: f.number(details.record.revision) },
            { label: t('submittals.col.engineer'), value: f.l(employeeById(details.record.engineerId)?.name) },
            {
              label: t('submittals.consultant'),
              value: f.l(partners.find((x) => x.id === details.record?.consultantId)?.name)
            },
            { label: t('submittals.col.date'), value: f.date(details.record.date) },
            { label: t('crmForms.submittalFiles.title'), value: f.number(details.record.files?.length ?? 0) }
          ]}
          links={recordLinks([
            { nav: 'clients', label: t('recSales.client'), to: `/clients/${details.record.clientId}` },
            {
              nav: 'partners',
              label: t('submittals.consultant'),
              to: `/sales/partners?open=${details.record.consultantId}`
            }
          ])}
          actions={<div className="flex flex-wrap items-center gap-1.5">{rowActions(details.record)}</div>}
        >
          <SubmittalDecisionLog submittal={details.record} />
        </RecordDetails>
      )}

      <FormDialog
        key={rejecting?.id ?? 'none'}
        schema={reasonSchema}
        serverError={setStatus.error}
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('submittals.rejectTitle', { code: rejecting?.code ?? '' })}
        description={t('submittals.rejectHint')}
        submitLabel={t('submittals.rejected')}
        submitTone="danger"
        busy={setStatus.isPending}
        fields={[{ name: 'reason', label: t('submittals.log.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) => rejecting && update([rejecting.id], 'rejected', undefined, v.reason)}
      />

      <SubmittalFilesDialog
        submittal={rows.find((r) => r.id === filesOf) ?? null}
        canEdit={canEdit}
        onClose={() => setFilesOf(null)}
      />
    </div>
  );
}

export function MaterialsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, canSeeCost, role } = usePermission();
  const navigate = useNavigate();
  const k = useColumnKit<CatalogProduct>();
  const { data, isLoading, isError, refetch } = useMaterials();
  const create = useCreateMaterial();
  const update = useUpdateMaterial();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CatalogProduct | null>(null);
  const [detailTab, setDetailTab] = useState<'details' | 'history'>('details');
  const canEdit = can('presales', 'edit');
  // PRE-02: the item's other prices, for roles that see costs.
  const priceFields: FormField[] = canSeeCost
    ? [
        { name: 'referencePrice', label: t('materials.pricing.referencePrice'), type: 'amount' },
        {
          name: 'pricingMode',
          label: t('materials.pricing.pricingMode'),
          type: 'select',
          hint: t('materials.pricing.modeHint'),
          options: [
            { value: '', label: t('materials.pricing.notSet') },
            ...PRICING_MODES.map((m) => ({ value: m, label: t(`materials.pricing.mode.${m}`) }))
          ]
        },
        {
          name: 'sellingPrice',
          label: t('materials.pricing.sellingPrice'),
          type: 'amount',
          showWhen: (v) => v.pricingMode === 'fixed' || Boolean(v.sellingPrice)
        },
        {
          name: 'marginPercent',
          label: t('materials.pricing.marginPercent'),
          type: 'percent',
          showWhen: (v) => v.pricingMode === 'costPlus' || Boolean(v.marginPercent)
        },
        {
          name: 'installCost',
          label: t('materials.pricing.installCost'),
          type: 'amount',
          hint: t('materials.pricing.costsHint')
        },
        {
          name: 'programmingCost',
          label: t('materials.pricing.programmingCost'),
          type: 'amount',
          hint: t('materials.pricing.costsHint')
        }
      ]
    : [];
  const pricesOf = (v: Record<string, unknown>) =>
    canSeeCost
      ? {
          referencePrice: v.referencePrice as number | null,
          sellingPrice: v.sellingPrice as number | null,
          pricingMode: v.pricingMode as CatalogPricingMode | null,
          marginPercent: v.marginPercent as number | null,
          installCost: v.installCost as number | null,
          programmingCost: v.programmingCost as number | null
        }
      : {};
  const priceText = (n: number | null | undefined) => (n == null ? t('materials.pricing.notSet') : f.money(n));
  const rows = data ?? [];
  const details = useOpenRecord(data, byId);
  const brands = Array.from(new Set(rows.map((r) => r.brand))).sort();

  const rowActions = (r: CatalogProduct) => (
    <Button
      size="xs"
      variant="ghost"
      icon={<PencilLineIcon />}
      disabledReason={canEdit ? undefined : t('common.noPermission')}
      onClick={() => setEditing(r)}
    >
      {t('crmForms.material.edit')}
    </Button>
  );

  const columns = useMemo<ColumnDef<CatalogProduct>[]>(
    () => [
      k.text('name', t('materials.col.name'), (r) => f.l(r.name), true),
      k.label(
        'system',
        t('materials.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system].label)
      ),
      k.label(
        'brand',
        t('materials.col.brand'),
        (r) => r.brand,
        (r) => r.brand
      ),
      k.code(t('materials.col.model'), (r) => r.model, 'model'),
      // PRE-03: the item code shared with the linked store item.
      k.code(t('itemMaster.sku'), (r) => r.sku ?? '', 'sku'),
      k.text('spec', t('crmForms.material.spec'), (r) => r.spec ?? ''),
      ...(canSeeCost
        ? [
            k.money('cost', t('materials.col.cost'), (r) => r.unitCost),
            k.money('sellingPrice', t('materials.col.sellingPrice'), (r) => r.sellingPrice ?? 0),
            k.text('pricingMode', t('materials.col.pricingMode'), (r) =>
              r.pricingMode ? t(`materials.pricing.mode.${r.pricingMode}`) : ''
            )
          ]
        : []),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canSeeCost, canEdit]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('materials.title')}
        description={t('materials.subtitle')}
        actions={
          <>
            {mayCall(role, 'presales', 'listItemLinks', true) && (
              <Button
                size="sm"
                variant="ghost"
                icon={<LinkIcon />}
                onClick={() => void navigate({ to: '/presales/item-links' })}
              >
                {t('itemMaster.links.title')}
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabledReason={can('presales', 'create') ? undefined : t('common.noPermission')}
            >
              {t('materials.new')}
            </Button>
          </>
        }
      />

      <DataTable<CatalogProduct>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="materials"
        exportTitle={t('materials.title')}
        importEntity="catalogPrices"
        canExport={can('presales', 'export')}
        searchPlaceholder={t('materials.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'system',
            label: t('materials.col.system'),
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { columnId: 'brand', label: t('materials.col.brand'), options: brands.map((b) => ({ value: b, label: b })) }
        ]}
        emptyState={<EmptyState icon={BoxesIcon} title={t('materials.emptyTitle')} />}
      />

      {details.record && (
        <RecordDetails
          open
          onClose={() => {
            setDetailTab('details');
            details.close();
          }}
          title={f.l(details.record.name)}
          subtitle={`${details.record.brand} · ${details.record.model}`}
          fields={
            detailTab === 'history'
              ? []
              : [
                  { label: t('materials.col.system'), value: f.l(systemById[details.record.system].label) },
                  { label: t('materials.col.brand'), value: details.record.brand },
                  { label: t('materials.col.model'), value: details.record.model },
                  { label: t('itemMaster.sku'), value: details.record.sku ?? t('itemMaster.noSku') },
                  ...(canSeeCost
                    ? [
                        { label: t('materials.col.cost'), value: f.money(details.record.unitCost) },
                        {
                          label: t('materials.pricing.field.referencePrice'),
                          value: priceText(details.record.referencePrice)
                        },
                        {
                          label: t('materials.pricing.pricingMode'),
                          value: details.record.pricingMode
                            ? t(`materials.pricing.mode.${details.record.pricingMode}`)
                            : t('materials.pricing.notSet')
                        },
                        {
                          label: t('materials.pricing.field.sellingPrice'),
                          value: priceText(details.record.sellingPrice)
                        },
                        {
                          label: t('materials.pricing.field.marginPercent'),
                          value:
                            details.record.marginPercent == null
                              ? t('materials.pricing.notSet')
                              : `${f.number(details.record.marginPercent)}%`
                        },
                        {
                          label: t('materials.pricing.field.installCost'),
                          value: priceText(details.record.installCost)
                        },
                        {
                          label: t('materials.pricing.field.programmingCost'),
                          value: priceText(details.record.programmingCost)
                        }
                      ]
                    : []),
                  ...(details.record.spec
                    ? [{ label: t('crmForms.material.spec'), value: details.record.spec, full: true }]
                    : []),
                  ...(details.record.image
                    ? [
                        {
                          label: t('crmForms.material.image'),
                          value: (
                            <img
                              src={details.record.image}
                              alt={f.l(details.record.name)}
                              className="max-h-40 rounded-lg border border-line bg-white object-contain p-1"
                            />
                          ),
                          full: true
                        }
                      ]
                    : [])
                ]
          }
          actions={rowActions(details.record)}
        >
          {canSeeCost && (
            <Tabs
              tabs={[
                { id: 'details', label: t('materials.tabs.details') },
                { id: 'history', label: t('materials.tabs.history') }
              ]}
              value={detailTab}
              onChange={setDetailTab}
            />
          )}
          {canSeeCost && detailTab === 'history' && <MaterialPriceHistory materialId={details.record.id} />}
          {detailTab === 'details' && <MaterialAlternatives material={details.record} catalog={rows} />}
        </RecordDetails>
      )}

      <FormDialog
        schema={materialSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('materials.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        fields={[
          { name: 'name', label: t('materials.col.name'), required: true, full: true },
          {
            name: 'system',
            label: t('materials.col.system'),
            type: 'select',
            required: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { name: 'brand', label: t('materials.col.brand'), required: true },
          { name: 'model', label: t('materials.col.model'), required: true },
          { name: 'sku', label: t('itemMaster.sku'), hint: t('itemMaster.skuHint') },
          { name: 'unitCost', label: t('materials.costAed'), type: 'amount', required: true },
          ...priceFields,
          { name: 'spec', label: t('crmForms.material.spec'), type: 'textarea', hint: t('crmForms.material.specHint') },
          {
            name: 'image',
            label: t('crmForms.material.image'),
            type: 'file',
            accept: 'image/png,image/jpeg,image/webp',
            hint: t('crmForms.material.imageHint'),
            full: true
          }
        ]}
        onSubmit={(v) =>
          create.mutate(
            {
              name: { en: v.name, ar: v.name },
              system: v.system as SystemId,
              brand: v.brand,
              model: v.model,
              unitCost: v.unitCost,
              sku: v.sku || undefined,
              spec: v.spec || undefined,
              image: v.image?.dataUrl,
              ...pricesOf(v)
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />

      <FormDialog
        key={`edit-${editing?.id ?? 'none'}`}
        schema={canSeeCost ? materialSchema : materialNoCostSchema}
        serverError={update.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('crmForms.material.editTitle')}
        description={editing ? `${editing.brand} · ${editing.model}` : undefined}
        submitLabel={t('common.save')}
        busy={update.isPending}
        initial={{
          name: editing ? f.l(editing.name) : '',
          system: editing?.system ?? '',
          brand: editing?.brand ?? '',
          model: editing?.model ?? '',
          sku: editing?.sku ?? '',
          unitCost: String(editing?.unitCost ?? ''),
          spec: editing?.spec ?? '',
          referencePrice: editing?.referencePrice == null ? '' : String(editing.referencePrice),
          sellingPrice: editing?.sellingPrice == null ? '' : String(editing.sellingPrice),
          pricingMode: editing?.pricingMode ?? '',
          marginPercent: editing?.marginPercent == null ? '' : String(editing.marginPercent),
          installCost: editing?.installCost == null ? '' : String(editing.installCost),
          programmingCost: editing?.programmingCost == null ? '' : String(editing.programmingCost),
          effectiveDate: '',
          priceNote: ''
        }}
        fields={[
          { name: 'name', label: t('materials.col.name'), required: true, full: true },
          {
            name: 'system',
            label: t('materials.col.system'),
            type: 'select',
            required: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { name: 'brand', label: t('materials.col.brand'), required: true },
          { name: 'model', label: t('materials.col.model'), required: true },
          { name: 'sku', label: t('itemMaster.sku'), hint: t('itemMaster.skuHint') },
          ...(canSeeCost
            ? [
                { name: 'unitCost', label: t('materials.costAed'), type: 'amount' as const, required: true },
                ...priceFields,
                {
                  name: 'effectiveDate',
                  label: t('materials.pricing.effectiveDate'),
                  type: 'date' as const,
                  hint: t('materials.pricing.effectiveHint')
                },
                { name: 'priceNote', label: t('materials.pricing.priceNote') }
              ]
            : []),
          {
            name: 'spec',
            label: t('crmForms.material.spec'),
            type: 'textarea' as const,
            hint: t('crmForms.material.specHint')
          },
          {
            name: 'image',
            label: t('crmForms.material.image'),
            type: 'file' as const,
            accept: 'image/png,image/jpeg,image/webp',
            hint: t('crmForms.material.imageHint'),
            full: true
          },
          ...(editing?.image
            ? [
                {
                  name: 'removeImage',
                  label: t('crmForms.material.imageNow'),
                  type: 'select' as const,
                  options: [
                    { value: '', label: t('crmForms.material.imageKeep') },
                    { value: 'yes', label: t('crmForms.material.imageRemove') }
                  ]
                }
              ]
            : [])
        ]}
        onSubmit={(v) =>
          editing &&
          update.mutate(
            {
              id: editing.id,
              name: v.name,
              system: v.system as SystemId,
              brand: v.brand,
              model: v.model,
              sku: v.sku || undefined,
              unitCost: canSeeCost ? (v as { unitCost?: number }).unitCost : undefined,
              ...pricesOf(v),
              ...(canSeeCost
                ? {
                    effectiveDate: (v as { effectiveDate?: string }).effectiveDate || undefined,
                    priceNote: (v as { priceNote?: string }).priceNote || undefined
                  }
                : {}),
              spec: v.spec,
              image: v.image?.dataUrl ?? (v.removeImage === 'yes' ? '' : undefined)
            },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
