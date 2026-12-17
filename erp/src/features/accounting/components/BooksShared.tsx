import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DownloadIcon, PrinterIcon } from 'lucide-react';
import type { JournalEntry } from '../../../types/accounting';
import { useProjectList } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { exportXlsx, printTable } from '../../../lib/exportTable';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Input, Select } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { findNavItem } from '../../../config/navigation';
import { canSeeNav } from '../../../lib/permissions';
import { usePermission } from '../../../hooks/usePermission';
import { presetRange, type BooksFilter } from './booksFormat';

/** Date range, quick presets and an optional project filter for the ledger reports. */
export function BooksFilters({
  value,
  onChange,
  range = true,
  asOf = false,
  project = true
}: {
  value: BooksFilter;
  onChange: (v: BooksFilter) => void;
  range?: boolean;
  asOf?: boolean;
  project?: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const projects = useProjectList();
  return (
    <Card className="flex flex-wrap items-end gap-3 p-4">
      {range && !asOf && (
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('acct.from')}
          <Input
            type="date"
            value={value.from}
            max={value.to}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
            className="h-8"
          />
        </label>
      )}
      <label className="grid gap-1 text-xs text-fg-subtle">
        {asOf ? t('acct.asOf') : t('acct.to')}
        <Input
          type="date"
          value={value.to}
          min={asOf ? undefined : value.from}
          onChange={(e) => onChange({ ...value, to: e.target.value })}
          className="h-8"
        />
      </label>
      {range && !asOf && (
        <div className="flex flex-wrap gap-1">
          {(['month', 'quarter', 'year', 'lastYear'] as const).map((p) => (
            <Button key={p} size="xs" variant="ghost" onClick={() => onChange({ ...value, ...presetRange(p) })}>
              {t(`acct.preset.${p}`)}
            </Button>
          ))}
        </div>
      )}
      {project && (
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('acct.project')}
          <Select
            value={value.projectId}
            onChange={(e) => onChange({ ...value, projectId: e.target.value })}
            className="h-8 min-w-48"
          >
            <option value="">{t('acct.allProjects')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {f.l(p.title)}
              </option>
            ))}
          </Select>
        </label>
      )}
    </Card>
  );
}

/** Loading and error frame for a report. */
export function BooksGuard({
  isLoading,
  isError,
  retry,
  children
}: {
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
  children: ReactNode;
}) {
  if (isError)
    return (
      <Card>
        <ErrorState onRetry={retry} />
      </Card>
    );
  if (isLoading) return <Skeleton className="h-[320px] rounded-xl" />;
  return <>{children}</>;
}

/** Excel and PDF of a report, through the app's existing export helpers. */
export function ExportButtons({
  name,
  title,
  headers,
  rows
}: {
  name: string;
  title: string;
  headers: string[];
  rows: (string | number)[][];
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const spec = { name, title, rtl: f.isRtl, headers, rows };
  return (
    <>
      <Button size="sm" variant="secondary" icon={<DownloadIcon />} onClick={() => exportXlsx(spec)}>
        {t('common.export')} Excel
      </Button>
      <Button size="sm" variant="secondary" icon={<PrinterIcon />} onClick={() => printTable(spec)}>
        PDF
      </Button>
    </>
  );
}

/** Where to open each kind of source document. */
const sourcePage: Partial<Record<JournalEntry['source'], string>> = {
  invoice: '/finance/invoices',
  payment: '/finance/payments',
  bill: '/finance/payables',
  pettyCash: '/finance/petty-cash',
  payroll: '/finance/payroll',
  labor: '/finance/costing',
  stock: '/finance/costing',
  bank: '/finance/bank-reconciliation',
  depreciation: '/finance/fixed-assets',
  fixedAsset: '/finance/fixed-assets'
};

/** Drill-down from an entry to the document it came from. */
export function SourceLink({ entry }: { entry: Pick<JournalEntry, 'source' | 'sourceId' | 'sourceCode'> }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  if (!entry.sourceCode) return <span className="text-fg-subtle">—</span>;
  const label = `${t(`acct.sources.${entry.source}`)} · ${entry.sourceCode}`;
  if (entry.source === 'revenue' && entry.sourceId)
    return (
      <Link to="/projects/$projectId" params={{ projectId: entry.sourceId }} className="text-accent hover:underline">
        {label}
      </Link>
    );
  const page = sourcePage[entry.source];
  // Only a page this role may open becomes a link (the CEO reads the books but not each salary line).
  const navItem = page ? findNavItem(page) : undefined;
  const to = page && (!navItem || canSeeNav(role, navItem)) ? page : undefined;
  return to ? (
    <Link to={to} className="text-accent hover:underline">
      {label}
    </Link>
  ) : (
    <span>{label}</span>
  );
}
