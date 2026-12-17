import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { DownloadIcon, BanknoteIcon } from 'lucide-react';
import { mayCall } from '../../../../lib/accessPolicy';
import { errorText } from '../../../../lib/api/errorText';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import type { PayrollLine } from '../../../../utils/finance';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { Select } from '../../../../components/ui/Input';
import { usePayrollRuns, useProfiles, usePayrollLines } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { financeRepository } from '../../repository';
import { useEmployeeById } from '../../../../hooks/useLookups';
import { returnReasonSchema } from '../../schemas';
import { WpsPreviewDialog } from '../../../hr/components/WpsPreviewDialog';
import { PayrollAdjustmentDialog } from '../../../hr/components/HrForms';
import { PayrollParts, PayPartDialog } from '../../../hr/components/PayrollParts';
import { ImportedPayrollHistory } from '../../../hr/components/ImportedPayrollHistory';
import { usePrintPayslip } from '../../../hr/components/usePrintPayslip';
import { payrollMethodFor, canReturnPayroll, canAdvancePayroll } from '../../../hr/payrollEngine';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parsePayrollSearch } from '../../../../lib/drilldownSearch';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../../components/ui/RecordDetails';

export function PayrollPage() {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { role, can, user } = usePermission();
  const k = useColumnKit<PayrollLine>();
  const { data, isLoading, isError, refetch } = usePayrollRuns();
  const step = useCommand(financeRepository.advancePayroll, (id: string) => ({ id }));
  const sendBack = useCommand(financeRepository.returnPayroll);
  const [returning, setReturning] = useState(false);
  /** The GM / CEO approve on the run's totals: each employee's pay stays with HR and Accounts. */
  const seesLines = mayCall(role, 'finance', 'payrollLines', true);
  const profiles = useProfiles();
  // `?run=` (from the HR payroll cost report) opens that run.
  const { search: drill, update: updateDrill } = useDrilldownSearch(parsePayrollSearch);
  const id = drill.run ?? '';
  const setId = (next: string) => updateDrill({ run: next });
  const [wpsOpen, setWpsOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  /** HR adjusts one employee's line on a draft run (allowances, overtime, deductions). */
  const [adjusting, setAdjusting] = useState<PayrollLine | null>(null);
  const runs = data ?? [];
  const run = runs.find((r) => r.id === id) ?? runs[0];
  const lines = usePayrollLines(seesLines ? run?.id : undefined);
  // `?open=<employee id>` opens that employee's line of the shown run.
  const line = useOpenRecord(run && lines.length > 0 ? lines : undefined, lineId);
  const ibanOf = useMemo(
    () => new Map((profiles.data ?? []).map((p) => [p.employeeId, p.bankIban] as const)),
    [profiles.data]
  );
  /** How a line is paid: in one go (older runs), or by its own methods (HR-02). */
  const methodOf = useCallback(
    (l: PayrollLine): string =>
      run?.payment
        ? t(`finance.payroll.method.${payrollMethodFor(run, l.employeeId)}`)
        : Object.keys(l.split ?? {})
            .map((m) => t(`hr.pay.method.${m}`))
            .join(' + '),
    [run, t]
  );
  const wpsLines = lines.flatMap((l) => (l.split?.wps ? [{ ...l, net: l.split.wps }] : []));
  const total = (fn: (l: PayrollLine) => number, ofRun: 'gross' | 'deductions' | 'net') =>
    f.money(seesLines ? lines.reduce((s, l) => s + fn(l), 0) : (run?.totals?.[ofRun] ?? 0), { compact: true });
  const nameOf = (employeeId: string | undefined) => f.l(employeeById(employeeId)?.name);
  const printSlip = usePrintPayslip();
  const printPayslip = (line: PayrollLine) =>
    run &&
    printSlip({
      month: run.month,
      kind: run.kind,
      title: run.title,
      line,
      paidWith: [methodOf(line), run.status !== 'paid' && t('finance.payroll.notPaidYet')].filter(Boolean).join(' · ')
    });

  /** HR adjusts a draft line and prints payslips (payslips are HR only). */
  const payrollLineActions = (l: PayrollLine) =>
    role === 'hrManager' ? (
      <>
        {run?.status === 'draft' && (run.kind ?? 'monthly') === 'monthly' && (
          <Button size="xs" variant="ghost" onClick={() => setAdjusting(l)}>
            {run.adjustments?.some((a) => a.employeeId === l.employeeId) ? t('hr.adj.adjusted') : t('hr.adj.action')}
          </Button>
        )}
        <Button size="xs" variant="ghost" onClick={() => printPayslip(l)}>
          {t('hr.payslip.print')}
        </Button>
      </>
    ) : null;

  const columns: ColumnDef<PayrollLine>[] = [
    k.employee('employee', t('finance.petty.employee'), (r) => r.employeeId),
    k.money('basic', t('finance.payroll.basic'), (r) => r.basic),
    k.money('allowances', t('finance.payroll.allowances'), (r) => r.allowances),
    k.money('overtime', t('finance.payroll.overtime'), (r) => r.overtime),
    k.number('absent', t('finance.payroll.absent'), (r) => r.absent),
    k.number('late', t('finance.payroll.late'), (r) => r.late),
    k.money('deductions', t('finance.payroll.deductions'), (r) => r.deductions),
    k.money('net', t('finance.payroll.net'), (r) => r.net),
    k.text('method', t('finance.payroll.methodLabel'), methodOf),
    k.actions(payrollLineActions)
  ];

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.payroll.title')}
        description={t('finance.payroll.subtitle')}
        actions={
          run && (
            <>
              <Select
                aria-label={t('finance.payroll.month')}
                value={run.id}
                className="h-8 text-[13px]"
                onChange={(e) => setId(e.target.value)}
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {f.date(`${r.month}-15`, 'month')} {r.month.slice(0, 4)}
                    {r.kind && r.kind !== 'monthly' && ` · ${t(`hr.pay.kind.${r.kind}`)} · ${r.title ?? ''}`}
                  </option>
                ))}
              </Select>
              <StatusBadge status={run.status} />
              {wpsLines.length > 0 && (
                <Button size="sm" icon={<DownloadIcon />} onClick={() => setWpsOpen(true)}>
                  {t('finance.payroll.wpsPreview')}
                </Button>
              )}
              {canReturnPayroll(role, run.status) && (
                <Button size="sm" variant="ghost" onClick={() => setReturning(true)}>
                  {t('finance.payroll.return')}
                </Button>
              )}
              {run.status !== 'paid' && run.status !== 'cancelled' && (
                <Button
                  size="sm"
                  variant="primary"
                  loading={step.isPending}
                  disabledReason={
                    run.approvals?.some((a) => a.by === user.id)
                      ? t('finance.payroll.secondApprover')
                      : canAdvancePayroll(role, run.status)
                        ? undefined
                        : run.status === 'approved'
                          ? t('finance.payroll.accountantPosts')
                          : t(`finance.payroll.turn.${run.status}`)
                  }
                  onClick={() =>
                    run.status === 'approved'
                      ? setPaying(true)
                      : step.mutate(run.id, {
                          onSuccess: () => toast.success(t('common.updated')),
                          onError: (error) => toast.error(errorText(t, error))
                        })
                  }
                >
                  {run.status === 'approved' ? t('finance.payroll.pay') : t(`finance.payroll.step.${run.status}`)}
                </Button>
              )}
            </>
          )
        }
      />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('finance.payroll.gross'), value: total((l) => l.basic + l.allowances + l.overtime, 'gross') },
          { label: t('finance.payroll.deductions'), value: total((l) => l.deductions, 'deductions') },
          { label: t('finance.payroll.net'), value: total((l) => l.net, 'net') },
          {
            label: t('finance.payroll.staff'),
            value: f.number(seesLines ? lines.length : (run?.totals?.staff ?? 0))
          }
        ]}
      />

      {run?.status === 'draft' && run.returned && (
        <p className="text-xs text-warning">
          {t('finance.payroll.returnedBy', { name: nameOf(run.returned.by), reason: run.returned.reason })}
        </p>
      )}
      {run?.status === 'reviewed' && run.approvals && (
        <p className="text-xs text-warning">
          {t('finance.payroll.waitingSecond', { name: run.approvals.map((a) => nameOf(a.by)).join(' · ') })}
        </p>
      )}
      {run && (run.submittedBy || run.approvedBy) && (
        <p className="text-xs text-fg-muted">
          {[
            run.submittedBy && t('finance.payroll.submittedBy', { name: nameOf(run.submittedBy) }),
            run.reviewedBy && t('finance.payroll.reviewedBy', { name: nameOf(run.reviewedBy) }),
            run.approvedBy && t('finance.payroll.approvedBy', { name: nameOf(run.approvedBy) }),
            run.postedBy && t('finance.payroll.postedBy', { name: nameOf(run.postedBy) })
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {run?.payment && (
        <p className="text-xs text-fg-muted">
          {t('finance.payroll.paidWith', {
            method: t(`finance.payroll.method.${run.payment.method}`),
            date: f.date(run.payment.date),
            reference: run.payment.reference
          })}
          {run.payment.manualEmployeeIds?.length
            ? ` · ${t('finance.payroll.manualCount', { count: run.payment.manualEmployeeIds.length })}`
            : ''}
          {' · '}
          <a
            href={run.payment.proof.dataUrl}
            download={run.payment.proof.name}
            className="font-medium text-accent hover:underline"
          >
            {t('finance.pay.proofView')}
          </a>
        </p>
      )}
      {run && <PayrollParts run={run} lines={lines} />}

      {seesLines ? (
        <DataTable<PayrollLine>
          data={lines}
          columns={columns}
          getRowId={(r) => r.employeeId}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          exportName="payroll"
          exportTitle={t('finance.payroll.title')}
          canExport={can('finance', 'export')}
          searchPlaceholder={t('finance.payroll.search')}
          onRowClick={line.open}
          emptyState={<EmptyState icon={BanknoteIcon} title={t('finance.payroll.emptyTitle')} />}
        />
      ) : (
        <p className="text-xs text-fg-muted">{t('finance.payroll.totalsOnly')}</p>
      )}
      <ImportedPayrollHistory />
      <FormDialog
        key={`return-${run?.id ?? 'none'}`}
        open={returning && Boolean(run)}
        onClose={() => setReturning(false)}
        title={t('finance.payroll.returnTitle', { month: run?.month ?? '' })}
        submitLabel={t('finance.payroll.return')}
        submitTone="danger"
        busy={sendBack.isPending}
        schema={returnReasonSchema}
        serverError={sendBack.error}
        fields={[
          {
            name: 'reason',
            label: t('finance.payroll.returnReason'),
            type: 'textarea',
            required: true,
            full: true
          }
        ]}
        onSubmit={({ reason }) =>
          run &&
          sendBack.mutate(
            { id: run.id, reason },
            {
              onSuccess: () => {
                toast.success(t('finance.payroll.returnedToast'));
                setReturning(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      {line.record && run && (
        <RecordDetails
          open
          onClose={line.close}
          title={`${f.l(employeeById(line.record.employeeId)?.name) || line.record.employeeId} · ${run.month}`}
          subtitle={<StatusBadge status={run.status} />}
          fields={[
            { label: t('finance.payroll.basic'), value: f.money(line.record.basic) },
            { label: t('finance.payroll.allowances'), value: f.money(line.record.allowances) },
            { label: t('finance.payroll.overtime'), value: f.money(line.record.overtime) },
            { label: t('finance.payroll.deductions'), value: f.money(line.record.deductions) },
            { label: t('finance.payroll.absent'), value: f.number(line.record.absent) },
            { label: t('finance.payroll.late'), value: f.number(line.record.late) },
            { label: t('finance.payroll.net'), value: f.money(line.record.net) },
            { label: t('finance.payroll.methodLabel'), value: methodOf(line.record) || '—' },
            ...(line.record.items ?? []).map((i) => ({
              label: f.l(i.label) || t('finance.payroll.deductions'),
              value: f.money(i.kind === 'refund' ? i.amount : -i.amount)
            })),
            ...(run.adjustments ?? [])
              .filter((a) => a.employeeId === line.record?.employeeId)
              .map((a) => ({ label: t('hr.adj.adjusted'), value: a.note || '—', full: true }))
          ]}
          links={[
            {
              label: f.l(employeeById(line.record.employeeId)?.name) || line.record.employeeId,
              to: `/hr/employees/${encodeURIComponent(line.record.employeeId)}`
            }
          ]}
          actions={payrollLineActions(line.record)}
        />
      )}
      <PayrollAdjustmentDialog
        run={run}
        line={adjusting}
        employeeName={adjusting ? f.l(employeeById(adjusting.employeeId)?.name) : ''}
        onClose={() => setAdjusting(null)}
      />
      <WpsPreviewDialog
        open={wpsOpen}
        onClose={() => setWpsOpen(false)}
        month={run?.month ?? ''}
        lines={wpsLines}
        accountOf={(employeeId) => ibanOf.get(employeeId) ?? ''}
      />
      {run && canAdvancePayroll(role, 'approved') && (
        <PayPartDialog open={paying} onClose={() => setPaying(false)} run={run} lines={lines} />
      )}
    </div>
  );
}
const lineId = (l: PayrollLine) => l.employeeId;
