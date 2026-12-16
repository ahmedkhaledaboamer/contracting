import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BanknoteIcon, PlusIcon } from 'lucide-react';
import type {
  EmployeeLoan,
  EmployeeProfile,
  PayrollDeduction,
  PayrollRun,
  SalaryChange
} from '../../../types/backoffice';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog, type FormField } from '../../../components/ui/FormDialog';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ColumnDef } from '../../../lib/table';
import { errorText } from '../../../lib/api/errorText';
import { useBankAccountField } from '../../accounting/components/useBankAccountField';
import { useEmployees, usePayrollRuns, useProfiles } from '../../backoffice/api';
import { PROOF_ACCEPT } from '../../finance/schemas';
import { hrRepository } from '../repository';
import {
  deductionSchema,
  disburseSchema,
  leavingSchema,
  loanSchema,
  monthOptions,
  repaySchema,
  scheduleSchema,
  todayDay,
  useDeductions,
  useLoans,
  usePayPolicy,
  useSalaryChanges
} from '../payUi';
import { DecideDialog, type DecideTarget } from './DecideDialog';
import { OtherRunDialog } from './OtherRunDialog';

/** Everyone but oneself: nobody acts on their own pay. */
function useOthers() {
  const f = useFormat();
  const { user } = usePermission();
  const { data } = useEmployees();
  return (data ?? []).filter((e) => e.id !== user.id).map((e) => ({ value: e.id, label: f.l(e.name) }));
}

/** Approve and reject, refused on one's own pay and on what one entered. */
function DecideButtons({
  own,
  onDecide
}: {
  /** Whether the record is about the signed-in person, or theirs. */
  own: boolean;
  onDecide: (approve: boolean) => void;
}) {
  const { t } = useTranslation();
  const reason = own ? t('hr.pay.err.own') : undefined;
  return (
    <>
      <Button size="xs" disabledReason={reason} onClick={() => onDecide(true)}>
        {t('hr.pay.approve')}
      </Button>
      <Button size="xs" variant="ghost" disabledReason={reason} onClick={() => onDecide(false)}>
        {t('hr.pay.reject')}
      </Button>
    </>
  );
}

/** HR-01: proposed salary changes and their history. */
export function SalaryChangesTab() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const nameOf = useEmployeeById();
  const k = useColumnKit<SalaryChange>();
  const { data, isLoading, isError, refetch } = useSalaryChanges();
  const [deciding, setDeciding] = useState<DecideTarget | null>(null);
  const decides = mayCall(role, 'hr', 'decideSalaryChange', false);
  const columns = useMemo<ColumnDef<SalaryChange>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.text('from', t('hr.pay.from'), (r) => r.effective),
      k.money('before', t('hr.pay.before'), (r) => r.previous.basic + r.previous.allowances),
      k.money('after', t('hr.pay.after'), (r) => r.terms.basic + r.terms.allowances),
      k.text('components', t('hr.pay.components'), (r) =>
        r.terms.components
          .map((c) => `${f.l(c.name)} ${c.type === 'deduction' ? '−' : ''}${f.money(c.amount)}`)
          .join(' · ')
      ),
      k.text('split', t('hr.pay.payment'), (r) =>
        r.terms.split
          ? [...r.terms.split.parts.map((p) => p.method), r.terms.split.main]
              .map((m) => t(`hr.pay.method.${m}`))
              .join(' + ')
          : t('hr.pay.usual')
      ),
      k.text('reason', t('hr.pay.reason'), (r) => [r.reason, r.note].filter(Boolean).join(' · ')),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions((r) =>
        r.status === 'pending' && decides ? (
          <DecideButtons
            own={r.by === user.id || r.employeeId === user.id}
            onDecide={(approve) =>
              setDeciding({ id: r.id, title: f.l(nameOf(r.employeeId)?.name) || r.employeeId, approve })
            }
          />
        ) : null
      )
    ],
    [k, t, f, decides, user.id, nameOf]
  );
  return (
    <>
      <DataTable<SalaryChange>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder={t('hr.emp.search')}
        emptyState={<EmptyState icon={BanknoteIcon} title={t('hr.pay.empty')} />}
      />
      <DecideDialog target={deciding} onClose={() => setDeciding(null)} command={hrRepository.decideSalaryChange} />
    </>
  );
}

/** HR-03 / HR-05: deductions with their evidence, decision, dispute and what payroll took of them. */
export function DeductionsTab() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const nameOf = useEmployeeById();
  const others = useOthers();
  const k = useColumnKit<PayrollDeduction>();
  const { data, isLoading, isError, refetch } = useDeductions();
  const policy = usePayPolicy();
  const runs = usePayrollRuns();
  const add = useCommand(hrRepository.addDeduction);
  const reverse = useCommand(hrRepository.reverseDeduction);
  const [adding, setAdding] = useState(false);
  const [deciding, setDeciding] = useState<DecideTarget | null>(null);
  const [reversing, setReversing] = useState<PayrollDeduction | null>(null);
  const records = mayCall(role, 'hr', 'addDeduction', false);
  const decides = mayCall(role, 'hr', 'decideDeduction', false);
  const types = useMemo(
    () => (policy.data?.deductionTypes ?? []).map((x) => ({ value: x.id, label: f.l(x.name) })),
    [policy.data, f]
  );
  const months = monthOptions(runs.data);
  const columns = useMemo<ColumnDef<PayrollDeduction>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.text('type', t('hr.pay.type'), (r) => types.find((x) => x.value === r.type)?.label ?? r.type),
      k.money('amount', t('hr.pay.amount'), (r) => r.amount),
      k.number('installments', t('hr.pay.installments'), (r) => r.installments),
      k.text('month', t('hr.pay.from'), (r) => r.month),
      k.money('taken', t('hr.pay.taken'), (r) => r.taken ?? 0),
      k.text('reason', t('hr.pay.reason'), (r) =>
        [
          r.reason,
          r.dispute && `${t('hr.pay.disputed')}: ${r.dispute.reason}`,
          r.note,
          r.acknowledgedAt && t('hr.pay.seen')
        ]
          .filter(Boolean)
          .join(' · ')
      ),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions((r) => {
        const own = r.by === user.id || r.employeeId === user.id;
        const title = `${f.l(nameOf(r.employeeId)?.name)} · ${f.money(r.amount)}`;
        return (
          <>
            <a
              href={r.evidence.dataUrl}
              download={r.evidence.name}
              className="text-xs font-medium text-accent hover:underline"
            >
              {t('hr.pay.evidence')}
            </a>
            {decides && (r.status === 'pending' || r.status === 'disputed') && (
              <DecideButtons
                own={own}
                onDecide={(approve) => setDeciding({ id: r.id, title, approve, needsReason: r.status === 'disputed' })}
              />
            )}
            {decides && r.status === 'approved' && (
              <Button
                size="xs"
                variant="ghost"
                disabledReason={own ? t('hr.pay.err.own') : undefined}
                onClick={() => setReversing(r)}
              >
                {t('hr.pay.reverse')}
              </Button>
            )}
          </>
        );
      })
    ],
    [k, t, f, types, decides, user.id, nameOf]
  );
  const fields: FormField[] = [
    { name: 'employeeId', label: t('hr.col.employee'), type: 'select', required: true, options: others },
    { name: 'type', label: t('hr.pay.type'), type: 'select', required: true, options: types },
    { name: 'amount', label: t('hr.pay.amount'), type: 'amount', required: true },
    { name: 'installments', label: t('hr.pay.installments'), type: 'quantity', required: true },
    { name: 'month', label: t('hr.pay.from'), type: 'select', required: true, options: months },
    { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true },
    {
      name: 'evidence',
      label: t('hr.pay.evidence'),
      type: 'file',
      accept: PROOF_ACCEPT,
      required: true,
      full: true
    }
  ];
  return (
    <>
      {records && (
        <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setAdding(true)}>
          {t('hr.pay.addDeduction')}
        </Button>
      )}
      <DataTable<PayrollDeduction>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder={t('hr.emp.search')}
        emptyState={<EmptyState icon={BanknoteIcon} title={t('hr.pay.empty')} />}
      />
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hr.pay.addDeduction')}
        description={t('hr.pay.deductionHint')}
        submitLabel={t('hr.pay.sendForApproval')}
        busy={add.isPending}
        schema={deductionSchema}
        serverError={add.error}
        initial={{ installments: '1', month: months[0]?.value ?? '' }}
        fields={fields}
        onSubmit={(v) =>
          add.mutate(v, {
            onSuccess: () => {
              toast.success(t('hr.pay.sentForApproval'));
              setAdding(false);
            },
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      />
      <DecideDialog target={deciding} onClose={() => setDeciding(null)} command={hrRepository.decideDeduction} />
      <FormDialog
        key={reversing?.id ?? 'none'}
        open={reversing !== null}
        onClose={() => setReversing(null)}
        size="sm"
        title={t('hr.pay.reverse')}
        description={t('hr.pay.reverseHint')}
        submitLabel={t('hr.pay.reverse')}
        submitTone="danger"
        busy={reverse.isPending}
        schema={scheduleSchema.pick({ reason: true })}
        serverError={reverse.error}
        fields={[{ name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true }]}
        onSubmit={({ reason }) =>
          reversing &&
          reverse.mutate(
            { id: reversing.id, reason },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setReversing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </>
  );
}

/** Accounts pays a loan out, or records money paid back outside payroll. */
function LoanMoneyDialog({ loan, repaying, onClose }: { loan: EmployeeLoan; repaying: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const bank = useBankAccountField();
  const disburse = useCommand(hrRepository.disburseLoan);
  const repay = useCommand(hrRepository.repayLoan);
  const after = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      onClose();
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  const moneyFields: FormField[] = [
    { name: 'date', label: t('finance.pay.executeDate'), type: 'date', required: true },
    {
      name: 'method',
      label: t('finance.payroll.methodLabel'),
      type: 'select',
      required: true,
      options: (['bank', 'cash'] as const).map((m) => ({ value: m, label: t(`hr.pay.method.${m}`) }))
    },
    ...bank.fields.map((fd) => ({ ...fd, showWhen: (v: Record<string, string | string[]>) => v.method === 'bank' })),
    { name: 'reference', label: t('finance.pay.reference'), required: true }
  ];
  const moneyInitial = { date: todayDay(), method: 'bank', bankAccountId: bank.mainId };
  return (
    <>
      <FormDialog
        open={!repaying}
        onClose={onClose}
        title={t('hr.pay.payOut')}
        description={f.money(loan.amount)}
        submitLabel={t('hr.pay.payOut')}
        busy={disburse.isPending}
        schema={disburseSchema}
        serverError={disburse.error}
        initial={moneyInitial}
        fields={moneyFields}
        onSubmit={(v) => disburse.mutate({ id: loan.id, ...v }, after)}
      />
      <FormDialog
        open={repaying}
        onClose={onClose}
        title={t('hr.pay.repay')}
        submitLabel={t('hr.pay.repay')}
        busy={repay.isPending}
        schema={repaySchema}
        serverError={repay.error}
        initial={{ ...moneyInitial, amount: String(loan.balance ?? '') }}
        fields={[{ name: 'amount', label: t('hr.pay.amount'), type: 'amount', required: true }, ...moneyFields]}
        onSubmit={(v) => repay.mutate({ id: loan.id, ...v }, after)}
      />
    </>
  );
}

/** HR-08: loans and advances, from the request to the last installment. */
export function LoansTab() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const nameOf = useEmployeeById();
  const others = useOthers();
  const k = useColumnKit<EmployeeLoan>();
  const { data, isLoading, isError, refetch } = useLoans();
  const policy = usePayPolicy();
  const runs = usePayrollRuns();
  const add = useCommand(hrRepository.addLoan);
  const reschedule = useCommand(hrRepository.rescheduleLoan);
  const [adding, setAdding] = useState(false);
  const [deciding, setDeciding] = useState<DecideTarget | null>(null);
  const [acting, setActing] = useState<{ loan: EmployeeLoan; on: 'pay' | 'repay' | 'schedule' } | null>(null);
  const requests = mayCall(role, 'hr', 'addLoan', false);
  const decides = mayCall(role, 'hr', 'decideLoan', false);
  const pays = mayCall(role, 'hr', 'disburseLoan', false);
  const months = monthOptions(runs.data);
  const close = () => setActing(null);
  const after = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      close();
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  const columns = useMemo<ColumnDef<EmployeeLoan>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.money('amount', t('hr.pay.amount'), (r) => r.amount),
      k.money('monthly', t('hr.pay.monthly'), (r) => r.monthly),
      k.text('month', t('hr.pay.from'), (r) => r.month),
      k.money('balance', t('hr.pay.balance'), (r) => r.balance ?? 0),
      k.text('reason', t('hr.pay.reason'), (r) =>
        [
          r.reason,
          r.reschedule && `${t('hr.pay.newSchedule')}: ${f.money(r.reschedule.monthly)} · ${r.reschedule.reason}`,
          r.note
        ]
          .filter(Boolean)
          .join(' · ')
      ),
      k.status('status', t('finance.inv.status'), (r) =>
        r.status === 'active' && !r.balance ? 'completed' : r.status
      ),
      k.actions((r) => {
        const own = r.employeeId === user.id || (r.reschedule?.by ?? r.by) === user.id;
        const mine = r.employeeId === user.id ? t('hr.pay.err.own') : undefined;
        const open = r.status === 'active' && (r.balance ?? 0) > 0;
        return (
          <>
            {decides && (r.status === 'pending' || r.reschedule) && (
              <DecideButtons
                own={own}
                onDecide={(approve) =>
                  setDeciding({
                    id: r.id,
                    title: `${f.l(nameOf(r.employeeId)?.name)} · ${f.money(r.amount)}`,
                    approve
                  })
                }
              />
            )}
            {pays && r.status === 'approved' && (
              <Button size="xs" disabledReason={mine} onClick={() => setActing({ loan: r, on: 'pay' })}>
                {t('hr.pay.payOut')}
              </Button>
            )}
            {pays && open && (
              <Button
                size="xs"
                variant="ghost"
                disabledReason={mine}
                onClick={() => setActing({ loan: r, on: 'repay' })}
              >
                {t('hr.pay.repay')}
              </Button>
            )}
            {requests && open && !r.reschedule && (
              <Button
                size="xs"
                variant="ghost"
                disabledReason={mine}
                onClick={() => setActing({ loan: r, on: 'schedule' })}
              >
                {t('hr.pay.reschedule')}
              </Button>
            )}
          </>
        );
      })
    ],
    [k, t, f, decides, pays, requests, user.id, nameOf]
  );
  const off = policy.data && !policy.data.loansEnabled;
  return (
    <>
      {requests && (
        <Button
          variant="primary"
          size="sm"
          icon={<PlusIcon />}
          disabledReason={off ? t('hr.loan.err.off') : undefined}
          onClick={() => setAdding(true)}
        >
          {t('hr.pay.addLoan')}
        </Button>
      )}
      <DataTable<EmployeeLoan>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder={t('hr.emp.search')}
        emptyState={<EmptyState icon={BanknoteIcon} title={t(off ? 'hr.loan.err.off' : 'hr.pay.empty')} />}
      />
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hr.pay.addLoan')}
        submitLabel={t('hr.pay.sendForApproval')}
        busy={add.isPending}
        schema={loanSchema}
        serverError={add.error}
        initial={{ month: months[0]?.value ?? '' }}
        fields={[
          { name: 'employeeId', label: t('hr.col.employee'), type: 'select', required: true, options: others },
          { name: 'amount', label: t('hr.pay.amount'), type: 'amount', required: true },
          { name: 'monthly', label: t('hr.pay.monthly'), type: 'amount', required: true },
          { name: 'month', label: t('hr.pay.from'), type: 'select', required: true, options: months },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) =>
          add.mutate(v, {
            onSuccess: () => {
              toast.success(t('hr.pay.sentForApproval'));
              setAdding(false);
            },
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      />
      <DecideDialog target={deciding} onClose={() => setDeciding(null)} command={hrRepository.decideLoan} />
      {pays && acting && acting.on !== 'schedule' && (
        <LoanMoneyDialog
          key={`${acting.loan.id}-${acting.on}`}
          loan={acting.loan}
          repaying={acting.on === 'repay'}
          onClose={close}
        />
      )}
      <FormDialog
        key={`schedule-${acting?.loan.id}`}
        open={acting?.on === 'schedule'}
        onClose={close}
        title={t('hr.pay.reschedule')}
        description={acting ? `${t('hr.pay.balance')}: ${f.money(acting.loan.balance ?? 0)}` : undefined}
        submitLabel={t('hr.pay.sendForApproval')}
        busy={reschedule.isPending}
        schema={scheduleSchema}
        serverError={reschedule.error}
        initial={{ monthly: String(acting?.loan.monthly ?? ''), month: months[0]?.value ?? '' }}
        fields={[
          { name: 'monthly', label: t('hr.pay.monthly'), type: 'amount', required: true },
          { name: 'month', label: t('hr.pay.from'), type: 'select', required: true, options: months },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) => acting && reschedule.mutate({ id: acting.loan.id, ...v }, after)}
      />
    </>
  );
}

/** HR-12: the runs besides the monthly one. */
export function OtherRunsTab() {
  const { t } = useTranslation();
  const k = useColumnKit<PayrollRun>();
  const { data, isLoading, isError, refetch } = usePayrollRuns();
  const cancel = useCommand(hrRepository.cancelPayrollRun);
  const [editing, setEditing] = useState<PayrollRun | 'new' | null>(null);
  const [cancelling, setCancelling] = useState<PayrollRun | null>(null);
  const rows = useMemo(() => (data ?? []).filter((r) => r.kind && r.kind !== 'monthly'), [data]);
  const columns = useMemo<ColumnDef<PayrollRun>[]>(
    () => [
      k.text('month', t('finance.payroll.month'), (r) => r.month),
      k.text('kind', t('hr.pay.type'), (r) => t(`hr.pay.kind.${r.kind ?? 'monthly'}`)),
      k.text('title', t('hr.pay.runTitle'), (r) => r.title ?? ''),
      k.number('staff', t('finance.payroll.staff'), (r) => r.totals?.staff ?? 0),
      k.money('net', t('finance.payroll.net'), (r) => r.totals?.net ?? 0),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions((r) => (
        <>
          <Link
            to="/finance/payroll"
            search={{ run: r.id } as never}
            className="text-xs font-medium text-accent hover:underline"
          >
            {t('hr.pay.openRun')}
          </Link>
          {r.status === 'draft' && (
            <>
              <Button size="xs" variant="ghost" onClick={() => setEditing(r)}>
                {t('common.edit')}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setCancelling(r)}>
                {t('hr.pay.cancelRun')}
              </Button>
            </>
          )}
        </>
      ))
    ],
    [k, t]
  );
  return (
    <>
      <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setEditing('new')}>
        {t('hr.pay.newRun')}
      </Button>
      <DataTable<PayrollRun>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        emptyState={<EmptyState icon={BanknoteIcon} title={t('hr.pay.empty')} />}
      />
      {editing && <OtherRunDialog run={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('hr.pay.cancelRun')}
        description={cancelling?.title ?? ''}
        confirmLabel={t('hr.pay.cancelRun')}
        onConfirm={() => {
          if (!cancelling) return;
          cancel.mutate(
            { id: cancelling.id },
            {
              onSuccess: () => toast.success(t('common.updated')),
              onError: (error) => toast.error(errorText(t, error))
            }
          );
          setCancelling(null);
        }}
      />
    </>
  );
}

/** HR-10: who is leaving, what they still hold, and their final settlement. */
export function LeaversTab() {
  const { t } = useTranslation();
  const f = useFormat();
  const others = useOthers();
  const nameOf = useEmployeeById();
  const k = useColumnKit<EmployeeProfile>();
  const { data, isLoading, isError, refetch } = useProfiles();
  const runs = usePayrollRuns();
  const setLeaving = useCommand(hrRepository.setLeaving);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Pick<PayrollRun, 'kind' | 'month' | 'title' | 'entries'> | null>(null);
  const rows = useMemo(() => (data ?? []).filter((p) => p.leaveDate), [data]);
  const after = useMemo(
    () => ({
      onSuccess: () => {
        toast.success(t('common.updated'));
        setAdding(false);
      },
      onError: (error: unknown) => toast.error(errorText(t, error))
    }),
    [t]
  );
  const { mutate } = setLeaving;
  const columns = useMemo<ColumnDef<EmployeeProfile>[]>(() => {
    const settle = async (p: EmployeeProfile) => {
      try {
        const s = await hrRepository.settlement({ id: p.employeeId });
        if (s.assets.length)
          toast.warning(
            t('hr.pay.stillHolds', { items: s.assets.map((a) => `${a.code} ${a.name}`).join(f.isRtl ? '، ' : ', ') })
          );
        setDraft({
          kind: 'final',
          month: s.leaveDate.slice(0, 7),
          title: `${t('hr.pay.kind.final')} – ${f.l(nameOf(p.employeeId)?.name)}`,
          entries: [{ employeeId: p.employeeId, items: s.items }]
        });
      } catch (error) {
        toast.error(errorText(t, error));
      }
    };
    return [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.date('date', t('hr.pay.lastDay'), (r) => r.leaveDate),
      k.text('reason', t('hr.pay.reason'), (r) => r.leaveReason ?? ''),
      k.actions((r) => {
        const run = runs.data?.find((x) => x.kind === 'final' && x.entries?.[0]?.employeeId === r.employeeId);
        return run ? (
          <Link
            to="/finance/payroll"
            search={{ run: run.id } as never}
            className="text-xs font-medium text-accent hover:underline"
          >
            {t('hr.pay.openRun')}
          </Link>
        ) : (
          <>
            <Button size="xs" onClick={() => void settle(r)}>
              {t('hr.pay.settle')}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => mutate({ id: r.employeeId, date: null }, after)}>
              {t('hr.pay.clearLeaving')}
            </Button>
          </>
        );
      })
    ];
  }, [k, t, f, nameOf, runs.data, mutate, after]);
  return (
    <>
      <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setAdding(true)}>
        {t('hr.pay.setLeaving')}
      </Button>
      <DataTable<EmployeeProfile>
        data={rows}
        columns={columns}
        getRowId={(r) => r.employeeId}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        emptyState={<EmptyState icon={BanknoteIcon} title={t('hr.pay.empty')} />}
      />
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hr.pay.setLeaving')}
        description={t('hr.pay.leavingHint')}
        submitLabel={t('common.save')}
        busy={setLeaving.isPending}
        schema={leavingSchema}
        serverError={setLeaving.error}
        fields={[
          { name: 'employeeId', label: t('hr.col.employee'), type: 'select', required: true, options: others },
          { name: 'date', label: t('hr.pay.lastDay'), type: 'date', required: true },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea' }
        ]}
        onSubmit={({ employeeId, ...v }) => mutate({ id: employeeId, ...v }, after)}
      />
      {draft && <OtherRunDialog initial={draft} onClose={() => setDraft(null)} />}
    </>
  );
}
