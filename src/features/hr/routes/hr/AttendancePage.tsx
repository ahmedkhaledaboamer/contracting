import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { PencilLineIcon, PlusIcon, FileUpIcon, ClockIcon } from 'lucide-react';
import type { AttendanceRecord } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { Select } from '../../../../components/ui/Input';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { SegmentedControl } from '../../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { cn } from '../../../../lib/cn';
import { useAttendance } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { hrRepository } from '../../repository';
import { useEmployeeList } from '../../../../hooks/useLookups';
import { attendanceCorrectionSchema, attendanceManualSchema } from '../../schemas';
import { useStatusFor } from '../../timeUi';
import { AttendanceImportDialog } from '../../components/AttendanceImportDialog';
import { AttendanceHistoryDialog } from '../../components/AttendanceHistoryDialog';
import { errorText } from '../../../../lib/api/errorText';
import { canRecordAttendance, canCorrectAttendance } from '../../attendanceCorrection';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { byId, employeeLink } from './shared';

const dayTone: Record<AttendanceRecord['status'], string> = {
  present: 'bg-success/15 text-success',
  late: 'bg-warning/20 text-warning',
  absent: 'bg-danger/20 text-danger',
  leave: 'bg-info-soft text-info'
};

export function AttendancePage() {
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<AttendanceRecord>();
  const { data, isLoading, isError, refetch } = useAttendance();
  const saveAttendance = useCommand(hrRepository.importAttendance);
  const correct = useCommand(hrRepository.correctAttendance);
  const decideDeductions = useCommand(hrRepository.decideAttendanceDeductions);
  const [importOpen, setImportOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [correcting, setCorrecting] = useState<AttendanceRecord | null>(null);
  const [history, setHistory] = useState<AttendanceRecord | null>(null);
  const { record: viewing, open, close } = useOpenRecord(data, byId);
  // Only HR records, imports or corrects attendance (checked again by the API and the engine).
  const isHr = canRecordAttendance(role);
  /** HR corrects days and decides deductions; the GM / CEO only for the HR Manager's own days. Never one's own. */
  const canCorrect = useCallback(
    (r: AttendanceRecord) => canCorrectAttendance({ id: user.id, role }, r.employeeId),
    [user.id, role]
  );
  const [view, setView] = useState<'daily' | 'monthly'>('daily');
  const statusFor = useStatusFor();
  const statusOfManual = (v: { employeeId: string; date: string; status: string; checkIn?: string }) =>
    v.status === 'auto' ? statusFor(v.employeeId, v.date, v.checkIn) : (v.status as AttendanceRecord['status']);
  const rows = data ?? [];
  const dates = useMemo(
    () =>
      Array.from(new Set((data ?? []).map((a) => a.date.slice(0, 10))))
        .sort()
        .reverse(),
    [data]
  );
  const [day, setDay] = useState('');
  const current = day || dates[0] || '';
  const today = rows.filter((a) => a.date.slice(0, 10) === current);
  const count = (s: string) => f.number(today.filter((a) => a.status === s).length);

  const columns = useMemo<ColumnDef<AttendanceRecord>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.text('in', t('hr.att.in'), (r) => r.checkIn ?? (r.missingPunch ? t('hrTime.missing') : '—')),
      k.text('out', t('hr.att.out'), (r) => r.checkOut ?? (r.missingPunch ? t('hrTime.missing') : '—')),
      k.label(
        'source',
        t('hr.att.source'),
        (r) => r.source ?? 'manual',
        (r) => t(`hr.att.sources.${r.source ?? 'manual'}`)
      ),
      k.status('deduction', t('hr.att.deduction'), (r) => r.deductionStatus ?? 'notApplicable'),
      k.actions((r) => (
        <div className="flex justify-end gap-1">
          {r.corrections?.length ? (
            <Button size="xs" variant="ghost" onClick={() => setHistory(r)}>
              {t('hr.att.correct.historyCount', { count: r.corrections.length })}
            </Button>
          ) : null}
          {canCorrect(r) && (
            <Button size="xs" variant="ghost" icon={<PencilLineIcon />} onClick={() => setCorrecting(r)}>
              {t('hr.att.correct.action')}
            </Button>
          )}
        </div>
      ))
    ],

    [k, t, canCorrect]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.att.title')}
        description={t('hr.att.subtitle')}
        actions={
          <>
            <SegmentedControl<'daily' | 'monthly'>
              ariaLabel={t('content.view')}
              value={view}
              onChange={setView}
              options={[
                { value: 'daily', label: t('hr.att.daily') },
                { value: 'monthly', label: t('hr.att.monthly') }
              ]}
            />
            {view === 'daily' && (
              <Select
                aria-label={t('hr.att.day')}
                value={current}
                className="h-8 text-[13px]"
                onChange={(e) => setDay(e.target.value)}
              >
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {f.date(d)}
                  </option>
                ))}
              </Select>
            )}
            <Button
              size="sm"
              icon={<PlusIcon />}
              disabledReason={isHr ? undefined : t('hr.att.correct.hrOnly')}
              onClick={() => setManualOpen(true)}
            >
              {t('hr.att.manual')}
            </Button>
            <Button
              size="sm"
              icon={<FileUpIcon />}
              disabledReason={isHr ? undefined : t('hr.att.correct.hrOnly')}
              onClick={() => setImportOpen(true)}
            >
              {t('hr.att.import.title')}
            </Button>
          </>
        }
      />

      <StatTiles
        isLoading={isLoading}
        tiles={(['present', 'late', 'absent', 'leave'] as const).map((s) => ({
          label: t(`status.${s}`),
          value: count(s)
        }))}
      />

      {view === 'daily' ? (
        <DataTable<AttendanceRecord>
          data={today}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          pageSize={20}
          importEntity="attendance"
          exportName="attendance"
          exportTitle={t('hr.att.title')}
          canExport={can('hr', 'export')}
          searchPlaceholder={t('hr.emp.search')}
          onRowClick={open}
          filters={[
            {
              columnId: 'status',
              label: t('finance.inv.status'),
              options: ['present', 'late', 'absent', 'leave'].map((v) => ({ value: v, label: t(`status.${v}`) }))
            }
          ]}
          bulkActions={(selected, clear) => {
            const pending = selected.filter((row) => row.deductionStatus === 'pending' && canCorrect(row));
            if (!pending.length) return null;
            return (
              <>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() =>
                    decideDeductions.mutate(
                      { ids: pending.map((row) => row.id), approve: true },
                      { onSuccess: clear, onError: (error) => toast.error(errorText(t, error)) }
                    )
                  }
                >
                  {t('hr.att.approveDeductions')}
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    decideDeductions.mutate(
                      { ids: pending.map((row) => row.id), approve: false },
                      { onSuccess: clear, onError: (error) => toast.error(errorText(t, error)) }
                    )
                  }
                >
                  {t('approvals.reject')}
                </Button>
              </>
            );
          }}
          emptyState={<EmptyState icon={ClockIcon} title={t('hr.att.emptyTitle')} />}
        />
      ) : isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={ClockIcon} title={t('hr.att.emptyTitle')} />
        </Card>
      ) : (
        <Card className="overflow-x-auto p-3">
          <table className="border-separate border-spacing-0.5 text-[11px]">
            <thead>
              <tr>
                <th scope="col" className="min-w-40 text-start font-medium text-fg-subtle">
                  {t('hr.col.employee')}
                </th>
                {[...dates].reverse().map((d) => (
                  <th key={d} scope="col" className="w-6 text-center font-medium text-fg-subtle">
                    {f.number(Number(d.slice(8)))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id}>
                  <th scope="row" className="whitespace-nowrap pe-3 text-start text-xs font-normal">
                    {f.l(e.name)}
                  </th>
                  {[...dates].reverse().map((d) => {
                    const a = rows.find((x) => x.employeeId === e.id && x.date.slice(0, 10) === d);
                    return (
                      <td
                        key={d}
                        title={a ? t(`status.${a.status}`) : ''}
                        className={cn('size-6 rounded text-center font-medium', a ? dayTone[a.status] : 'bg-surface-2')}
                      >
                        {a ? (
                          <button
                            type="button"
                            className="size-full rounded hover:ring-1 hover:ring-current"
                            aria-label={`${f.l(e.name)} · ${f.date(a.date)} · ${t(`status.${a.status}`)}`}
                            onClick={() => open(a)}
                          >
                            {t(`hr.att.letter.${a.status}`)}
                          </button>
                        ) : (
                          ''
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <AttendanceImportDialog open={importOpen} onClose={() => setImportOpen(false)} existing={rows} />
      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={
          viewing
            ? `${f.l(employees.find((e) => e.id === viewing.employeeId)?.name) || viewing.employeeId} · ${f.date(viewing.date)}`
            : ''
        }
        subtitle={viewing && <StatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                { label: t('hr.att.day'), value: f.date(viewing.date) },
                { label: t('finance.inv.status'), value: t(`status.${viewing.status}`) },
                { label: t('hr.att.in'), value: viewing.checkIn },
                { label: t('hr.att.out'), value: viewing.checkOut },
                { label: t('hr.att.source'), value: t(`hr.att.sources.${viewing.source ?? 'manual'}`) },
                {
                  label: t('hr.att.deduction'),
                  value: <StatusBadge status={viewing.deductionStatus ?? 'notApplicable'} />
                },
                ...(viewing.original
                  ? [
                      {
                        label: t('hr.att.correct.original'),
                        value: [
                          t(`status.${viewing.original.status}`),
                          viewing.original.checkIn,
                          viewing.original.checkOut
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        full: true
                      }
                    ]
                  : [])
              ]
            : []
        }
        links={
          viewing
            ? [
                employeeLink(
                  viewing.employeeId,
                  f.l(employees.find((e) => e.id === viewing.employeeId)?.name) || viewing.employeeId
                )
              ]
            : []
        }
        actions={
          viewing && (
            <>
              {viewing.corrections?.length ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setHistory(viewing);
                    close();
                  }}
                >
                  {t('hr.att.correct.historyCount', { count: viewing.corrections.length })}
                </Button>
              ) : null}
              <Button
                size="sm"
                icon={<PencilLineIcon />}
                disabledReason={
                  viewing.employeeId === user.id
                    ? t('hr.att.ownRecord')
                    : canCorrect(viewing)
                      ? undefined
                      : t('hr.att.correct.hrOnly')
                }
                onClick={() => {
                  setCorrecting(viewing);
                  close();
                }}
              >
                {t('hr.att.correct.action')}
              </Button>
            </>
          )
        }
      />
      <AttendanceHistoryDialog record={history} onClose={() => setHistory(null)} />
      <FormDialog
        key={correcting?.id ?? 'correcting-none'}
        open={Boolean(correcting)}
        onClose={() => setCorrecting(null)}
        title={t('hr.att.correct.title')}
        description={
          correcting
            ? `${f.l(employees.find((e) => e.id === correcting.employeeId)?.name)} · ${f.date(correcting.date)} · ${t('hr.att.correct.hint')}`
            : undefined
        }
        submitLabel={t('hr.att.correct.save')}
        schema={attendanceCorrectionSchema}
        busy={correct.isPending}
        serverError={correct.error}
        initial={{
          status: correcting?.status ?? 'present',
          checkIn: correcting?.checkIn ?? '',
          checkOut: correcting?.checkOut ?? '',
          reason: ''
        }}
        fields={[
          {
            name: 'status',
            label: t('finance.inv.status'),
            type: 'select',
            required: true,
            full: true,
            options: ['present', 'late', 'absent', 'leave'].map((value) => ({ value, label: t(`status.${value}`) }))
          },
          { name: 'checkIn', label: t('hr.att.in'), placeholder: t('hr.att.correct.timeHint') },
          { name: 'checkOut', label: t('hr.att.out'), placeholder: t('hr.att.correct.timeHint') },
          { name: 'reason', label: t('hr.att.correct.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(value) =>
          correcting &&
          correct.mutate(
            {
              id: correcting.id,
              status: value.status,
              checkIn: value.checkIn || undefined,
              checkOut: value.checkOut || undefined,
              reason: value.reason
            },
            {
              onSuccess: () => {
                toast.success(t('hr.att.correct.saved'));
                setCorrecting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={manualOpen ? 'manual-open' : 'manual-closed'}
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title={t('hr.att.manual')}
        description={t('hr.att.manualHint')}
        submitLabel={t('common.add')}
        schema={attendanceManualSchema}
        serverError={saveAttendance.error}
        busy={saveAttendance.isPending}
        initial={{ date: new Date().toISOString().slice(0, 10), status: 'present' }}
        fields={[
          {
            name: 'employeeId',
            label: t('hr.col.employee'),
            type: 'select',
            required: true,
            full: true,
            options: employees.map((employee) => ({ value: employee.id, label: f.l(employee.name) }))
          },
          { name: 'date', label: t('hr.att.day'), type: 'date', required: true },
          {
            name: 'status',
            label: t('finance.inv.status'),
            type: 'select',
            required: true,
            options: [
              { value: 'auto', label: t('hrTime.byClock') },
              ...['present', 'late', 'absent', 'leave'].map((value) => ({ value, label: t(`status.${value}`) }))
            ]
          },
          { name: 'checkIn', label: t('hr.att.in'), placeholder: t('hr.att.correct.timeHint') },
          { name: 'checkOut', label: t('hr.att.out'), placeholder: t('hr.att.correct.timeHint') }
        ]}
        onSubmit={(value) =>
          saveAttendance.mutate(
            {
              records: [
                {
                  employeeId: value.employeeId,
                  date: new Date(value.date).toISOString(),
                  status: statusOfManual(value),
                  checkIn: value.checkIn || undefined,
                  checkOut: value.checkOut || undefined,
                  source: 'manual',
                  deductionStatus: ['late', 'absent'].includes(statusOfManual(value)) ? 'pending' : 'notApplicable'
                }
              ]
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setManualOpen(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
