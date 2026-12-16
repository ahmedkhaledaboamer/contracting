import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CarIcon, PlusIcon } from 'lucide-react';
import type { Vehicle, VehicleViolation } from '../../../types/time';
import { violationKinds } from '../../../types/time';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Tabs } from '../../../components/ui/Tabs';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById, useEmployeeList, useProjectList } from '../../../hooks/useLookups';
import { departments } from '../../../config/departments';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { usePayrollRuns } from '../../backoffice/api';
import { PROOF_ACCEPT } from '../../finance/schemas';
import { monthOptions, todayDay, usePayPolicy } from '../payUi';
import { hrRepository } from '../repository';
import {
  handoverSchema,
  paidSchema,
  partySchema,
  recoverSchema,
  takeBackSchema,
  useFleetCosts,
  useVehicles,
  useViolations,
  vehicleSchema,
  violationSchema
} from '../timeUi';

const vehicleId = (v: Vehicle) => v.id;
type VehicleForm = { kind: 'edit' | 'out' | 'in'; vehicle: Vehicle };
type CaseForm = { kind: 'decide' | 'recover' | 'paid'; row: VehicleViolation };

/** HR › Vehicles (HR-06): who drives what, its papers, and the fines and damage on it. */
export function FleetPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employees = useEmployeeList();
  const employeeById = useEmployeeById();
  const vehicles = useVehicles();
  const violations = useViolations();
  const payPolicy = usePayPolicy();
  const runs = usePayrollRuns();
  const [tab, setTab] = useState<'vehicles' | 'cases' | 'costs'>('vehicles');
  const projects = useProjectList();
  const costs = useFleetCosts(tab === 'costs');
  const [form, setForm] = useState<VehicleForm | null>(null);
  const [caseForm, setCaseForm] = useState<CaseForm | null>(null);
  const [adding, setAdding] = useState(false);
  const kv = useColumnKit<Vehicle>();
  const kc = useColumnKit<VehicleViolation>();
  const save = useCommand(hrRepository.saveVehicle);
  const out = useCommand(hrRepository.handOverVehicle);
  const back = useCommand(hrRepository.takeBackVehicle);
  const add = useCommand(hrRepository.addViolation);
  const decide = useCommand(hrRepository.decideViolation);
  const recover = useCommand(hrRepository.recoverViolation);
  const pay = useCommand(hrRepository.payViolation);
  const { record: viewing, open, close } = useOpenRecord(vehicles.data, vehicleId);
  const may = (operation: string) => mayCall(role, 'hr', operation, false);
  const isHr = may('saveVehicle');
  const nameOf = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—');
  const vehicleOf = (id: string) => vehicles.data?.find((v) => v.id === id);
  const staff = employees.map((e) => ({ value: e.id, label: f.l(e.name) }));
  const today = todayDay();
  const said = (done: () => void) => ({
    onSuccess: () => {
      toast.success(t('common.updated'));
      done();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const closeForm = () => setForm(null);
  const closeCase = () => setCaseForm(null);

  const vehicleColumns = useMemo<ColumnDef<Vehicle>[]>(
    () => [
      kv.code(t('hr.asset.code'), (r) => r.code),
      kv.text('name', t('hr.asset.name'), (r) => r.name, true),
      kv.text('plate', t('hrFleet.plate'), (r) => r.plate ?? '—'),
      kv.text('holder', t('hrFleet.driver'), (r) => nameOf(r.employeeId)),
      kv.number('mileage', t('hrFleet.mileage'), (r) => r.mileage),
      kv.date('licence', t('hrFleet.licence'), (r) => r.licenceExpiry),
      kv.date('insurance', t('hrFleet.insurance'), (r) => r.insuranceExpiry),
      kv.date('service', t('hrFleet.service'), (r) => r.serviceDate),
      kv.status('status', t('finance.inv.status'), (r) => r.status),
      kv.actions((r) =>
        isHr && r.status !== 'retired' ? (
          <>
            <Button size="xs" variant="ghost" onClick={() => setForm({ kind: 'edit', vehicle: r })}>
              {t('hrRules.change')}
            </Button>
            <Button size="xs" onClick={() => setForm({ kind: r.status === 'available' ? 'out' : 'in', vehicle: r })}>
              {t(r.status === 'available' ? 'hrFleet.handOver' : 'hrFleet.takeBack')}
            </Button>
          </>
        ) : null
      )
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kv, t, f, isHr, employeeById]
  );

  const caseColumns = useMemo<ColumnDef<VehicleViolation>[]>(
    () => [
      kc.date('at', t('hr.att.day'), (r) => r.at),
      kc.text('vehicle', t('hrFleet.vehicle'), (r) => vehicleOf(r.assetId)?.name ?? r.assetId),
      kc.text('kind', t('hrTime.kind'), (r) => t(`hrFleet.kinds.${r.kind}`)),
      kc.text('description', t('hrFleet.description'), (r) => r.description),
      kc.text('amount', t('hrFleet.total'), (r) => f.money(r.amount)),
      kc.text('driver', t('hrFleet.driver'), (r) =>
        r.driverId
          ? nameOf(r.driverId)
          : r.suggestedDriverId
            ? t('hrFleet.suggested', { name: nameOf(r.suggestedDriverId) })
            : '—'
      ),
      kc.text('state', t('finance.inv.status'), (r) => t(`hrFleet.states.${r.party ?? r.status}`)),
      kc.text('part', t('hrFleet.employeePart'), (r) => (r.employeeAmount ? f.money(r.employeeAmount) : '—')),
      kc.actions((r) => (
        <>
          {r.status === 'pending' && may('decideViolation') && (
            <Button
              size="xs"
              disabledReason={r.by === user.id ? t('hr.fleet.err.own') : undefined}
              onClick={() => setCaseForm({ kind: 'decide', row: r })}
            >
              {t('hrFleet.decide')}
            </Button>
          )}
          {r.status === 'decided' && r.employeeAmount > 0 && may('recoverViolation') && (
            <Button size="xs" onClick={() => setCaseForm({ kind: 'recover', row: r })}>
              {t(r.deductionId ? 'hrFleet.recoverAgain' : 'hrFleet.recover')}
            </Button>
          )}
          {!r.paid && r.status !== 'dropped' && may('payViolation') && (
            <Button size="xs" variant="ghost" onClick={() => setCaseForm({ kind: 'paid', row: r })}>
              {t('hrFleet.paid')}
            </Button>
          )}
        </>
      ))
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kc, t, f, role, user.id, employeeById, vehicles.data]
  );

  const editing = form?.vehicle;
  const row = caseForm?.row;
  const partyIs =
    (...parties: string[]) =>
    (v: Record<string, string | string[]>) =>
      parties.includes(String(v.party));
  const handFields = [
    { name: 'mileage', label: t('hrFleet.mileage'), type: 'quantity' as const, required: true },
    { name: 'condition', label: t('hrFleet.condition'), type: 'textarea' as const, required: true, full: true }
  ];

  return (
    <div className={page}>
      <PageHeader
        title={t('hrFleet.title')}
        description={t('hrFleet.subtitle')}
        actions={
          may('addViolation') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setAdding(true)}>
              {t('hrFleet.addCase')}
            </Button>
          )
        }
      />
      <Tabs
        tabs={[
          { id: 'vehicles' as const, label: t('hrFleet.tabs.vehicles') },
          { id: 'cases' as const, label: t('hrFleet.tabs.cases') },
          ...(may('fleetCosts') ? [{ id: 'costs' as const, label: t('hrFleet.tabs.costs') }] : [])
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'costs' ? (
        <div className="rounded-lg border border-line">
          <p className="border-b border-line px-3 py-2 text-xs text-fg-subtle">
            {t('hrFleet.costs.hint', {
              by: t(`hrFleet.costs.by.${costs.data?.by ?? payPolicy.data?.fleetCostBy ?? 'department'}`)
            })}
          </p>
          <table className="w-full text-[13px]">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start">{t(`hrFleet.costs.by.${costs.data?.by ?? 'department'}`)}</th>
                <th className="px-3 py-2 text-end">{t('hrFleet.costs.cases')}</th>
                <th className="px-3 py-2 text-end">{t('hrFleet.total')}</th>
              </tr>
            </thead>
            <tbody>
              {(costs.data?.rows ?? []).map((r) => (
                <tr key={r.key} className="border-t border-line">
                  <td className="px-3 py-2">
                    {r.key === 'unallocated'
                      ? t('hrFleet.costs.unallocated')
                      : costs.data?.by === 'project'
                        ? (projects.find((p) => p.id === r.key)?.code ?? r.key)
                        : f.l(departments.find((d) => d.id === r.key)?.label) || r.key}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.cases)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.money(r.amount)}</td>
                </tr>
              ))}
              <tr className="border-t border-line font-semibold">
                <td className="px-3 py-2">{t('hrFleet.total')}</td>
                <td />
                <td className="px-3 py-2 text-end tabular-nums">{f.money(costs.data?.total ?? 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : tab === 'vehicles' ? (
        <DataTable<Vehicle>
          data={vehicles.data ?? []}
          columns={vehicleColumns}
          getRowId={vehicleId}
          isLoading={vehicles.isLoading}
          isError={vehicles.isError}
          onRetry={() => void vehicles.refetch()}
          onRowClick={open}
          importEntity="vehicles"
          emptyState={<EmptyState icon={CarIcon} title={t('hrFleet.noVehicles')} />}
        />
      ) : (
        <DataTable<VehicleViolation>
          data={violations.data ?? []}
          columns={caseColumns}
          getRowId={(r) => r.id}
          isLoading={violations.isLoading}
          isError={violations.isError}
          onRetry={() => void violations.refetch()}
          emptyState={<EmptyState icon={CarIcon} title={t('hrFleet.noCases')} />}
        />
      )}

      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${viewing.code} · ${viewing.name}` : ''}
        subtitle={viewing && <StatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                { label: t('hrFleet.plate'), value: viewing.plate },
                { label: t('hrFleet.driver'), value: nameOf(viewing.employeeId) },
                { label: t('hrFleet.mileage'), value: f.number(viewing.mileage) },
                {
                  label: t('hrFleet.serviceKm'),
                  value: viewing.serviceKm ? f.number(viewing.serviceKm) : undefined
                }
              ]
            : []
        }
      >
        <section>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('hrFleet.history')}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {viewing?.handovers.map((h) => (
              <li key={h.id} className="px-3 py-2">
                <p className="font-medium">{nameOf(h.employeeId)}</p>
                <p className="text-xs text-fg-subtle">
                  {f.date(h.outAt)} · {t('hrFleet.km', { n: f.number(h.outKm) })} · {h.outCondition}
                </p>
                {h.inAt && (
                  <p className="text-xs text-fg-subtle">
                    {t('hrFleet.returned')}: {f.date(h.inAt)} · {t('hrFleet.km', { n: f.number(h.inKm ?? 0) })} ·{' '}
                    {h.inCondition}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      </RecordDetails>

      <FormDialog
        key={form?.kind === 'edit' ? `edit-${editing?.id}` : 'edit-closed'}
        open={form?.kind === 'edit'}
        onClose={closeForm}
        title={editing?.name ?? ''}
        submitLabel={t('common.save')}
        busy={save.isPending}
        serverError={save.error}
        schema={vehicleSchema}
        initial={{
          plate: editing?.plate ?? '',
          mileage: String(editing?.mileage ?? 0),
          licenceExpiry: editing?.licenceExpiry ?? '',
          insuranceExpiry: editing?.insuranceExpiry ?? '',
          serviceDate: editing?.serviceDate ?? '',
          serviceKm: editing?.serviceKm ? String(editing.serviceKm) : ''
        }}
        fields={[
          { name: 'plate', label: t('hrFleet.plate') },
          { name: 'mileage', label: t('hrFleet.mileage'), type: 'quantity', required: true },
          { name: 'licenceExpiry', label: t('hrFleet.licence'), type: 'date' },
          { name: 'insuranceExpiry', label: t('hrFleet.insurance'), type: 'date' },
          { name: 'serviceDate', label: t('hrFleet.service'), type: 'date' },
          { name: 'serviceKm', label: t('hrFleet.serviceKm'), type: 'quantity' }
        ]}
        onSubmit={(v) =>
          editing &&
          save.mutate(
            {
              id: editing.id,
              mileage: v.mileage,
              plate: v.plate || undefined,
              licenceExpiry: v.licenceExpiry || undefined,
              insuranceExpiry: v.insuranceExpiry || undefined,
              serviceDate: v.serviceDate || undefined,
              serviceKm: v.serviceKm ?? undefined
            },
            said(closeForm)
          )
        }
      />
      <FormDialog
        key={form?.kind === 'out' ? `out-${editing?.id}` : 'out-closed'}
        open={form?.kind === 'out'}
        onClose={closeForm}
        title={`${t('hrFleet.handOver')} · ${editing?.name ?? ''}`}
        submitLabel={t('hrFleet.handOver')}
        busy={out.isPending}
        serverError={out.error}
        schema={handoverSchema}
        initial={{ mileage: String(editing?.mileage ?? 0) }}
        fields={[
          { name: 'employeeId', label: t('hrFleet.driver'), type: 'select', required: true, options: staff },
          {
            name: 'projectId',
            label: t('hrFleet.project'),
            type: 'select',
            hint: t('hrFleet.projectHint'),
            options: [
              { value: '', label: '—' },
              ...projects.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }))
            ]
          },
          ...handFields
        ]}
        onSubmit={(v) =>
          editing && out.mutate({ id: editing.id, ...v, projectId: v.projectId || undefined }, said(closeForm))
        }
      />
      <FormDialog
        key={form?.kind === 'in' ? `in-${editing?.id}` : 'in-closed'}
        open={form?.kind === 'in'}
        onClose={closeForm}
        title={`${t('hrFleet.takeBack')} · ${editing?.name ?? ''}`}
        submitLabel={t('hrFleet.takeBack')}
        busy={back.isPending}
        serverError={back.error}
        schema={takeBackSchema}
        initial={{ mileage: String(editing?.mileage ?? 0) }}
        fields={handFields}
        onSubmit={(v) => editing && back.mutate({ id: editing.id, ...v }, said(closeForm))}
      />
      <FormDialog
        key={adding ? 'case-open' : 'case-closed'}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hrFleet.addCase')}
        description={t('hrFleet.caseHint')}
        submitLabel={t('common.save')}
        busy={add.isPending}
        serverError={add.error}
        schema={violationSchema}
        initial={{ date: today }}
        fields={[
          {
            name: 'assetId',
            label: t('hrFleet.vehicle'),
            type: 'select',
            required: true,
            options: (vehicles.data ?? [])
              .filter((v) => v.status !== 'retired')
              .map((v) => ({ value: v.id, label: `${v.name} · ${v.plate ?? v.code}` }))
          },
          {
            name: 'kind',
            label: t('hrTime.kind'),
            type: 'select',
            required: true,
            options: violationKinds.map((v) => ({ value: v, label: t(`hrFleet.kinds.${v}`) }))
          },
          { name: 'date', label: t('hr.att.day'), type: 'date', required: true },
          { name: 'time', label: t('hrFleet.time'), required: true, placeholder: t('hr.att.correct.timeHint') },
          { name: 'amount', label: t('hrFleet.total'), type: 'amount', required: true },
          { name: 'reference', label: t('hrFleet.reference') },
          { name: 'description', label: t('hrFleet.description'), type: 'textarea', required: true, full: true },
          {
            name: 'evidence',
            label: t('hrFleet.evidence'),
            type: 'file',
            accept: PROOF_ACCEPT,
            required: true,
            full: true
          }
        ]}
        onSubmit={({ date, time, ...v }) =>
          add.mutate(
            { ...v, reference: v.reference || undefined, at: new Date(`${date}T${time}:00`).toISOString() },
            said(() => setAdding(false))
          )
        }
      />
      <FormDialog
        key={caseForm?.kind === 'decide' ? `decide-${row?.id}` : 'decide-closed'}
        open={caseForm?.kind === 'decide'}
        onClose={closeCase}
        title={t('hrFleet.decide')}
        description={row ? `${t(`hrFleet.kinds.${row.kind}`)} · ${f.money(row.amount)} · ${row.description}` : ''}
        submitLabel={t('common.save')}
        busy={decide.isPending}
        serverError={decide.error}
        schema={partySchema}
        initial={{ driverId: row?.suggestedDriverId ?? '' }}
        fields={[
          {
            name: 'party',
            label: t('hrFleet.party'),
            type: 'select',
            required: true,
            options: (['company', 'employee', 'shared', 'dropped'] as const).map((v) => ({
              value: v,
              label: t(`hrFleet.states.${v}`)
            }))
          },
          {
            name: 'driverId',
            label: t('hrFleet.driver'),
            type: 'select',
            hint: t('hrFleet.driverHint'),
            options: [{ value: '', label: '—' }, ...staff.filter((s) => s.value !== user.id)]
          },
          {
            name: 'employeeAmount',
            label: t('hrFleet.employeePart'),
            type: 'amount',
            showWhen: partyIs('shared')
          },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          row &&
          decide.mutate(
            {
              id: row.id,
              party: v.party,
              driverId: v.driverId || undefined,
              employeeAmount: v.party === 'shared' ? Number(v.employeeAmount) : undefined,
              reason: v.reason
            },
            said(closeCase)
          )
        }
      />
      <FormDialog
        key={caseForm?.kind === 'recover' ? `recover-${row?.id}` : 'recover-closed'}
        open={caseForm?.kind === 'recover'}
        onClose={closeCase}
        title={t('hrFleet.recover')}
        description={t('hrFleet.recoverHint', {
          amount: f.money(row?.employeeAmount ?? 0),
          name: nameOf(row?.driverId)
        })}
        submitLabel={t('hrFleet.recover')}
        busy={recover.isPending}
        serverError={recover.error}
        schema={recoverSchema}
        initial={{ installments: '1' }}
        fields={[
          {
            name: 'type',
            label: t('hrTime.kind'),
            type: 'select',
            required: true,
            options: (payPolicy.data?.deductionTypes ?? []).map((x) => ({ value: x.id, label: f.l(x.name) }))
          },
          {
            name: 'month',
            label: t('hrTime.payMonth'),
            type: 'select',
            required: true,
            options: monthOptions(runs.data)
          },
          { name: 'installments', label: t('hrFleet.installments'), type: 'quantity', required: true }
        ]}
        onSubmit={(v) => row && recover.mutate({ id: row.id, ...v }, said(closeCase))}
      />
      <FormDialog
        key={caseForm?.kind === 'paid' ? `paid-${row?.id}` : 'paid-closed'}
        open={caseForm?.kind === 'paid'}
        onClose={closeCase}
        title={t('hrFleet.paid')}
        description={t('hrFleet.paidHint')}
        submitLabel={t('common.save')}
        busy={pay.isPending}
        serverError={pay.error}
        schema={paidSchema}
        initial={{ date: today }}
        fields={[
          { name: 'date', label: t('hr.att.day'), type: 'date', required: true },
          { name: 'reference', label: t('hrFleet.reference'), required: true }
        ]}
        onSubmit={(v) => row && pay.mutate({ id: row.id, ...v }, said(closeCase))}
      />
    </div>
  );
}
