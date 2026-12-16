import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CarIcon, ClockIcon, PlusIcon } from 'lucide-react';
import type { AttendanceRequest, OvertimeEntry, VehicleViolation } from '../../../types/time';
import { overtimeCompensations, overtimeKinds, workPlaces } from '../../../types/time';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Tabs } from '../../../components/ui/Tabs';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeList, useProjectList } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { canCorrectAttendance } from '../attendanceCorrection';
import { DecideDialog, type DecideTarget } from '../components/DecideDialog';
import { todayDay } from '../payUi';
import { hrRepository } from '../repository';
import { askSchema, overtimeSchema, useAttendanceRequests, useOvertime, useViolations } from '../timeUi';

type Tab = 'requests' | 'overtime' | 'vehicle';

/** HR-04, HR-09: everyone asks to correct their own days and for their overtime; HR and the managers see their people's. */
export function TimePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employees = useEmployeeList();
  const projects = useProjectList();
  const requests = useAttendanceRequests();
  const overtime = useOvertime();
  const violations = useViolations();
  const [tab, setTab] = useState<Tab>('requests');
  const [adding, setAdding] = useState<'requests' | 'overtime' | null>(null);
  const [deciding, setDeciding] = useState<(DecideTarget & { of: Tab }) | null>(null);
  const ask = useCommand(hrRepository.requestAttendance);
  const addOvertime = useCommand(hrRepository.requestOvertime);
  const kr = useColumnKit<AttendanceRequest>();
  const ko = useColumnKit<OvertimeEntry>();
  const kv = useColumnKit<VehicleViolation>();
  const isHr = role === 'hrManager';
  /** What the signed-in person was charged for a vehicle; HR and management use the Vehicles screen. */
  const mine = (violations.data ?? []).filter((v) => v.driverId === user.id);

  const decide = (of: Tab, r: { id: string; employeeId: string; status: string; date: string }) =>
    r.status === 'pending' && canCorrectAttendance({ id: user.id, role }, r.employeeId) ? (
      <>
        <Button size="xs" onClick={() => setDeciding({ of, id: r.id, title: f.date(r.date), approve: true })}>
          {t('hr.pay.approve')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => setDeciding({ of, id: r.id, title: f.date(r.date), approve: false })}
        >
          {t('hr.pay.reject')}
        </Button>
      </>
    ) : null;

  const requestColumns = useMemo<ColumnDef<AttendanceRequest>[]>(
    () => [
      kr.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      kr.date('date', t('hr.att.day'), (r) => r.date),
      kr.text('in', t('hr.att.in'), (r) => r.checkIn ?? '—'),
      kr.text('out', t('hr.att.out'), (r) => r.checkOut ?? '—'),
      kr.text('place', t('hrTime.place'), (r) => (r.place ? t(`hrTime.places.${r.place}`) : '—')),
      kr.text('reason', t('hr.pay.reason'), (r) => r.note ?? r.reason),
      kr.status('status', t('finance.inv.status'), (r) => r.status),
      kr.actions((r) => decide('requests', r))
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kr, t, f, role, user.id]
  );
  const overtimeColumns = useMemo<ColumnDef<OvertimeEntry>[]>(
    () => [
      ko.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      ko.date('date', t('hr.att.day'), (r) => r.date),
      ko.number('hours', t('hrTime.hours'), (r) => r.hours),
      ko.text('kind', t('hrTime.kind'), (r) => t(`hrTime.kinds.${r.kind}`)),
      ko.text('project', t('hrTime.project'), (r) => projects.find((p) => p.id === r.projectId)?.code ?? '—'),
      ko.text('reason', t('hr.pay.reason'), (r) => r.note ?? r.reason),
      ko.text('amount', t('hrTime.pay'), (r) =>
        r.compensation === 'timeOff'
          ? r.status === 'approved' && r.leaveDays !== undefined
            ? t('hrTime.leaveDays', { n: r.leaveDays })
            : t('hrTime.comp.timeOff')
          : r.status === 'approved' && r.amount !== undefined
            ? f.money(r.amount)
            : '—'
      ),
      ko.text('payMonth', t('hrTime.payMonth'), (r) => r.payMonth ?? '—'),
      ko.status('status', t('finance.inv.status'), (r) => r.status),
      ko.actions((r) => decide('overtime', r))
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ko, t, f, role, user.id, projects]
  );
  const caseColumns = useMemo<ColumnDef<VehicleViolation>[]>(
    () => [
      kv.date('at', t('hr.att.day'), (r) => r.at),
      kv.text('kind', t('hrTime.kind'), (r) => t(`hrFleet.kinds.${r.kind}`)),
      kv.text('description', t('hrFleet.description'), (r) => r.description),
      kv.text('amount', t('hrFleet.total'), (r) => f.money(r.amount)),
      kv.text('mine', t('hrFleet.yourPart'), (r) => f.money(r.employeeAmount)),
      kv.text('note', t('hr.pay.reason'), (r) => r.note ?? '—')
    ],
    [kv, t, f]
  );
  const said = (close: () => void) => ({
    onSuccess: () => {
      toast.success(t('hr.leave.sent'));
      close();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });

  return (
    <div className={page}>
      <PageHeader
        title={t('hrTime.title')}
        description={t('hrTime.subtitle')}
        actions={
          <>
            <Button size="sm" icon={<PlusIcon />} onClick={() => setAdding('requests')}>
              {t('hrTime.ask')}
            </Button>
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setAdding('overtime')}>
              {t('hrTime.addOvertime')}
            </Button>
          </>
        }
      />
      <Tabs<Tab>
        tabs={[
          { id: 'requests', label: t('hrTime.tabs.requests') },
          { id: 'overtime', label: t('hrTime.tabs.overtime') },
          ...(mine.length ? [{ id: 'vehicle' as const, label: t('hrTime.tabs.vehicle') }] : [])
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'requests' && (
        <DataTable<AttendanceRequest>
          data={requests.data ?? []}
          columns={requestColumns}
          getRowId={(r) => r.id}
          isLoading={requests.isLoading}
          isError={requests.isError}
          onRetry={() => void requests.refetch()}
          emptyState={<EmptyState icon={ClockIcon} title={t('hrTime.noRequests')} />}
        />
      )}
      {tab === 'overtime' && (
        <DataTable<OvertimeEntry>
          data={overtime.data ?? []}
          columns={overtimeColumns}
          getRowId={(r) => r.id}
          isLoading={overtime.isLoading}
          isError={overtime.isError}
          onRetry={() => void overtime.refetch()}
          emptyState={<EmptyState icon={ClockIcon} title={t('hrTime.noOvertime')} />}
        />
      )}
      {tab === 'vehicle' && (
        <DataTable<VehicleViolation>
          data={mine}
          columns={caseColumns}
          getRowId={(r) => r.id}
          emptyState={<EmptyState icon={CarIcon} title={t('hrFleet.noCases')} />}
        />
      )}
      <FormDialog
        key={adding === 'requests' ? 'ask-open' : 'ask-closed'}
        open={adding === 'requests'}
        onClose={() => setAdding(null)}
        title={t('hrTime.ask')}
        description={t('hrTime.askHint')}
        submitLabel={t('hr.leave.submit')}
        busy={ask.isPending}
        serverError={ask.error}
        schema={askSchema}
        initial={{ date: todayDay() }}
        fields={[
          { name: 'date', label: t('hr.att.day'), type: 'date', required: true },
          {
            name: 'place',
            label: t('hrTime.place'),
            type: 'select',
            options: [
              { value: '', label: '—' },
              ...workPlaces.map((v) => ({ value: v, label: t(`hrTime.places.${v}`) }))
            ]
          },
          { name: 'checkIn', label: t('hr.att.in'), placeholder: t('hr.att.correct.timeHint') },
          { name: 'checkOut', label: t('hr.att.out'), placeholder: t('hr.att.correct.timeHint') },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          ask.mutate(
            { ...v, checkIn: v.checkIn || undefined, checkOut: v.checkOut || undefined },
            said(() => setAdding(null))
          )
        }
      />
      <FormDialog
        key={adding === 'overtime' ? 'ot-open' : 'ot-closed'}
        open={adding === 'overtime'}
        onClose={() => setAdding(null)}
        title={t('hrTime.addOvertime')}
        description={t('hrTime.overtimeHint')}
        submitLabel={t('hr.leave.submit')}
        busy={addOvertime.isPending}
        serverError={addOvertime.error}
        schema={overtimeSchema}
        initial={{ employeeId: isHr ? '' : user.id, date: todayDay(), kind: 'day', compensation: 'pay' }}
        fields={[
          {
            name: 'employeeId',
            label: t('hr.col.employee'),
            type: 'select',
            required: true,
            full: true,
            options: employees.filter((e) => isHr || e.id === user.id).map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          { name: 'date', label: t('hr.att.day'), type: 'date', required: true },
          { name: 'hours', label: t('hrTime.hours'), type: 'quantity', decimals: 2, required: true },
          {
            name: 'kind',
            label: t('hrTime.kind'),
            type: 'select',
            required: true,
            options: overtimeKinds.map((v) => ({ value: v, label: t(`hrTime.kinds.${v}`) }))
          },
          {
            name: 'projectId',
            label: t('hrTime.project'),
            type: 'select',
            hint: t('hrTime.projectHint'),
            options: [
              { value: '', label: '—' },
              ...projects.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }))
            ]
          },
          {
            name: 'compensation',
            label: t('hrTime.compensation'),
            type: 'select',
            required: true,
            hint: t('hrTime.compHint'),
            options: overtimeCompensations.map((v) => ({ value: v, label: t(`hrTime.comp.${v}`) }))
          },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          addOvertime.mutate(
            { ...v, projectId: v.projectId || undefined },
            said(() => setAdding(null))
          )
        }
      />
      <DecideDialog
        target={deciding?.of === 'requests' ? deciding : null}
        onClose={() => setDeciding(null)}
        command={hrRepository.decideAttendanceRequest}
      />
      <DecideDialog
        target={deciding?.of === 'overtime' ? deciding : null}
        onClose={() => setDeciding(null)}
        command={hrRepository.decideOvertime}
      />
    </div>
  );
}
