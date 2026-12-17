import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { comparisonColumns, type ComparisonSection } from '../../../types/accounting';
import { useClientList } from '../../../hooks/useLookups';
import { useFixedList } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { Field, Input, Select } from '../../../components/ui/Input';
import { useCostCentreReport, useCustomerStatement, usePnlComparison } from '../api';
import { BooksFilters, BooksGuard, ExportButtons } from './BooksShared';
import { defaultFilter, type BooksFilter } from './booksFormat';

const cell = 'px-3 py-2 text-end tabular-nums';
const head = 'px-3 py-2 text-end font-medium';

/** ACC-01: the month and the year to date, each against the same period a year earlier. */
export function ComparisonView() {
  const { t } = useTranslation();
  const f = useFormat();
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  const { data, isLoading, isError, refetch } = usePnlComparison({
    to: filter.to,
    projectId: filter.projectId || undefined
  });
  const section = (key: 'revenue' | 'costOfSales' | 'expenses', s: ComparisonSection) => (
    <>
      <tr className="bg-surface-2 text-xs font-medium text-fg-subtle">
        <td className="px-3 py-1.5" colSpan={5}>
          {t(`acct.fs.${key}`)}
        </td>
      </tr>
      {s.rows.map((r) => (
        <tr key={r.accountId} className="border-t border-line">
          <td className="px-3 py-2">
            <span className="me-2 font-mono text-xs text-fg-subtle">{r.code}</span>
            {f.l(r.name)}
          </td>
          {comparisonColumns.map((c) => (
            <td key={c} className={cell}>
              {f.money(r[c])}
            </td>
          ))}
        </tr>
      ))}
      <tr className="border-t border-line font-medium">
        <td className="px-3 py-2">{t('acct.mr.total')}</td>
        {comparisonColumns.map((c) => (
          <td key={c} className={cell}>
            {f.money(s.total[c])}
          </td>
        ))}
      </tr>
    </>
  );
  return (
    <>
      <BooksFilters value={filter} onChange={setFilter} asOf />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="bg-surface-2 text-xs text-fg-subtle">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t('acct.account')}</th>
                  {comparisonColumns.map((c) => (
                    <th key={c} className={head} title={`${data.periods[c][0]} – ${data.periods[c][1]}`}>
                      {t(`acct.mr.cols.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section('revenue', data.revenue)}
                {section('costOfSales', data.costOfSales)}
                {section('expenses', data.expenses)}
                <tr className="border-t-2 border-line font-semibold">
                  <td className="px-3 py-2">{t('acct.fs.netProfit')}</td>
                  {comparisonColumns.map((c) => (
                    <td key={c} className={cn(cell, data.netProfit[c] < 0 ? 'text-danger' : 'text-success')}>
                      {f.money(data.netProfit[c])}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </BooksGuard>
    </>
  );
}

/** ACC-01: the P&L by cost centre; lines without one stay unallocated, so the rows add up to the P&L. */
export function CostCentreView() {
  const { t } = useTranslation();
  const f = useFormat();
  const centres = useFixedList('costCentres');
  const [filter, setFilter] = useState<BooksFilter>(defaultFilter);
  const { data, isLoading, isError, refetch } = useCostCentreReport({ from: filter.from, to: filter.to });
  const label = (key: string) =>
    key === 'unallocated' ? t('acct.mr.unallocated') : f.l(centres.find((c) => c.id === key)?.label) || key;
  const cols = ['revenue', 'costOfSales', 'expenses', 'net'] as const;
  return (
    <>
      <BooksFilters value={filter} onChange={setFilter} project={false} />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        {data && (
          <>
            <div className="flex justify-end">
              <ExportButtons
                name={`cost-centres-${data.from}-${data.to}`}
                title={t('acct.mr.costCentres')}
                headers={[t('acct.costCentre'), ...cols.map((c) => t(`acct.mr.cc.${c}`))]}
                rows={data.rows.map((r) => [label(r.key), ...cols.map((c) => r[c])])}
              />
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-[13px]">
                <thead className="bg-surface-2 text-xs text-fg-subtle">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t('acct.costCentre')}</th>
                    {cols.map((c) => (
                      <th key={c} className={head}>
                        {t(`acct.mr.cc.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.key} className="border-t border-line">
                      <td className={cn('px-3 py-2', r.key === 'unallocated' && 'text-fg-subtle')}>{label(r.key)}</td>
                      {cols.map((c) => (
                        <td key={c} className={cell}>
                          {f.money(r[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t-2 border-line font-semibold">
                    <td className="px-3 py-2">{t('acct.fs.netProfit')}</td>
                    <td colSpan={3} />
                    <td className={cell}>{f.money(data.netProfit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </BooksGuard>
    </>
  );
}

/** ACC-01: a customer's statement of account, from an opening balance. */
export function CustomerStatementView() {
  const { t } = useTranslation();
  const f = useFormat();
  const clients = useClientList();
  const [clientId, setClientId] = useState('');
  const [range, setRange] = useState(() => {
    const d = defaultFilter();
    return { from: d.from, to: d.to };
  });
  const { data, isLoading, isError, refetch } = useCustomerStatement({ id: clientId, ...range });
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('acct.mr.client')}>
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)} className="min-w-56">
            <option value="">{t('acct.mr.pickClient')}</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {f.l(c.name)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('acct.from')}>
          <Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        </Field>
        <Field label={t('acct.to')}>
          <Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </Field>
      </div>
      {clientId && (
        <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
          {data && (
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead className="bg-surface-2 text-xs text-fg-subtle">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t('acct.mr.date')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('acct.mr.document')}</th>
                    <th className={head}>{t('acct.debit')}</th>
                    <th className={head}>{t('acct.credit')}</th>
                    <th className={head}>{t('acct.mr.balance')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="text-fg-subtle">
                    <td className="px-3 py-2" colSpan={4}>
                      {t('acct.mr.opening')}
                    </td>
                    <td className={cell}>{f.money(data.opening)}</td>
                  </tr>
                  {data.lines.map((l, i) => (
                    <tr key={`${l.code}-${i}`} className="border-t border-line">
                      <td className="px-3 py-2">{f.date(l.date)}</td>
                      <td className="px-3 py-2">
                        {t(`acct.mr.kind.${l.kind}`)} <span className="font-mono text-xs">{l.code}</span>
                        {l.ref && l.ref !== l.code && <span className="ms-1 text-xs text-fg-subtle">({l.ref})</span>}
                      </td>
                      <td className={cell}>{l.debit ? f.money(l.debit) : ''}</td>
                      <td className={cell}>{l.credit ? f.money(l.credit) : ''}</td>
                      <td className={cell}>{f.money(l.balance)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-line font-semibold">
                    <td className="px-3 py-2" colSpan={2}>
                      {t('acct.mr.closing')}
                    </td>
                    <td className={cell}>{f.money(data.debits)}</td>
                    <td className={cell}>{f.money(data.credits)}</td>
                    <td className={cell}>{f.money(data.closing)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </BooksGuard>
      )}
    </>
  );
}
