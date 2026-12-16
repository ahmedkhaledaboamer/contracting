import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowRightLeftIcon, ConstructionIcon, FuelIcon, PencilIcon, PlusIcon } from 'lucide-react';
import type { Equipment, EquipmentLog } from '../../../types/site';
import { equipmentCategories, equipmentOwnerships, equipmentStatuses } from '../../../types/site';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useEmployeeById, useEmployeeList, useSupplierList } from '../../../hooks/useLookups';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { siteToday, useEquipment, useEquipmentCosts, useEquipmentLogs, useSiteProjects } from '../api';
import { SiteStatusBadge } from '../components/SiteStatusBadge';
import { useSiteColumns } from '../components/useSiteColumns';
import { equipmentAlerts, isGone, movesFor, type EquipmentAlert } from '../equipmentRules';
import { siteRepository } from '../repository';
import { equipmentLogSchema, equipmentSchema, moveSchema } from '../schemas';

type Tab = 'register' | 'logs' | 'costs';
type Form = { kind: 'new' } | { kind: 'edit' | 'move'; row: Equipment } | { kind: 'log'; row?: Equipment };
const rowId = (r: { id: string }) => r.id;

/** Site Operations › Equipment & Plant: the register of owned and hired plant, its moves, daily usage and cost. */
export function EquipmentPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, canSeeCost } = usePermission();
  const may = (operation: string) => mayCall(role, 'site', operation, false);
  const mayReadCosts = mayCall(role, 'site', 'equipmentCosts', true);
  const [tab, setTab] = useState<Tab>('register');
  const register = useEquipment();
  const logs = useEquipmentLogs();
  const costs = useEquipmentCosts(tab === 'costs' && mayReadCosts);
  const projects = useSiteProjects();
  const employees = useEmployeeList();
  const employeeById = useEmployeeById();
  const suppliers = useSupplierList();
  const [form, setForm] = useState<Form | null>(null);
  const kr = useSiteColumns<Equipment>();
  const kl = useSiteColumns<EquipmentLog>();
  const create = useCommand(siteRepository.createEquipment);
  const update = useCommand(siteRepository.updateEquipment);
  const move = useCommand(siteRepository.moveEquipment);
  const addLog = useCommand(siteRepository.addEquipmentLog);
  const { record: viewing, open, close } = useOpenRecord(register.data, rowId);
  const today = siteToday();
  const closeForm = () => setForm(null);
  const said = (message: string) => ({
    onSuccess: () => {
      toast.success(t(message));
      closeForm();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });

  const nameOf = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—');
  const pieceOf = (id: string) => register.data?.find((e) => e.id === id);
  const projectLabel = (id: string | undefined) => {
    const p = projects.byId(id);
    return p ? `${p.code} · ${f.l(p.title)}` : (id ?? '—');
  };
  const locationOf = (e: Equipment) => (e.projectId ? projects.codeOf(e.projectId) : t('siteOps.equipment.yard'));
  const ownershipOf = (e: Equipment) =>
    e.ownership === 'rented' && e.supplierName
      ? t('siteOps.equipment.rentedFrom', { name: f.l(e.supplierName) })
      : t(`siteOps.equipment.ownerships.${e.ownership}`);
  const alertText = (a: EquipmentAlert) => {
    const what = t(`siteOps.equipment.alerts.${a.kind}`);
    if (a.days < 0) return t('siteOps.equipment.alerts.overdue', { what, n: f.number(-a.days) });
    if (a.days === 0) return t('siteOps.equipment.alerts.today', { what });
    return t('siteOps.equipment.alerts.due', { what, n: f.number(a.days) });
  };
  const alertBadges = (e: Equipment) =>
    equipmentAlerts(e, today).map((a) => (
      <Badge key={a.kind} tone={a.days < 0 ? 'danger' : 'warning'}>
        {alertText(a)}
      </Badge>
    ));

  const onSite = (register.data ?? []).filter((e) => e.status === 'onSite');
  const tiles = [
    { label: t('siteOps.equipment.tiles.onSite'), value: f.number(onSite.length) },
    {
      label: t('siteOps.equipment.tiles.inYard'),
      value: f.number((register.data ?? []).filter((e) => e.status === 'available').length)
    },
    {
      label: t('siteOps.equipment.tiles.maintenance'),
      value: f.number((register.data ?? []).filter((e) => e.status === 'maintenance').length)
    },
    {
      label: t('siteOps.equipment.tiles.alerts'),
      value: f.number((register.data ?? []).filter((e) => equipmentAlerts(e, today).length > 0).length),
      sub: t('siteOps.equipment.tiles.alertsHint')
    }
  ];

  const registerColumns = useMemo<ColumnDef<Equipment>[]>(
    () => [
      kr.code(t('siteOps.equipment.col.code'), (r) => r.code),
      kr.text(
        'name',
        t('siteOps.equipment.col.name'),
        (r) => f.l(r.name),
        true,
        (r) => `${r.plateOrSerial} ${r.make}`
      ),
      kr.label(
        'category',
        t('siteOps.equipment.col.category'),
        (r) => r.category,
        (r) => t(`siteOps.equipment.categories.${r.category}`)
      ),
      kr.label('ownership', t('siteOps.equipment.col.ownership'), (r) => r.ownership, ownershipOf),
      kr.text('location', t('siteOps.equipment.col.location'), locationOf),
      kr.siteStatus('status', t('siteOps.common.status'), (r) => r.status),
      kr.text('operator', t('siteOps.equipment.col.operator'), (r) => nameOf(r.operatorId)),
      ...(canSeeCost ? [kr.money('rate', t('siteOps.equipment.col.rate'), (r) => r.dailyRate)] : []),
      kr.number('hourMeter', t('siteOps.equipment.col.hourMeter'), (r) => r.hourMeter),
      {
        id: 'alerts',
        enableSorting: false,
        accessorFn: (r) => equipmentAlerts(r, today).map(alertText).join(' · '),
        header: t('siteOps.equipment.col.alerts'),
        meta: { label: t('siteOps.equipment.col.alerts') },
        cell: ({ row }) => <div className="flex flex-wrap gap-1">{alertBadges(row.original)}</div>
      },
      kr.actions((r) =>
        isGone(r.status) ? null : (
          <>
            {may('updateEquipment') && (
              <Button size="xs" variant="ghost" icon={<PencilIcon />} onClick={() => setForm({ kind: 'edit', row: r })}>
                {t('siteOps.equipment.edit')}
              </Button>
            )}
            {may('moveEquipment') && (
              <Button size="xs" icon={<ArrowRightLeftIcon />} onClick={() => setForm({ kind: 'move', row: r })}>
                {t('siteOps.equipment.move')}
              </Button>
            )}
            {r.status === 'onSite' && may('addEquipmentLog') && (
              <Button size="xs" icon={<FuelIcon />} onClick={() => setForm({ kind: 'log', row: r })}>
                {t('siteOps.equipment.logUsage')}
              </Button>
            )}
          </>
        )
      )
    ],
    // `may` and the lookups follow the role and the loaded lists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kr, t, f, role, canSeeCost, today, projects, employeeById]
  );

  const logColumns = useMemo<ColumnDef<EquipmentLog>[]>(
    () => [
      kl.code(t('siteOps.equipment.col.log'), (r) => r.code),
      kl.date('date', t('siteOps.common.date'), (r) => r.date),
      kl.text('equipment', t('siteOps.equipment.col.name'), (r) => {
        const e = pieceOf(r.equipmentId);
        return e ? `${e.code} · ${f.l(e.name)}` : r.equipmentId;
      }),
      kl.code(t('siteOps.common.project'), (r) => projects.codeOf(r.projectId), 'project'),
      kl.number('hoursWorked', t('siteOps.equipment.fields.hoursWorked'), (r) => r.hoursWorked),
      kl.number('idleHours', t('siteOps.equipment.fields.idleHours'), (r) => r.idleHours),
      kl.number('fuel', t('siteOps.equipment.fields.fuelLitres'), (r) => r.fuelLitres),
      kl.number('days', t('siteOps.equipment.col.days'), (r) => r.days),
      ...(canSeeCost ? [kl.money('cost', t('siteOps.equipment.col.cost'), (r) => r.cost)] : []),
      kl.text('operator', t('siteOps.equipment.col.operator'), (r) => nameOf(r.operatorId)),
      kl.employee('by', t('siteOps.equipment.col.loggedBy'), (r) => r.by)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kl, t, f, canSeeCost, projects, register.data, employeeById]
  );

  const row = form && form.kind !== 'new' ? form.row : undefined;
  const editing = form?.kind === 'edit' ? form.row : undefined;
  const staff = employees.map((e) => ({ value: e.id, label: f.l(e.name) }));
  const projectOptions = projects.open.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }));
  const equipmentFields = (isNew: boolean) => [
    { name: 'nameEn', label: t('siteOps.equipment.fields.name'), required: true },
    { name: 'nameAr', label: t('siteOps.equipment.fields.nameAr') },
    {
      name: 'category',
      label: t('siteOps.equipment.fields.category'),
      type: 'select' as const,
      required: true,
      options: equipmentCategories.map((c) => ({ value: c, label: t(`siteOps.equipment.categories.${c}`) }))
    },
    {
      name: 'ownership',
      label: t('siteOps.equipment.fields.ownership'),
      type: 'select' as const,
      required: true,
      hint: isNew ? undefined : t('siteOps.equipment.fields.ownershipFixed'),
      options: equipmentOwnerships
        .filter((o) => isNew || o === editing?.ownership)
        .map((o) => ({ value: o, label: t(`siteOps.equipment.ownerships.${o}`) }))
    },
    { name: 'make', label: t('siteOps.equipment.fields.make'), required: true },
    { name: 'model', label: t('siteOps.equipment.fields.model') },
    { name: 'plateOrSerial', label: t('siteOps.equipment.fields.plateOrSerial'), required: true },
    {
      name: 'supplierId',
      label: t('siteOps.equipment.fields.supplier'),
      type: 'select' as const,
      required: true,
      showWhen: (v: Record<string, string | string[]>) => v.ownership === 'rented',
      options: suppliers.map((s) => ({ value: s.id, label: f.l(s.name) }))
    },
    {
      name: 'dailyRate',
      label: t('siteOps.equipment.fields.dailyRate'),
      type: 'amount' as const,
      required: true,
      hint: t('siteOps.equipment.fields.dailyRateHint')
    },
    {
      name: 'operatorId',
      label: t('siteOps.equipment.fields.operator'),
      type: 'select' as const,
      options: [{ value: '', label: '—' }, ...staff]
    },
    {
      name: 'hourMeter',
      label: t('siteOps.equipment.fields.hourMeter'),
      type: 'quantity' as const,
      decimals: 1,
      required: true
    },
    { name: 'nextServiceDate', label: t('siteOps.equipment.fields.nextServiceDate'), type: 'date' as const },
    { name: 'insuranceExpiry', label: t('siteOps.equipment.fields.insuranceExpiry'), type: 'date' as const },
    { name: 'registrationExpiry', label: t('siteOps.equipment.fields.registrationExpiry'), type: 'date' as const },
    ...(isNew
      ? [
          {
            name: 'projectId',
            label: t('siteOps.equipment.fields.project'),
            type: 'select' as const,
            hint: t('siteOps.equipment.fields.projectHint'),
            options: [{ value: '', label: t('siteOps.equipment.yard') }, ...projectOptions]
          }
        ]
      : [])
  ];
  const toDetails = (v: ReturnType<typeof equipmentSchema.parse>) => ({
    name: { en: v.nameEn, ar: v.nameAr },
    category: v.category,
    make: v.make,
    model: v.model,
    plateOrSerial: v.plateOrSerial,
    ownership: v.ownership,
    supplierId: v.ownership === 'rented' ? v.supplierId : undefined,
    dailyRate: v.dailyRate,
    operatorId: v.operatorId || undefined,
    hourMeter: v.hourMeter,
    nextServiceDate: v.nextServiceDate || undefined,
    insuranceExpiry: v.insuranceExpiry || undefined,
    registrationExpiry: v.registrationExpiry || undefined
  });
  const movable = row ? movesFor(row) : [];
  const logTarget = form?.kind === 'log' ? form.row : undefined;

  return (
    <div className={page}>
      <PageHeader
        title={t('siteOps.equipment.title')}
        description={t('siteOps.equipment.subtitle')}
        actions={
          <>
            {may('addEquipmentLog') && (
              <Button
                size="sm"
                icon={<FuelIcon />}
                disabledReason={onSite.length ? undefined : t('siteOps.equipment.noneOnSite')}
                onClick={() => setForm({ kind: 'log' })}
              >
                {t('siteOps.equipment.logUsage')}
              </Button>
            )}
            {may('createEquipment') && (
              <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setForm({ kind: 'new' })}>
                {t('siteOps.equipment.new')}
              </Button>
            )}
          </>
        }
      />
      <StatTiles tiles={tiles} isLoading={register.isLoading} />
      <Tabs
        tabs={[
          { id: 'register' as const, label: t('siteOps.equipment.tabs.register'), count: register.data?.length },
          { id: 'logs' as const, label: t('siteOps.equipment.tabs.logs') },
          ...(mayReadCosts ? [{ id: 'costs' as const, label: t('siteOps.equipment.tabs.costs') }] : [])
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'register' ? (
        <DataTable<Equipment>
          data={register.data ?? []}
          columns={registerColumns}
          getRowId={rowId}
          isLoading={register.isLoading}
          isError={register.isError}
          onRetry={() => void register.refetch()}
          onRowClick={open}
          exportName="equipment-register"
          exportTitle={t('siteOps.equipment.title')}
          searchPlaceholder={t('siteOps.equipment.search')}
          filters={[
            {
              columnId: 'status',
              label: t('siteOps.common.status'),
              options: equipmentStatuses.map((s) => ({ value: s, label: t(`siteOps.status.${s}`) }))
            },
            {
              columnId: 'category',
              label: t('siteOps.equipment.col.category'),
              options: equipmentCategories.map((c) => ({ value: c, label: t(`siteOps.equipment.categories.${c}`) }))
            },
            {
              columnId: 'ownership',
              label: t('siteOps.equipment.col.ownership'),
              options: equipmentOwnerships.map((o) => ({ value: o, label: t(`siteOps.equipment.ownerships.${o}`) }))
            }
          ]}
          emptyState={
            <EmptyState
              icon={ConstructionIcon}
              title={t('siteOps.equipment.empty')}
              description={t('siteOps.equipment.emptyBody')}
            />
          }
        />
      ) : tab === 'logs' ? (
        <DataTable<EquipmentLog>
          data={logs.data ?? []}
          columns={logColumns}
          getRowId={rowId}
          isLoading={logs.isLoading}
          isError={logs.isError}
          onRetry={() => void logs.refetch()}
          exportName="equipment-usage"
          exportTitle={t('siteOps.equipment.tabs.logs')}
          initialSorting={[{ id: 'date', desc: true }]}
          emptyState={<EmptyState icon={FuelIcon} title={t('siteOps.equipment.noLogs')} />}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <p className="border-b border-line px-3 py-2 text-xs text-fg-subtle">{t('siteOps.equipment.costsHint')}</p>
          <table className="w-full text-[13px]">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start">{t('siteOps.common.project')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.equipment.col.logs')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.equipment.fields.hoursWorked')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.equipment.fields.idleHours')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.equipment.fields.fuelLitres')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.equipment.col.days')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.equipment.col.cost')}</th>
              </tr>
            </thead>
            {(costs.data?.rows ?? []).map((r) => (
              <tbody key={r.projectId} className="border-t border-line">
                <tr className="font-medium">
                  <td className="px-3 py-2">{projectLabel(r.projectId)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.logs)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.hours)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.idleHours)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.fuelLitres)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.days)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.money(r.cost)}</td>
                </tr>
                {r.equipment.map((x) => {
                  const e = pieceOf(x.equipmentId);
                  return (
                    <tr key={x.equipmentId} className="text-fg-muted">
                      <td className="py-1.5 pe-3 ps-8">{e ? `${e.code} · ${f.l(e.name)}` : x.equipmentId}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(x.logs)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(x.hours)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(x.idleHours)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(x.fuelLitres)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(x.days)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.money(x.cost)}</td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="px-3 py-2">{t('siteOps.common.total')}</td>
                <td />
                <td className="px-3 py-2 text-end tabular-nums">{f.number(costs.data?.totalHours ?? 0)}</td>
                <td colSpan={3} />
                <td className="px-3 py-2 text-end tabular-nums">{f.money(costs.data?.totalCost ?? 0)}</td>
              </tr>
            </tfoot>
          </table>
          {costs.data && costs.data.rows.length === 0 && (
            <EmptyState icon={FuelIcon} title={t('siteOps.equipment.noLogs')} />
          )}
        </div>
      )}

      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${viewing.code} · ${f.l(viewing.name)}` : ''}
        subtitle={viewing && <SiteStatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                {
                  label: t('siteOps.equipment.fields.category'),
                  value: t(`siteOps.equipment.categories.${viewing.category}`)
                },
                {
                  label: t('siteOps.equipment.fields.makeModel'),
                  value: [viewing.make, viewing.model].filter(Boolean).join(' ')
                },
                { label: t('siteOps.equipment.fields.plateOrSerial'), value: viewing.plateOrSerial },
                { label: t('siteOps.equipment.fields.ownership'), value: ownershipOf(viewing) },
                {
                  label: t('siteOps.equipment.col.location'),
                  value: viewing.projectId ? projectLabel(viewing.projectId) : locationOf(viewing)
                },
                { label: t('siteOps.equipment.fields.operator'), value: nameOf(viewing.operatorId) },
                ...(canSeeCost
                  ? [{ label: t('siteOps.equipment.fields.dailyRate'), value: f.money(viewing.dailyRate) }]
                  : []),
                { label: t('siteOps.equipment.fields.hourMeter'), value: f.number(viewing.hourMeter) },
                {
                  label: t('siteOps.equipment.fields.nextServiceDate'),
                  value: viewing.nextServiceDate ? f.date(viewing.nextServiceDate) : undefined
                },
                {
                  label: t('siteOps.equipment.fields.insuranceExpiry'),
                  value: viewing.insuranceExpiry ? f.date(viewing.insuranceExpiry) : undefined
                },
                {
                  label: t('siteOps.equipment.fields.registrationExpiry'),
                  value: viewing.registrationExpiry ? f.date(viewing.registrationExpiry) : undefined
                },
                {
                  label: t('siteOps.equipment.col.alerts'),
                  value: equipmentAlerts(viewing, today).length ? (
                    <span className="flex flex-wrap gap-1">{alertBadges(viewing)}</span>
                  ) : undefined
                }
              ]
            : []
        }
      >
        <section>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.equipment.history')}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {viewing?.movements.map((m) => (
              <li key={m.id} className="px-3 py-2">
                <p className="font-medium">
                  {t(`siteOps.equipment.moves.${m.kind}`)}
                  {m.projectId ? ` · ${projectLabel(m.projectId)}` : ''}
                </p>
                <p className="text-xs text-fg-subtle">
                  {f.date(m.date)} · {nameOf(m.by)}
                  {m.fromProjectId
                    ? ` · ${t('siteOps.equipment.fromProject', { code: projects.codeOf(m.fromProjectId) })}`
                    : ''}
                  {m.note ? ` · ${m.note}` : ''}
                </p>
              </li>
            ))}
            {viewing?.movements.length === 0 && (
              <li className="px-3 py-2 text-xs text-fg-subtle">{t('siteOps.equipment.noMoves')}</li>
            )}
          </ul>
        </section>
      </RecordDetails>

      <FormDialog
        key={form?.kind === 'new' ? 'new-open' : 'new-closed'}
        open={form?.kind === 'new'}
        onClose={closeForm}
        title={t('siteOps.equipment.new')}
        submitLabel={t('common.save')}
        size="lg"
        busy={create.isPending}
        serverError={create.error}
        schema={equipmentSchema}
        initial={{ ownership: 'owned', hourMeter: '0' }}
        fields={equipmentFields(true)}
        onSubmit={(v) =>
          create.mutate({ ...toDetails(v), projectId: v.projectId || undefined }, said('common.created'))
        }
      />
      <FormDialog
        key={editing ? `edit-${editing.id}` : 'edit-closed'}
        open={Boolean(editing)}
        onClose={closeForm}
        title={editing ? `${editing.code} · ${f.l(editing.name)}` : ''}
        submitLabel={t('common.save')}
        size="lg"
        busy={update.isPending}
        serverError={update.error}
        schema={equipmentSchema}
        initial={
          editing && {
            nameEn: editing.name.en,
            nameAr: editing.name.ar === editing.name.en ? '' : editing.name.ar,
            category: editing.category,
            make: editing.make,
            model: editing.model,
            plateOrSerial: editing.plateOrSerial,
            ownership: editing.ownership,
            supplierId: editing.supplierId ?? '',
            dailyRate: String(editing.dailyRate),
            operatorId: editing.operatorId ?? '',
            hourMeter: String(editing.hourMeter),
            nextServiceDate: editing.nextServiceDate ?? '',
            insuranceExpiry: editing.insuranceExpiry ?? '',
            registrationExpiry: editing.registrationExpiry ?? ''
          }
        }
        fields={equipmentFields(false)}
        onSubmit={(v) => editing && update.mutate({ id: editing.id, ...toDetails(v) }, said('common.updated'))}
      />
      <FormDialog
        key={form?.kind === 'move' ? `move-${row?.id}` : 'move-closed'}
        open={form?.kind === 'move'}
        onClose={closeForm}
        title={t('siteOps.equipment.moveTitle', { code: row?.code ?? '' })}
        description={row ? `${f.l(row.name)} · ${locationOf(row)}` : ''}
        submitLabel={t('common.save')}
        busy={move.isPending}
        serverError={move.error}
        schema={moveSchema}
        initial={{ date: today, kind: movable.length === 1 ? movable[0] : '' }}
        fields={[
          {
            name: 'kind',
            label: t('siteOps.equipment.fields.move'),
            type: 'select',
            required: true,
            options: movable.map((k) => ({ value: k, label: t(`siteOps.equipment.moveTo.${k}`) }))
          },
          {
            name: 'projectId',
            label: t('siteOps.equipment.fields.project'),
            type: 'select',
            required: true,
            showWhen: (v) => v.kind === 'allocate',
            options: projectOptions.filter((o) => o.value !== row?.projectId)
          },
          { name: 'date', label: t('siteOps.common.date'), type: 'date', required: true },
          {
            name: 'note',
            label: t('siteOps.common.note'),
            type: 'textarea',
            hint: t('siteOps.equipment.fields.noteHint')
          }
        ]}
        onSubmit={(v) =>
          row &&
          move.mutate(
            {
              id: row.id,
              kind: v.kind,
              date: v.date,
              projectId: v.kind === 'allocate' ? v.projectId : undefined,
              note: v.note || undefined
            },
            said('common.updated')
          )
        }
      />
      <FormDialog
        key={form?.kind === 'log' ? `log-${logTarget?.id ?? 'any'}` : 'log-closed'}
        open={form?.kind === 'log'}
        onClose={closeForm}
        title={t('siteOps.equipment.logUsage')}
        description={t('siteOps.equipment.logHint')}
        submitLabel={t('common.save')}
        busy={addLog.isPending}
        serverError={addLog.error}
        schema={equipmentLogSchema}
        initial={{ equipmentId: logTarget?.id ?? '', date: today, idleHours: '0', fuelLitres: '0' }}
        fields={[
          {
            name: 'equipmentId',
            label: t('siteOps.equipment.fields.equipment'),
            type: 'select',
            required: true,
            full: true,
            options: onSite.map((e) => ({
              value: e.id,
              label: `${e.code} · ${f.l(e.name)} · ${projects.codeOf(e.projectId)}`
            }))
          },
          { name: 'date', label: t('siteOps.common.date'), type: 'date', required: true },
          {
            name: 'hoursWorked',
            label: t('siteOps.equipment.fields.hoursWorked'),
            type: 'quantity',
            decimals: 1,
            required: true
          },
          {
            name: 'idleHours',
            label: t('siteOps.equipment.fields.idleHours'),
            type: 'quantity',
            decimals: 1,
            required: true
          },
          {
            name: 'fuelLitres',
            label: t('siteOps.equipment.fields.fuelLitres'),
            type: 'quantity',
            decimals: 1,
            required: true
          },
          {
            name: 'operatorId',
            label: t('siteOps.equipment.fields.operator'),
            type: 'select',
            hint: t('siteOps.equipment.fields.operatorHint'),
            options: [{ value: '', label: '—' }, ...staff]
          },
          { name: 'note', label: t('siteOps.common.note'), type: 'textarea' }
        ]}
        onSubmit={(v) => {
          const e = pieceOf(v.equipmentId);
          if (!e?.projectId) return;
          addLog.mutate(
            {
              equipmentId: e.id,
              projectId: e.projectId,
              date: v.date,
              hoursWorked: v.hoursWorked,
              idleHours: v.idleHours,
              fuelLitres: v.fuelLitres,
              operatorId: v.operatorId || undefined,
              note: v.note || undefined
            },
            said('common.created')
          );
        }}
      />
    </div>
  );
}
