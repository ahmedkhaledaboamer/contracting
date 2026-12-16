import { useTranslation } from 'react-i18next';
import { TriangleAlertIcon } from 'lucide-react';
import type { CostPosting, Project } from '../../../types/operations';
import { useFormat } from '../../../lib/format';
import { openBalance, TARGET_MARGIN } from '../../../utils/finance';
import { financials } from '../../../utils/projects';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { cn } from '../../../lib/cn';
import { useInvoices } from '../../backoffice/api';
import { currentTime } from '../../../lib/dates';
import { useClientById } from '../../../hooks/useLookups';

/** The Project Financial Status from the spec, with a warning when margin drops below target. */
export function ProjectFinancialCard({ project, postings }: { project: Project; postings: CostPosting[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const fin = financials(project, postings);
  const money = (v: number) => f.money(v);
  const below = fin.margin < TARGET_MARGIN;
  const invoices = useInvoices();
  // Figures are kept excluding VAT (revenue and profit); the customer pays them with VAT at the client's rate.
  const vatRate = clientById(project.clientId)?.vat ?? 5;
  const withVat = (v: number) => money(Math.round(v * (1 + vatRate / 100) * 100) / 100);
  /** Late installments are followed up by Finance; they never stop work on site. */
  const overdue = (invoices.data ?? []).filter((i) => i.projectId === project.id && i.status === 'overdue');
  const headline: { label: string; value: string; note?: string }[] = [
    { label: t('fin.contract'), value: money(fin.contractValue), note: t('fin.contractNote') },
    {
      label: t('fin.cashCollected'),
      value: money(fin.cashCollected),
      note: t('fin.cashNote', { incl: withVat(fin.cashCollected) })
    },
    {
      label: t('fin.recognized'),
      value: money(fin.recognizedRevenue),
      note: t('fin.recognizedNote', { pct: f.percent(fin.approvedProgress) })
    }
  ];
  const rows: [string, string][] = [
    [t('fin.advance'), `${money(fin.advance)} · ${t('fin.advanceIncl', { amount: withVat(fin.advance) })}`],
    [t('fin.outstanding'), money(fin.outstanding)],
    [t('fin.material'), money(fin.material)],
    [t('fin.labor'), money(fin.labor)],
    [t('fin.other'), money(fin.other)]
  ];

  return (
    <Card className={cn(below && 'border-warning/40')}>
      <CardHeader title={t('finance.status.title')} subtitle={project.code} />
      <dl className="mx-5 mb-4 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        {headline.map((h) => (
          <div key={h.label} className="bg-surface px-3.5 py-3">
            <dt className="text-xs text-fg-subtle">{h.label}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">{h.value}</dd>
            {h.note && <dd className="mt-0.5 text-[11px] leading-snug text-fg-subtle">{h.note}</dd>}
          </div>
        ))}
      </dl>
      {overdue.length > 0 && (
        <div className="mx-5 mb-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-[12.5px]">
          <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />
          <div className="min-w-0">
            {overdue.map((i) => (
              <p key={i.id}>
                {t('fin.overdueInstallment', {
                  label: f.l(i.label),
                  code: i.code,
                  amount: f.money(openBalance(i)),
                  days: f.number(Math.max(1, Math.round((currentTime() - new Date(i.dueDate).getTime()) / 86_400_000)))
                })}
              </p>
            ))}
            <p className="mt-0.5 text-fg-muted">{t('fin.overdueNoBlock')}</p>
          </div>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-5 text-[13px] lg:grid-cols-4">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-fg-subtle">{label}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="p-5 pt-4">
        <div className="mb-1.5 flex items-center justify-between text-[13px]">
          <span className="font-medium">{t('fin.margin')}</span>
          <span className={cn('text-base font-semibold tabular-nums', below ? 'text-warning' : 'text-success')}>
            {f.percent(fin.margin, 1)}
          </span>
        </div>
        <ProgressBar
          size="md"
          value={(Math.max(fin.margin, 0) / 60) * 100}
          tone={below ? 'warning' : 'success'}
          label={t('fin.margin')}
        />
        <p className={cn('mt-1.5 flex items-center gap-1.5 text-xs', below ? 'text-warning' : 'text-fg-subtle')}>
          {below && <TriangleAlertIcon className="size-3.5 shrink-0" />}
          {below
            ? t('finance.status.below', { pct: f.percent(TARGET_MARGIN) })
            : t('finance.status.target', { pct: f.percent(TARGET_MARGIN) })}
        </p>
      </div>
    </Card>
  );
}
