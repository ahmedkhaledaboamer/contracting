import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import type { AccountBudget } from '../../../types/accounting';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFixedList } from '../../../hooks/useFixedLists';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Select } from '../../../components/ui/Input';
import { accountingRepository } from '../repository';
import { useAccounts, useBudgets } from '../api';
import { budgetFormSchema, budgetReasonSchema } from '../schemas';
import { BUDGET_APPROVERS, BUDGET_PREPARERS } from '../budgetRoles';
import { BooksGuard } from './BooksShared';
import { useAedColumn } from './booksFormat';
import { currentTime } from '../../../lib/dates';
import { businessDay } from '../../../utils/periods';
import { useCompanyProfile } from '../../settings/useCompanyProfile';
import { budgetAmountFor, fiscalMonthOrder } from '../budgets';

/** The form's and table's month keys: m1 (January) … m12, listed in the fiscal year's order. */
const monthKey = (m: number) => `m${m}`;

/**
 * ACC-01: the P&L budget per fiscal year, account and cost centre. The Accountant adds, corrects, deletes and imports
 * draft lines; the GM or CEO approves them or sends them back with a reason, never a line they prepared.
 */
export function BudgetView() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<AccountBudget>();
  const amount = useAedColumn();
  const { role, user } = usePermission();
  const userId = user.id;
  const thisYear = Number(businessDay(currentTime()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  // ACC-01: the months run from the fiscal year's start month (Settings › Company).
  const startMonth = useCompanyProfile().fiscalYearStartMonth || 1;
  const order = fiscalMonthOrder(startMonth);
  const { data, isLoading, isError, refetch } = useBudgets(year);
  const accounts = useAccounts();
  const centres = useFixedList('costCentres');
  const [editing, setEditing] = useState<AccountBudget | 'new' | null>(null);
  const [sendBack, setSendBack] = useState<{ ids: string[]; clear: () => void } | null>(null);
  const create = useCommand(accountingRepository.createBudget);
  const update = useCommand(accountingRepository.updateBudget);
  const remove = useCommand(accountingRepository.deleteBudget);
  const decide = useCommand(accountingRepository.decideBudgets);
  const canPrepare = Boolean(role && BUDGET_PREPARERS.includes(role));
  const canDecide = Boolean(role && BUDGET_APPROVERS.includes(role));
  const centreName = (id?: string) =>
    id ? f.l(centres.find((c) => c.id === id)?.label) || id : t('acct.budget.wholeCompany');

  const columns = useMemo<ColumnDef<AccountBudget>[]>(
    () => [
      k.code(t('acct.code'), (r) => r.accountCode),
      k.text('account', t('acct.budget.account'), (r) => f.l(r.accountName), true),
      k.label(
        'costCentre',
        t('acct.budget.costCentre'),
        (r) => r.costCentre ?? '',
        (r) => centreName(r.costCentre)
      ),
      ...order.map((m) =>
        amount<AccountBudget>(monthKey(m), t(`acct.budget.months.${monthKey(m)}`), (r) => budgetAmountFor(r, m), true)
      ),
      amount<AccountBudget>('total', t('acct.budget.total'), (r) => r.total),
      k.label(
        'status',
        t('acct.budget.status'),
        (r) => r.status,
        (r) => `${t(`acct.budget.statuses.${r.status}`)}${r.imported ? ` · ${t('acct.budget.imported')}` : ''}`
      ),
      k.employee('preparedBy', t('acct.budget.preparedBy'), (r) => r.preparedBy)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, amount, centres, startMonth]
  );

  const decideAll = (ids: string[], approve: boolean, clear: () => void, comment?: string) =>
    decide.mutate(
      { ids, approve, comment },
      {
        onSuccess: () => {
          clear();
          setSendBack(null);
          toast.success(t('acct.budget.decided'));
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  const removeAll = async (rows: AccountBudget[], clear: () => void) => {
    try {
      for (const r of rows) await remove.mutateAsync({ id: r.id });
      clear();
      toast.success(t('acct.budget.removed'));
    } catch (error) {
      toast.error(errorText(t, error));
    }
  };

  const current = editing && editing !== 'new' ? editing : null;
  // A line keeps the start month it was prepared with; a new one takes today's.
  const formOrder = current ? fiscalMonthOrder(current.startMonth ?? 1) : order;
  const busy = create.isPending || update.isPending || remove.isPending;
  const leafAccounts = (accounts.data ?? []).filter(
    (a) => !a.isHeader && a.active && (a.type === 'revenue' || a.type === 'expense')
  );

  return (
    <>
      <Card className="flex flex-wrap items-center gap-3 px-5 py-4">
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('acct.budget.year')}
          <Select
            value={String(year)}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-8 min-w-32 text-[13px]"
          >
            {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </label>
        <p className="max-w-xl text-xs text-fg-muted">{t('acct.budget.subtitle')}</p>
        {canPrepare && (
          <Button size="sm" variant="primary" className="ms-auto" onClick={() => setEditing('new')}>
            {t('acct.budget.add')}
          </Button>
        )}
      </Card>
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        <DataTable<AccountBudget>
          data={data ?? []}
          columns={columns}
          getRowId={(r) => r.id}
          onRowClick={(r) => canPrepare && r.status !== 'approved' && setEditing(r)}
          importEntity="budgets"
          exportName={`budget-${year}`}
          exportTitle={`${t('acct.budget.title')} ${year}`}
          emptyState={<p className="p-6 text-center text-sm text-fg-subtle">{t('acct.budget.empty')}</p>}
          pageSize={100}
          bulkActions={(selected, clear) => {
            const open = selected.filter((r) => r.status !== 'approved');
            if (canPrepare)
              return open.length > 0 ? (
                <Button size="xs" variant="danger" loading={remove.isPending} onClick={() => removeAll(open, clear)}>
                  {t('acct.budget.remove')}
                </Button>
              ) : null;
            const drafts = selected.filter((r) => r.status === 'draft' && r.preparedBy !== userId);
            return canDecide && drafts.length > 0 ? (
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="primary"
                  loading={decide.isPending}
                  onClick={() =>
                    decideAll(
                      drafts.map((r) => r.id),
                      true,
                      clear
                    )
                  }
                >
                  {t('acct.budget.approve')}
                </Button>
                <Button size="xs" onClick={() => setSendBack({ ids: drafts.map((r) => r.id), clear })}>
                  {t('acct.budget.sendBack')}
                </Button>
              </div>
            ) : null;
          }}
        />
        {canDecide && <p className="text-xs text-fg-subtle">{t('acct.budget.ownHint')}</p>}
      </BooksGuard>

      <FormDialog
        key={current?.id ?? (editing ? 'new' : 'closed')}
        schema={budgetFormSchema}
        serverError={current ? update.error : create.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t(current ? 'acct.budget.edit' : 'acct.budget.add')}
        submitLabel={t('common.save')}
        busy={busy}
        size="lg"
        initial={{
          fiscalYear: String(current?.fiscalYear ?? year),
          accountId: current?.accountId ?? '',
          costCentre: current?.costCentre ?? '',
          mode: current ? 'months' : 'annual',
          annual: '',
          note: current?.note ?? '',
          ...Object.fromEntries(formOrder.map((m) => [monthKey(m), current ? String(budgetAmountFor(current, m)) : '']))
        }}
        fields={[
          ...(current
            ? []
            : [
                {
                  name: 'fiscalYear',
                  label: t('acct.budget.year'),
                  type: 'select' as const,
                  required: true,
                  hint:
                    startMonth !== 1
                      ? t('acct.budget.fiscalYearHint', {
                          first: t(`acct.budget.months.${monthKey(startMonth)}`),
                          last: t(`acct.budget.months.${monthKey(order[11])}`)
                        })
                      : undefined,
                  options: [thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => ({
                    value: String(y),
                    label: String(y)
                  }))
                },
                {
                  name: 'accountId',
                  label: t('acct.budget.account'),
                  type: 'select' as const,
                  required: true,
                  options: leafAccounts.map((a) => ({ value: a.id, label: `${a.code} ${f.l(a.name)}` }))
                },
                {
                  name: 'costCentre',
                  label: t('acct.budget.costCentre'),
                  type: 'select' as const,
                  options: [
                    { value: '', label: t('acct.budget.wholeCompany') },
                    ...centres.filter((c) => c.active).map((c) => ({ value: c.id, label: f.l(c.label) }))
                  ]
                }
              ]),
          {
            name: 'mode',
            label: t('acct.budget.total'),
            type: 'select',
            options: [
              { value: 'annual', label: t('acct.budget.annual') },
              { value: 'months', label: t('acct.budget.byMonth') }
            ]
          },
          {
            name: 'annual',
            label: t('acct.budget.annual'),
            type: 'amount',
            showWhen: (v) => v.mode === 'annual'
          },
          ...formOrder.map((m) => ({
            name: monthKey(m),
            label: t(`acct.budget.months.${monthKey(m)}`),
            type: 'amount' as const,
            showWhen: (v: Record<string, string | string[]>) => v.mode === 'months'
          })),
          { name: 'note', label: t('acct.budget.note'), type: 'textarea', full: true }
        ]}
        onSubmit={(v) => {
          const amounts =
            v.mode === 'annual'
              ? { annual: v.annual }
              : { months: formOrder.map((m) => v[monthKey(m) as keyof typeof v] as number) };
          const done = {
            onSuccess: () => {
              setEditing(null);
              toast.success(t('acct.budget.saved'));
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (current) update.mutate({ id: current.id, ...amounts, note: v.note }, done);
          else
            create.mutate(
              {
                fiscalYear: Number(v.fiscalYear),
                accountId: v.accountId,
                costCentre: v.costCentre || undefined,
                ...amounts,
                note: v.note
              },
              done
            );
        }}
      />
      <FormDialog
        schema={budgetReasonSchema}
        serverError={decide.error}
        open={sendBack !== null}
        onClose={() => setSendBack(null)}
        title={t('acct.budget.sendBack')}
        submitLabel={t('acct.budget.sendBack')}
        submitTone="danger"
        busy={decide.isPending}
        initial={{ reason: '' }}
        fields={[{ name: 'reason', label: t('acct.budget.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) => sendBack && decideAll(sendBack.ids, false, sendBack.clear, v.reason)}
      />
    </>
  );
}
