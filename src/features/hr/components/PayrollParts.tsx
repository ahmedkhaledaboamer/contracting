import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LockIcon, PrinterIcon } from 'lucide-react';
import { payMethods, type PayMethod, type PayrollBatch, type PayrollRun } from '../../../types/backoffice';
import type { PayrollLine } from '../../../utils/finance';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { useBankAccountField } from '../../accounting/components/useBankAccountField';
import { financeRepository } from '../../finance/repository';
import { PROOF_ACCEPT } from '../../finance/schemas';
import { payrollLeft } from '../payrollEngine';
import { batchSchema, clearSchema, todayDay } from '../payUi';
import { usePrintPaySheet } from './usePrintPayslip';

/** HR-02 / HR-12 / HR-13: what an approved run still owes by method, its payments and cheques, and closing it. */
export function PayrollParts({ run, lines }: { run: PayrollRun; lines: PayrollLine[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const printSheet = usePrintPaySheet();
  const close = useCommand(financeRepository.closePayroll);
  const [clearing, setClearing] = useState<{ payment: PayrollBatch; cleared: boolean } | null>(null);
  const clear = useCommand(financeRepository.clearPayrollCheque);
  const pays = mayCall(role, 'finance', 'clearPayrollCheque', false);
  const left = payrollLeft(lines, run.payments);
  const owed = payMethods
    .map((m) => [m, Object.values(left).reduce((s, by) => s + (by[m] ?? 0), 0)] as const)
    .filter(([, v]) => v > 0);
  const payments = run.payments ?? [];
  const closes = run.status === 'paid' && !run.closedAt && mayCall(role, 'finance', 'closePayroll', false);
  if (run.status !== 'approved' && !payments.length && !closes && !run.closedAt) return null;

  return (
    <Card>
      <CardHeader
        title={t('hr.pay.payments')}
        subtitle={
          run.closedAt
            ? t('hr.pay.closedBy', { name: f.l(employeeById(run.closedBy)?.name), date: f.date(run.closedAt) })
            : run.totals && `${f.money(run.totals.paid ?? 0)} / ${f.money(run.totals.net)}`
        }
        action={
          closes && (
            <Button
              size="sm"
              icon={<LockIcon />}
              loading={close.isPending}
              disabledReason={run.postedBy === user.id ? t('finance.blocked.ownRequest') : undefined}
              onClick={() =>
                close.mutate(
                  { id: run.id },
                  {
                    onSuccess: () => toast.success(t('common.updated')),
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            >
              {t('hr.pay.close')}
            </Button>
          )
        }
      />
      <div className="space-y-2 px-5 pb-5 text-[13px]">
        {run.status === 'approved' && owed.length > 0 && (
          <p className="text-warning">
            {t('hr.pay.left')}: {owed.map(([m, v]) => `${t(`hr.pay.method.${m}`)} ${f.money(v)}`).join(' · ')}
          </p>
        )}
        {payments.map((p) => (
          <div
            key={p.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"
          >
            <div className="min-w-0">
              <p className="font-medium">
                {t(`hr.pay.method.${p.method}`)} · {f.money(p.total)}
                {p.method === 'cheque' && p.lines?.[0] && ` · ${f.l(employeeById(p.lines[0].employeeId)?.name)}`}
              </p>
              <p className="text-xs text-fg-subtle">
                {f.date(p.date)} · {p.reference}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={p.status} />
              {p.proof && (
                <a
                  href={p.proof.dataUrl}
                  download={p.proof.name}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  {t('finance.pay.proofView')}
                </a>
              )}
              {p.lines && (p.method === 'cash' || p.method === 'cheque') && (
                <Button size="xs" variant="ghost" icon={<PrinterIcon />} onClick={() => printSheet(run, p)}>
                  {t('hr.pay.print')}
                </Button>
              )}
              {p.status === 'issued' && pays && (
                <>
                  <Button size="xs" onClick={() => setClearing({ payment: p, cleared: true })}>
                    {t('hr.pay.cleared')}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setClearing({ payment: p, cleared: false })}>
                    {t('hr.pay.bounced')}
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <FormDialog
        key={clearing ? `${clearing.payment.id}-${clearing.cleared}` : 'none'}
        open={clearing !== null}
        onClose={() => setClearing(null)}
        size="sm"
        title={t(clearing?.cleared ? 'hr.pay.cleared' : 'hr.pay.bounced')}
        description={clearing?.cleared ? undefined : t('hr.pay.bouncedHint')}
        submitLabel={t('common.save')}
        busy={clear.isPending}
        schema={clearSchema}
        serverError={clear.error}
        initial={{ date: todayDay() }}
        fields={[{ name: 'date', label: t('finance.pay.executeDate'), type: 'date', required: true }]}
        onSubmit={({ date }) =>
          clearing &&
          clear.mutate(
            { id: clearing.payment.id, cleared: clearing.cleared, date },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setClearing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </Card>
  );
}

/** Accounts records one payment of an approved run: every unpaid line of one method, or one cheque. */
export function PayPartDialog({
  open,
  onClose,
  run,
  lines
}: {
  open: boolean;
  onClose: () => void;
  run: PayrollRun;
  lines: PayrollLine[];
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const bank = useBankAccountField();
  const pay = useCommand(financeRepository.addPayrollPayment);
  const left = payrollLeft(lines, run.payments);
  const total = (m: PayMethod) => Object.values(left).reduce((s, by) => s + (by[m] ?? 0), 0);
  const methods = payMethods.filter((m) => total(m) > 0);
  const cheques = Object.entries(left).filter(([, by]) => by.cheque);
  return (
    <FormDialog
      key={`${run.id}-${run.payments?.length ?? 0}`}
      open={open}
      onClose={onClose}
      title={t('finance.payroll.payTitle', { month: run.month })}
      description={t('hr.pay.payHint')}
      submitLabel={t('finance.payroll.pay')}
      busy={pay.isPending}
      schema={batchSchema}
      serverError={pay.error}
      initial={{ method: methods[0] ?? '', date: todayDay(), bankAccountId: bank.mainId }}
      fields={[
        {
          name: 'method',
          label: t('finance.payroll.methodLabel'),
          type: 'select',
          required: true,
          options: methods.map((m) => ({ value: m, label: `${t(`hr.pay.method.${m}`)} · ${f.money(total(m))}` }))
        },
        {
          name: 'employeeId',
          label: t('hr.col.employee'),
          type: 'select',
          required: true,
          options: cheques.map(([id, by]) => ({
            value: id,
            label: `${f.l(employeeById(id)?.name)} · ${f.money(by.cheque ?? 0)}`
          })),
          showWhen: (v) => v.method === 'cheque'
        },
        { name: 'date', label: t('finance.pay.executeDate'), type: 'date', required: true },
        ...bank.fields.map((fd) => ({
          ...fd,
          showWhen: (v: Record<string, string | string[]>) => v.method !== 'cash'
        })),
        { name: 'reference', label: t('hr.pay.reference'), required: true },
        {
          name: 'proof',
          label: t('finance.pay.proof'),
          type: 'file',
          accept: PROOF_ACCEPT,
          required: true,
          full: true,
          hint: t('finance.pay.proofHint')
        }
      ]}
      onSubmit={({ employeeId, ...v }) =>
        pay.mutate(
          { id: run.id, ...v, employeeIds: v.method === 'cheque' && employeeId ? [employeeId] : undefined },
          {
            onSuccess: () => {
              toast.success(t('hr.pay.paymentRecorded'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
