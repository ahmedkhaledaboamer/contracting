import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Quotation } from '../../../types/records';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { asRevision, compareItems } from '../compareQuotations';

/** SAL-07: the versions a quotation replaced, and what changed from any of them to another. */
export function QuotationVersions({ q }: { q: Quotation }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const [comparing, setComparing] = useState<number | null>(null);
  const [against, setAgainst] = useState<number | null>(null);
  const revisions = q.revisions ?? [];
  if (revisions.length === 0) return null;

  const all = [asRevision(q), ...revisions];
  const before = all.find((v) => v.version === comparing);
  const after = all.find((v) => v.version === (against ?? q.version)) ?? all[0];
  const changes = before ? compareItems(before.items, after.items) : [];
  const figures = before
    ? ([
        ['quotes.subtotal', before.subtotal, after.subtotal, f.money],
        ['quotes.discount', before.discount, after.discount, f.percent],
        ['quotes.net', before.net, after.net, f.money],
        ['quotes.total', before.total, after.total, f.money]
      ] as const)
    : [];
  const schedule = (v: typeof after) => v.paymentSchedule.map((m) => f.percent(m.percent)).join(' / ');

  return (
    <section>
      <h3 className="mb-1.5 text-xs font-medium text-fg-subtle">{t('quotes.versions.title')}</h3>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {revisions.map((v) => (
          <li key={v.version} className="space-y-1 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="font-medium">v{f.number(v.version)}</span>
                <StatusBadge status={v.status} />
              </span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{f.money(v.net)}</span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setComparing(v.version);
                    setAgainst(null);
                  }}
                >
                  {t('quotes.versions.compare')}
                </Button>
              </span>
            </div>
            <p className="text-xs text-fg-subtle">
              {f.date(v.replacedAt)}
              {v.replacedBy && ` · ${f.l(employeeById(v.replacedBy)?.name)}`}
              {v.signedPages ? ` · ${t('quotes.versions.signedPages', { n: f.number(v.signedPages) })}` : ''}
            </p>
            {v.reason && <p className="text-xs text-fg-muted">{v.reason}</p>}
          </li>
        ))}
      </ul>

      <Dialog
        open={before !== undefined}
        onClose={() => setComparing(null)}
        size="lg"
        title={t('quotes.versions.compareTitle', { code: q.code })}
      >
        {before && (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              {([before.version, after.version] as const).map((value, i) => (
                <label key={i} className="flex items-center gap-2 text-xs text-fg-muted">
                  {t(i === 0 ? 'quotes.versions.from' : 'quotes.versions.to')}
                  <select
                    className="h-8 rounded-lg border border-line bg-surface px-2 text-[13px] text-fg"
                    value={value}
                    onChange={(e) => (i === 0 ? setComparing : setAgainst)(Number(e.target.value))}
                  >
                    {all.map((v) => (
                      <option key={v.version} value={v.version}>
                        v{f.number(v.version)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <table className="w-full text-start">
              <thead>
                <tr className="border-b border-line text-xs text-fg-subtle">
                  <th className="py-1.5 text-start font-medium" />
                  <th className="py-1.5 text-end font-medium">v{f.number(before.version)}</th>
                  <th className="py-1.5 text-end font-medium">v{f.number(after.version)}</th>
                  <th className="py-1.5 text-end font-medium">{t('quotes.versions.change')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {changes.map((c) => {
                  const diff = (c.after?.amount ?? 0) - (c.before?.amount ?? 0);
                  return (
                    <tr key={c.key}>
                      <td className="py-1.5 pe-3">
                        <span className="block">{f.l(c.item.name)}</span>
                        <span className="text-xs text-fg-subtle">
                          {[c.item.brand, c.item.model].filter(Boolean).join(' · ')}
                          {!c.before && ` · ${t('quotes.versions.added')}`}
                          {!c.after && ` · ${t('quotes.versions.removed')}`}
                        </span>
                      </td>
                      {[c.before, c.after].map((side, i) => (
                        <td key={i} className="py-1.5 text-end align-top tabular-nums">
                          {side ? (
                            <>
                              {f.money(side.amount)}
                              <span className="block text-xs text-fg-subtle">× {f.number(side.qty)}</span>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      ))}
                      <td className={cn('py-1.5 text-end align-top tabular-nums', diff < 0 && 'text-danger')}>
                        {diff > 0 ? '+' : ''}
                        {f.money(diff)}
                      </td>
                    </tr>
                  );
                })}
                {figures.map(([key, was, is, show]) => (
                  <tr key={key} className="font-medium">
                    <td className="py-1.5">{t(key)}</td>
                    <td className="py-1.5 text-end tabular-nums">{show(was)}</td>
                    <td className="py-1.5 text-end tabular-nums">{show(is)}</td>
                    <td className="py-1.5 text-end tabular-nums">
                      {is - was > 0 ? '+' : ''}
                      {show(is - was)}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="py-1.5">{t('quotes.schedule.title')}</td>
                  <td className="py-1.5 text-end tabular-nums">{schedule(before)}</td>
                  <td className="py-1.5 text-end tabular-nums">{schedule(after)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
            {(!before.items || !after.items) && (
              <p className="text-xs text-fg-subtle">{t('quotes.versions.noItems')}</p>
            )}
          </div>
        )}
      </Dialog>
    </section>
  );
}
