import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BanknoteIcon, CheckIcon, LockIcon, ReceiptIcon, WalletIcon, XIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { AdvanceSettlement, CashAdvance, ExpenseClaim, ExpenseLine } from '../../../types/expenses';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { usePermission } from '../../../hooks/usePermission';
import { useProjectCode } from '../../../hooks/useLookups';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { financeRepository } from '../repository';
import { NoteDialog, PayOutDialog, SettleAdvanceDialog } from './ExpenseForms';

type Rejecting =
  | { kind: 'advance'; id: string; code: string }
  | { kind: 'claim'; id: string; code: string }
  | { kind: 'settlement'; id: string; settlementId: string; code: string };

/** The receipts of a settlement or a claim. */
function LinesList({ lines }: { lines: ExpenseLine[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const projectCode = useProjectCode();
  return (
    <ul className="divide-y divide-line rounded-lg border border-line text-sm">
      {lines.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
          <span>
            <span className="font-medium">{f.l(l.category)}</span> · {l.description} · {f.date(l.date)}
            {l.projectId ? ` · ${projectCode(l.projectId)}` : ''}
          </span>
          <span className="text-fg-muted">
            {l.receipt ? `${l.receipt.no} · ${l.receipt.supplier}` : ''}
            {l.attachment && (
              <a href={l.attachment.url} download={l.attachment.name} className="ms-2 text-accent hover:underline">
                {l.attachment.name}
              </a>
            )}
            {l.noReceiptReason ? `${t('finance.expenses.noReceiptReason')}: ${l.noReceiptReason}` : ''}
          </span>
          <span className="font-medium">
            {f.money(l.amount)}
            {l.vat > 0 ? ` (${t('finance.petty.vat')} ${f.money(l.vat)})` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

const total = (s: AdvanceSettlement) => s.lines.reduce((sum, l) => sum + l.amount, 0) + s.returned;

/** Cash advances with what the reader may do on each: decide, issue, settle, review a settlement, close. */
export function AdvancesTable({ rows, isLoading, isError, onRetry }: TableProps<CashAdvance>) {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<CashAdvance>();
  const { role, user } = usePermission();
  const decide = useCommand(financeRepository.decideAdvances);
  const review = useCommand(financeRepository.reviewSettlement);
  const close = useCommand(financeRepository.closeAdvance);
  const [open, setOpen] = useState<CashAdvance | null>(null);
  const [settling, setSettling] = useState<CashAdvance | null>(null);
  const [paying, setPaying] = useState<CashAdvance | null>(null);
  const [rejecting, setRejecting] = useState<Rejecting | null>(null);
  const may = (op: string) => mayCall(role, 'finance', op, false);
  const done = {
    onSuccess: () => toast.success(t('common.updated')),
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  const own = (a: CashAdvance) =>
    a.employeeId === user.id || a.requestedBy === user.id ? t('finance.blocked.ownRequestHint') : undefined;
  const pendingOf = (a: CashAdvance) => a.settlements.find((s) => s.status === 'pending');

  const actions = (a: CashAdvance) => {
    const pending = pendingOf(a);
    return (
      <>
        {a.status === 'pending' && may('decideAdvances') && (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={own(a)}
              onClick={() => decide.mutate({ ids: [a.id], approve: true }, done)}
            >
              {t('approvals.approve')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={own(a)}
              onClick={() => setRejecting({ kind: 'advance', id: a.id, code: a.code })}
            >
              {t('approvals.reject')}
            </Button>
          </>
        )}
        {a.status === 'approved' && may('issueAdvance') && (
          <Button
            size="xs"
            variant="primary"
            icon={<BanknoteIcon />}
            disabledReason={
              [a.employeeId, a.requestedBy, a.decidedBy].includes(user.id)
                ? t('finance.expense.err.separation')
                : undefined
            }
            onClick={() => setPaying(a)}
          >
            {t('finance.expenses.issue')}
          </Button>
        )}
        {a.status === 'issued' && !pending && (a.employeeId === user.id || role === 'accountant') && (
          <Button size="xs" icon={<ReceiptIcon />} onClick={() => setSettling(a)}>
            {t('finance.expenses.settle')}
          </Button>
        )}
        {pending && may('reviewSettlement') && (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={
                a.employeeId === user.id || pending.by === user.id ? t('finance.blocked.ownRequestHint') : undefined
              }
              onClick={() => review.mutate({ id: a.id, settlementId: pending.id, approve: true }, done)}
            >
              {t('finance.expenses.acceptSettlement')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={
                a.employeeId === user.id || pending.by === user.id ? t('finance.blocked.ownRequestHint') : undefined
              }
              onClick={() => setRejecting({ kind: 'settlement', id: a.id, settlementId: pending.id, code: a.code })}
            >
              {t('approvals.reject')}
            </Button>
          </>
        )}
        {a.status === 'settled' && may('closeAdvance') && (
          <Button size="xs" icon={<LockIcon />} onClick={() => close.mutate({ id: a.id }, done)}>
            {t('finance.expenses.close')}
          </Button>
        )}
      </>
    );
  };

  const columns = useMemo<ColumnDef<CashAdvance>[]>(
    () => [
      k.code(t('finance.expenses.advance'), (r) => r.code),
      k.employee('employee', t('finance.petty.employee'), (r) => r.employeeId),
      k.text('purpose', t('finance.expenses.purpose'), (r) => r.purpose, true),
      k.money('amount', t('finance.pay.amount'), (r) => r.amount),
      k.money('outstanding', t('finance.expenses.outstanding'), (r) => r.outstanding),
      k.date('dueDate', t('finance.expenses.dueDate'), (r) => r.dueDate),
      k.status('status', t('finance.inv.status'), (r) => (r.overdue ? 'overdue' : r.status)),
      k.actions(actions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, role, user.id]
  );

  return (
    <>
      <DataTable<CashAdvance>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        pinned={['code']}
        exportName="cash-advances"
        exportTitle={t('finance.expenses.advances')}
        searchPlaceholder={t('finance.expenses.search')}
        onRowClick={setOpen}
        emptyState={<EmptyState icon={WalletIcon} title={t('finance.expenses.noAdvances')} />}
      />
      {open && (
        <RecordDetails
          open
          onClose={() => setOpen(null)}
          title={`${open.code} · ${open.purpose}`}
          subtitle={<StatusBadge status={open.overdue ? 'overdue' : open.status} />}
          fields={[
            { label: t('finance.pay.amount'), value: f.money(open.amount) },
            { label: t('finance.expenses.dueDate'), value: f.date(open.dueDate) },
            { label: t('finance.expenses.spent'), value: f.money(open.spent) },
            { label: t('finance.expenses.returned'), value: f.money(open.returnedTotal) },
            { label: t('finance.expenses.outstanding'), value: f.money(open.outstanding) },
            ...(open.issue
              ? [
                  {
                    label: t('finance.expenses.issuedOn'),
                    value: `${f.date(open.issue.date)} · ${t(`finance.expenses.methods.${open.issue.method}`)} · ${open.issue.reference}`
                  }
                ]
              : []),
            ...(open.note ? [{ label: t('finance.expenses.note'), value: open.note, full: true }] : [])
          ]}
        >
          {open.settlements.map((s) => (
            <section key={s.id} className="mt-3 space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                {t('finance.expenses.settlement', { n: s.id.replace('set-', '') })} · {f.money(total(s))}
                <StatusBadge status={s.status} />
              </h3>
              {s.lines.length > 0 && <LinesList lines={s.lines} />}
              {s.returned > 0 && (
                <p className="text-sm text-fg-muted">
                  {t('finance.expenses.returned')}: {f.money(s.returned)}
                </p>
              )}
              {s.note && <p className="text-sm text-fg-muted">{s.note}</p>}
            </section>
          ))}
        </RecordDetails>
      )}
      <SettleAdvanceDialog advance={settling} onClose={() => setSettling(null)} />
      <PayOutDialog
        target={paying ? { kind: 'advance', id: paying.id, code: paying.code } : null}
        onClose={() => setPaying(null)}
      />
      <RejectDialog rejecting={rejecting} onClose={() => setRejecting(null)} />
    </>
  );
}

interface TableProps<T> {
  rows: T[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

/** Expense claims with what the reader may do on each: decide, reimburse. */
export function ClaimsTable({ rows, isLoading, isError, onRetry }: TableProps<ExpenseClaim>) {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<ExpenseClaim>();
  const { role, user } = usePermission();
  const decide = useCommand(financeRepository.decideClaims);
  const [open, setOpen] = useState<ExpenseClaim | null>(null);
  const [paying, setPaying] = useState<ExpenseClaim | null>(null);
  const [rejecting, setRejecting] = useState<Rejecting | null>(null);
  const may = (op: string) => mayCall(role, 'finance', op, false);
  const own = (c: ExpenseClaim) =>
    c.employeeId === user.id || c.requestedBy === user.id ? t('finance.blocked.ownRequestHint') : undefined;
  const actions = (c: ExpenseClaim) => (
    <>
      {c.status === 'pending' && may('decideClaims') && (
        <>
          <Button
            size="xs"
            variant="primary"
            icon={<CheckIcon />}
            disabledReason={own(c)}
            onClick={() =>
              decide.mutate(
                { ids: [c.id], approve: true },
                {
                  onSuccess: () => toast.success(t('common.updated')),
                  onError: (error: unknown) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('approvals.approve')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            icon={<XIcon />}
            disabledReason={own(c)}
            onClick={() => setRejecting({ kind: 'claim', id: c.id, code: c.code })}
          >
            {t('approvals.reject')}
          </Button>
        </>
      )}
      {c.status === 'approved' && may('payClaim') && (
        <Button
          size="xs"
          variant="primary"
          icon={<BanknoteIcon />}
          disabledReason={
            [c.employeeId, c.requestedBy, c.decidedBy].includes(user.id)
              ? t('finance.expense.err.separation')
              : undefined
          }
          onClick={() => setPaying(c)}
        >
          {t('finance.expenses.reimburse')}
        </Button>
      )}
    </>
  );
  const columns = useMemo<ColumnDef<ExpenseClaim>[]>(
    () => [
      k.code(t('finance.expenses.claim'), (r) => r.code),
      k.date('createdAt', t('finance.pay.date'), (r) => r.createdAt),
      k.employee('employee', t('finance.petty.employee'), (r) => r.employeeId),
      k.text('purpose', t('finance.expenses.purpose'), (r) => r.purpose, true),
      k.money('total', t('finance.pay.amount'), (r) => r.total),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions(actions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, role, user.id]
  );
  return (
    <>
      <DataTable<ExpenseClaim>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        pinned={['code']}
        exportName="expense-claims"
        exportTitle={t('finance.expenses.claims')}
        searchPlaceholder={t('finance.expenses.search')}
        onRowClick={setOpen}
        emptyState={<EmptyState icon={ReceiptIcon} title={t('finance.expenses.noClaims')} />}
      />
      {open && (
        <RecordDetails
          open
          onClose={() => setOpen(null)}
          title={`${open.code} · ${open.purpose}`}
          subtitle={<StatusBadge status={open.status} />}
          fields={[
            { label: t('finance.pay.amount'), value: f.money(open.total) },
            { label: t('finance.petty.vat'), value: f.money(open.vat) },
            ...(open.payment
              ? [
                  {
                    label: t('finance.expenses.paidOn'),
                    value: `${f.date(open.payment.date)} · ${t(`finance.expenses.methods.${open.payment.method}`)} · ${open.payment.reference}`
                  }
                ]
              : []),
            ...(open.note ? [{ label: t('finance.expenses.note'), value: open.note, full: true }] : [])
          ]}
        >
          <LinesList lines={open.lines} />
        </RecordDetails>
      )}
      <PayOutDialog
        target={paying ? { kind: 'claim', id: paying.id, code: paying.code } : null}
        onClose={() => setPaying(null)}
      />
      <RejectDialog rejecting={rejecting} onClose={() => setRejecting(null)} />
    </>
  );
}

/** Rejecting an advance, a claim or a settlement, with the reason. */
function RejectDialog({ rejecting, onClose }: { rejecting: Rejecting | null; onClose: () => void }) {
  const { t } = useTranslation();
  const advances = useCommand(financeRepository.decideAdvances);
  const claims = useCommand(financeRepository.decideClaims);
  const review = useCommand(financeRepository.reviewSettlement);
  const done = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      onClose();
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  return (
    <NoteDialog
      open={rejecting !== null}
      title={t('finance.expenses.rejectTitle', { code: rejecting?.code ?? '' })}
      busy={advances.isPending || claims.isPending || review.isPending}
      onClose={onClose}
      onSubmit={(note) => {
        if (!rejecting) return;
        if (rejecting.kind === 'advance') advances.mutate({ ids: [rejecting.id], approve: false, note }, done);
        else if (rejecting.kind === 'claim') claims.mutate({ ids: [rejecting.id], approve: false, note }, done);
        else review.mutate({ id: rejecting.id, settlementId: rejecting.settlementId, approve: false, note }, done);
      }}
    />
  );
}
