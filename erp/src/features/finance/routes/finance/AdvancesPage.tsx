import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon, ReceiptIcon } from 'lucide-react';
import { Button } from '../../../../components/ui/Button';
import { MonthCalendar } from '../../../../components/ui/MonthCalendar';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { Tabs } from '../../../../components/ui/Tabs';
import { useEmployeeList } from '../../../../hooks/useLookups';
import { usePermission } from '../../../../hooks/usePermission';
import { mayCall } from '../../../../lib/accessPolicy';
import { useFormat } from '../../../../lib/format';
import { page } from '../../../../lib/layout';
import { useAdvances, useClaims } from '../../../backoffice/api';
import { outstandingByEmployee } from '../../advanceViews';
import { ClaimDialog, RequestAdvanceDialog } from '../../components/ExpenseForms';
import { AdvancesTable, ClaimsTable } from '../../components/ExpenseTables';

type Tab = 'advances' | 'claims' | 'overdue' | 'calendar' | 'employees';

/** ACC-06: Accounts' view of cash advances and expense claims: decisions, payouts, settlements, what is overdue. */
export function AdvancesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const advances = useAdvances();
  const claims = useClaims();
  const employees = useEmployeeList();
  const [tab, setTab] = useState<Tab>('advances');
  const [requesting, setRequesting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const rows = useMemo(() => advances.data ?? [], [advances.data]);
  const claimRows = claims.data ?? [];
  const overdue = rows.filter((a) => a.overdue);
  const byEmployee = useMemo(() => outstandingByEmployee(rows), [rows]);
  const nameOf = (id: string) => f.l(employees.find((e) => e.id === id)?.name) || id;
  const others = mayCall(role, 'finance', 'issueAdvance', false) || role === 'ceo' || role === 'gm';
  const picker = others ? employees.map((e) => ({ value: e.id, label: f.l(e.name) })) : undefined;
  const calendar = rows
    .filter((a) => a.outstanding > 0)
    .map((a) => ({
      id: a.id,
      date: `${a.dueDate}T08:00:00`,
      allDay: true,
      title: `${a.code} · ${nameOf(a.employeeId)} · ${f.money(a.outstanding)}`,
      dot: a.overdue ? 'bg-red-500' : 'bg-amber-500'
    }));

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.expenses.title')}
        description={t('finance.expenses.subtitle')}
        actions={
          <>
            <Button size="sm" icon={<ReceiptIcon />} onClick={() => setClaiming(true)}>
              {t('finance.expenses.newClaim')}
            </Button>
            <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setRequesting(true)}>
              {t('finance.expenses.requestAdvance')}
            </Button>
          </>
        }
      />
      <StatTiles
        isLoading={advances.isLoading}
        tiles={[
          {
            label: t('finance.expenses.outstanding'),
            value: f.money(
              rows.reduce((s, a) => s + a.outstanding, 0),
              { compact: true }
            )
          },
          { label: t('status.overdue'), value: f.number(overdue.length) },
          {
            label: t('finance.expenses.toDecide'),
            value: f.number(
              rows.filter((a) => a.status === 'pending').length + claimRows.filter((c) => c.status === 'pending').length
            )
          },
          {
            label: t('finance.expenses.toPay'),
            value: f.number(
              rows.filter((a) => a.status === 'approved').length +
                claimRows.filter((c) => c.status === 'approved').length
            )
          }
        ]}
      />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'advances', label: t('finance.expenses.advances'), count: rows.length },
          { id: 'claims', label: t('finance.expenses.claims'), count: claimRows.length },
          { id: 'overdue', label: t('status.overdue'), count: overdue.length },
          { id: 'calendar', label: t('finance.expenses.calendar') },
          { id: 'employees', label: t('finance.expenses.byEmployee') }
        ]}
      />
      {tab === 'advances' && (
        <AdvancesTable
          rows={rows}
          isLoading={advances.isLoading}
          isError={advances.isError}
          onRetry={() => void advances.refetch()}
        />
      )}
      {tab === 'claims' && (
        <ClaimsTable
          rows={claimRows}
          isLoading={claims.isLoading}
          isError={claims.isError}
          onRetry={() => void claims.refetch()}
        />
      )}
      {tab === 'overdue' && <AdvancesTable rows={overdue} isLoading={advances.isLoading} />}
      {tab === 'calendar' && <MonthCalendar items={calendar} />}
      {tab === 'employees' && (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          {byEmployee.length === 0 ? (
            <p className="p-4 text-sm text-fg-muted">{t('finance.expenses.nothingOutstanding')}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-start text-xs text-fg-muted">
                <tr>
                  <th className="p-2 text-start">{t('finance.petty.employee')}</th>
                  <th className="p-2 text-end">{t('finance.expenses.outstanding')}</th>
                  <th className="p-2 text-end">{t('status.overdue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {byEmployee.map((r) => (
                  <tr key={r.employeeId}>
                    <td className="p-2">{nameOf(r.employeeId)}</td>
                    <td className="p-2 text-end">{f.money(r.outstanding)}</td>
                    <td className="p-2 text-end text-danger">{r.overdue > 0 ? f.money(r.overdue) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <RequestAdvanceDialog open={requesting} onClose={() => setRequesting(false)} employees={picker} />
      <ClaimDialog open={claiming} onClose={() => setClaiming(false)} employees={picker} />
    </div>
  );
}
