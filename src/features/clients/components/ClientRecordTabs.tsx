import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  FolderKanbanIcon,
  FolderOpenIcon,
  LifeBuoyIcon,
  ReceiptIcon,
  ShieldCheckIcon
} from 'lucide-react';

import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { Avatar } from '../../../components/ui/Avatar';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { cn } from '../../../lib/cn';
import { RecordTable } from './RecordTable';
import type { Client360 } from '../api';
import { useRouter } from '@tanstack/react-router';
import { usePermission } from '../../../hooks/usePermission';
import {
  useAmcList,
  useEmployeeById,
  useInvoiceList,
  useProjectList,
  useQuotationList,
  useTicketList
} from '../../../hooks/useLookups';
import { QuotationDialog } from '../../sales/components/QuotationDialog';
import { CreditControlCard } from '../../finance/components/CreditControl';

/** Opens the full record behind a Client 360 row (`?open=` on its own page), when the role may open that page. */
function useOpenRelated() {
  const router = useRouter();
  const { canNav } = usePermission();
  const projects = useProjectList();
  const invoices = useInvoiceList();
  const tickets = useTicketList();
  const amcs = useAmcList();
  const go = (nav: string, path: string) => (canNav(nav) ? () => router.history.push(path) : undefined);
  return {
    project: (code: string) => {
      const id = projects.find((p) => p.code === code)?.id;
      return id ? go('projects', `/projects/${id}`) : undefined;
    },
    invoice: (code: string) =>
      go('invoices', `/finance/invoices?open=${invoices.find((i) => i.code === code)?.id ?? code}`),
    ticket: (code: string) =>
      go('tickets', `/service/tickets?open=${tickets.find((x) => x.code === code)?.id ?? code}`),
    amc: (code: string) => go('amc', `/service/amc?open=${amcs.find((a) => a.code === code)?.id ?? code}`)
  };
}

function useMoney() {
  const f = useFormat();
  return (v: number) => f.money(v);
}

export function QuotationsTab({ data }: { data: Client360 }) {
  const { t } = useTranslation();
  const f = useFormat();
  const money = useMoney();
  const live = useQuotationList();
  const [viewing, setViewing] = useState<{ code: string; version: number } | null>(null);
  const opened = viewing ? live.find((q) => q.code === viewing.code && q.version === viewing.version) : undefined;
  return (
    <Card className="overflow-hidden">
      <RecordTable
        rows={data.quotations}
        exportName="client-quotations"
        rowKey={(r) => `${r.code}-${r.version}`}
        onRowClick={(r) => setViewing({ code: r.code, version: r.version })}
        empty={{ icon: FileTextIcon, title: t('client360.empty.quotations') }}
        columns={[
          {
            id: 'code',
            header: t('client360.col.code'),
            value: (r) => r.code,
            cell: (r) => <span className="font-mono text-xs">{r.code}</span>
          },
          {
            id: 'rev',
            header: t('client360.col.revision'),
            value: (r) => r.version,
            cell: (r) => <Badge>v{f.number(r.version)}</Badge>
          },
          {
            id: 'title',
            header: t('client360.col.title'),
            value: (r) => f.l(r.title),
            cell: (r) => <span className="font-medium">{f.l(r.title)}</span>
          },
          {
            id: 'value',
            header: t('client360.col.value'),
            align: 'end',
            value: (r) => r.value,
            cell: (r) => money(r.value)
          },
          {
            id: 'disc',
            header: t('client360.col.discount'),
            align: 'end',
            value: (r) => r.discount,
            cell: (r) => (
              <span className={r.discount > 10 ? 'text-warning' : 'text-fg-muted'}>{f.percent(r.discount)}</span>
            )
          },
          {
            id: 'status',
            header: t('client360.col.status'),
            value: (r) => t(`status.${r.status}`),
            cell: (r) => <StatusBadge status={r.status} />
          },
          {
            id: 'pdf',
            header: '',
            align: 'end',
            // Opens the quotation, which prints to PDF from its own dialog.
            cell: (r) => (
              <Button
                size="xs"
                variant="ghost"
                icon={<EyeIcon />}
                onClick={() => setViewing({ code: r.code, version: r.version })}
              >
                PDF
              </Button>
            )
          }
        ]}
      />
      <QuotationDialog quotation={opened ?? null} onClose={() => setViewing(null)} />
    </Card>
  );
}

export function ProjectsTab({ data }: { data: Client360 }) {
  const related = useOpenRelated();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const money = useMoney();
  return (
    <Card className="overflow-hidden">
      <RecordTable
        rows={data.projects}
        exportName="client-projects"
        rowKey={(r) => r.code}
        onRowClick={(r) => related.project(r.code)?.()}
        empty={{
          icon: FolderKanbanIcon,
          title: t('client360.empty.projects'),
          description: t('client360.empty.projectsBody')
        }}
        columns={[
          {
            id: 'code',
            header: t('client360.col.code'),
            value: (r) => r.code,
            cell: (r) => <span className="font-mono text-xs">{r.code}</span>
          },
          {
            id: 'title',
            header: t('client360.col.title'),
            value: (r) => f.l(r.title),
            cell: (r) => <span className="font-medium">{f.l(r.title)}</span>
          },
          {
            id: 'pm',
            header: t('client360.col.pm'),
            value: (r) => f.l(employeeById(r.pmId)?.name),
            cell: (r) => (
              <span className="flex items-center gap-2">
                <Avatar name={f.l(employeeById(r.pmId)?.name)} seed={r.pmId} size="xs" />
                {f.l(employeeById(r.pmId)?.name)}
              </span>
            )
          },
          {
            id: 'progress',
            header: t('common.progress'),
            value: (r) => r.progress,
            cell: (r) => (
              <div className="flex min-w-[140px] items-center gap-2">
                <ProgressBar
                  value={r.progress}
                  tone={r.health === 'delayed' ? 'danger' : r.health === 'atRisk' ? 'warning' : 'success'}
                  label={t('common.progress')}
                />
                <span className="text-xs tabular-nums text-fg-subtle">{f.percent(r.progress)}</span>
              </div>
            )
          },
          {
            id: 'health',
            header: t('client360.col.health'),
            value: (r) => t(`status.${r.health}`),
            cell: (r) => <StatusBadge status={r.health} />
          },
          {
            id: 'value',
            header: t('client360.col.value'),
            align: 'end',
            value: (r) => r.value,
            cell: (r) => money(r.value)
          },
          {
            id: 'start',
            header: t('client360.col.start'),
            value: (r) => r.startDate.slice(0, 10),
            cell: (r) => <span className="text-fg-muted">{f.date(r.startDate)}</span>
          }
        ]}
      />
    </Card>
  );
}

export function FinanceTab({ data }: { data: Client360 }) {
  const related = useOpenRelated();
  const { t } = useTranslation();
  const f = useFormat();
  const money = useMoney();
  const total = data.invoices.reduce((s, i) => s + i.amount + i.vat, 0);
  const paid = data.invoices.reduce((s, i) => s + i.paid, 0);
  const owed = data.invoices.reduce((s, i) => s + i.balance, 0);
  return (
    <div className="space-y-4">
      <CreditControlCard clientId={data.client.id} clientName={f.l(data.client.name)} />
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: t('client360.invoiced'), value: money(total) },
          { label: t('client360.received'), value: money(paid), cls: 'text-success' },
          { label: t('client360.outstanding'), value: money(owed), cls: owed > 0 ? 'text-warning' : '' }
        ].map((s) => (
          <Card key={s.label} className="px-4 py-3">
            <p className="text-xs text-fg-subtle">{s.label}</p>
            <p className={cn('mt-0.5 text-lg font-semibold tabular-nums', s.cls)}>{s.value}</p>
          </Card>
        ))}
      </div>
      <Card className="overflow-hidden">
        <RecordTable
          rows={data.invoices}
          exportName="client-invoices"
          rowKey={(r) => r.code}
          onRowClick={(r) => related.invoice(r.code)?.()}
          empty={{ icon: ReceiptIcon, title: t('client360.empty.invoices') }}
          columns={[
            {
              id: 'code',
              header: t('client360.col.invoice'),
              value: (r) => r.code,
              cell: (r) => <span className="font-mono text-xs">{r.code}</span>
            },
            {
              id: 'ms',
              header: t('client360.col.milestone'),
              value: (r) => f.l(r.milestone),
              cell: (r) => f.l(r.milestone)
            },
            {
              id: 'amount',
              header: t('client360.col.amount'),
              align: 'end',
              value: (r) => r.amount,
              cell: (r) => money(r.amount)
            },
            {
              id: 'vat',
              header: t('client360.col.vat', { rate: f.percent(data.client.vat) }),
              align: 'end',
              value: (r) => r.vat,
              cell: (r) => <span className="text-fg-muted">{money(r.vat)}</span>
            },
            {
              id: 'status',
              header: t('client360.col.status'),
              value: (r) => t(`status.${r.status}`),
              cell: (r) => <StatusBadge status={r.status} />
            },
            {
              id: 'due',
              header: t('client360.col.due'),
              value: (r) => r.dueDate.slice(0, 10),
              cell: (r) => (
                <span className={r.status === 'overdue' ? 'text-danger' : 'text-fg-muted'}>{f.date(r.dueDate)}</span>
              )
            }
          ]}
        />
      </Card>
    </div>
  );
}

export function ServiceTab({ data }: { data: Client360 }) {
  const related = useOpenRelated();
  const { t } = useTranslation();
  const f = useFormat();
  const money = useMoney();
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="overflow-hidden lg:col-span-2">
        <CardHeader title={t('client360.tickets')} />
        <RecordTable
          rows={data.tickets}
          exportName="client-tickets"
          rowKey={(r) => r.code}
          onRowClick={(r) => related.ticket(r.code)?.()}
          empty={{ icon: LifeBuoyIcon, title: t('client360.empty.tickets') }}
          columns={[
            {
              id: 'code',
              header: t('client360.col.code'),
              value: (r) => r.code,
              cell: (r) => <span className="font-mono text-xs">{r.code}</span>
            },
            {
              id: 'subject',
              header: t('client360.col.subject'),
              value: (r) => f.l(r.subject),
              cell: (r) => <span className="font-medium">{f.l(r.subject)}</span>
            },
            {
              id: 'priority',
              header: t('client360.col.priority'),
              value: (r) => t(`status.${r.priority}`),
              cell: (r) => <StatusBadge status={r.priority} />
            },
            {
              id: 'status',
              header: t('client360.col.status'),
              value: (r) => t(`status.${r.status}`),
              cell: (r) => <StatusBadge status={r.status} />
            },
            {
              id: 'sla',
              header: t('client360.col.sla'),
              value: (r) => r.slaHours,
              cell: (r) =>
                r.status === 'resolved' ? (
                  <span className="text-fg-subtle">—</span>
                ) : (
                  <span
                    className={cn(
                      'text-xs font-medium tabular-nums',
                      r.slaHours < 0 ? 'text-danger' : r.slaHours < 4 ? 'text-warning' : 'text-success'
                    )}
                  >
                    {r.slaHours < 0
                      ? t('client360.slaBreached', { n: f.number(Math.abs(r.slaHours)) })
                      : t('client360.slaLeft', { n: f.number(r.slaHours) })}
                  </span>
                )
            }
          ]}
        />
      </Card>
      <Card className="self-start">
        <CardHeader title={t('client360.amcContract')} icon={<ShieldCheckIcon className="size-4 text-cyan-500" />} />
        {data.amc ? (
          <div className="space-y-3 px-5 pb-5 text-[13px]">
            <div className="flex items-center justify-between">
              {related.amc(data.amc.code) ? (
                <button
                  type="button"
                  onClick={related.amc(data.amc.code)}
                  className="font-mono text-xs text-accent hover:underline"
                >
                  {data.amc.code}
                </button>
              ) : (
                <span className="font-mono text-xs">{data.amc.code}</span>
              )}
              <StatusBadge status={data.amc.status} />
            </div>
            <div>
              <p className="text-xs text-fg-subtle">{t('client360.coverage')}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {data.amc.coverage.map((s) => (
                  <Badge key={s}>{f.l(systemById[s].label)}</Badge>
                ))}
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-fg-subtle">{t('client360.visits')}</span>
                <span className="tabular-nums">
                  {f.number(data.amc.visitsDone)} / {f.number(data.amc.visitsPerYear)}
                </span>
              </div>
              <ProgressBar
                className="mt-1"
                value={(data.amc.visitsDone / data.amc.visitsPerYear) * 100}
                label={t('client360.visits')}
              />
            </div>
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt className="text-xs text-fg-subtle">{t('client360.nextVisit')}</dt>
                <dd className="font-medium">{f.date(data.amc.nextVisit)}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('client360.renewal')}</dt>
                <dd className="font-medium">{f.date(data.amc.endDate)}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('client360.annualValue')}</dt>
                <dd className="font-medium tabular-nums">{money(data.amc.value)}</dd>
              </div>
            </dl>
          </div>
        ) : (
          <EmptyState
            icon={ShieldCheckIcon}
            title={t('client360.empty.amc')}
            description={t('client360.empty.amcBody')}
            className="py-8"
          />
        )}
      </Card>
    </div>
  );
}

export function DocumentsTab({ data }: { data: Client360 }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <Card className="overflow-hidden">
      <RecordTable
        rows={data.documents}
        exportName="client-documents"
        rowKey={(r) => r.id}
        empty={{ icon: FolderOpenIcon, title: t('client360.empty.documents') }}
        columns={[
          {
            id: 'name',
            header: t('client360.col.file'),
            value: (r) => r.name,
            cell: (r) => (
              <span className="flex items-center gap-2 font-medium">
                <FileTextIcon className="size-4 text-fg-subtle" />
                {r.name}
              </span>
            )
          },
          {
            id: 'kind',
            header: t('client360.col.kind'),
            value: (r) => f.l(r.kind),
            cell: (r) => <Badge>{f.l(r.kind)}</Badge>
          },
          {
            id: 'ver',
            header: t('client360.col.version'),
            value: (r) => r.version,
            cell: (r) => <span className="tabular-nums">v{f.number(r.version)}</span>
          },
          {
            id: 'size',
            header: t('client360.col.size'),
            value: (r) => r.size,
            cell: (r) => <span className="text-fg-muted">{r.size}</span>
          },
          {
            id: 'by',
            header: t('client360.col.uploadedBy'),
            value: (r) => f.l(employeeById(r.uploadedBy)?.name),
            cell: (r) => f.l(employeeById(r.uploadedBy)?.name)
          },
          {
            id: 'date',
            header: t('client360.col.date'),
            value: (r) => r.date.slice(0, 10),
            cell: (r) => <span className="text-fg-muted">{f.date(r.date)}</span>
          },
          {
            id: 'dl',
            header: '',
            align: 'end',
            // Only an uploaded file can be downloaded; listed records without a stored file show no button.
            cell: (r) =>
              r.url ? (
                <a
                  href={r.url}
                  download={r.name}
                  aria-label={t('common.download')}
                  className="inline-flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg"
                >
                  <DownloadIcon className="size-3.5" />
                </a>
              ) : null
          }
        ]}
      />
    </Card>
  );
}
