import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { HistoryIcon } from 'lucide-react';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useClientById, useEmployeeById } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import {
  alertsLogKeys,
  auditLogKeys,
  clientKeys,
  paymentKeys,
  projectKeys,
  ticketKeys
} from '../../../lib/api/queryKeys';
import { useList } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ColumnDef } from '../../../lib/table';
import { useAccountingAudit } from '../../accounting/api';
import { clientsRepository } from '../../clients/repository';
import { financeRepository } from '../../finance/repository';
import { useContracts } from '../../handoff/api';
import { projectsRepository } from '../../projects/repository';
import { serviceRepository } from '../../service/repository';
import type { AuditChange } from '../../security/audit';
import { insightsRepository } from '../repository';

interface AuditRow {
  id: string;
  time: string;
  actorId?: string;
  action: string;
  target: string;
  area: string;
  changes?: AuditChange[];
  reason?: string;
}

const auditId = (r: AuditRow) => r.id;
const SYSTEM = 'system';
const NONE: never[] = [];
const areas = [
  'projects',
  'sales',
  'finance',
  'maintenance',
  'payroll',
  'attendance',
  'leave',
  'employee',
  'procurement',
  'security',
  'settings',
  'ai',
  'dataImport',
  'export'
];

/**
 * Every recorded change across the modules, newest first, with filters by area and by who made it. Used on the
 * Audit log page and in Settings › Audit log; a row opens the entry and links to its record.
 */
export function AuditLogTable() {
  const contracts = useContracts();
  // The same queries as the shared lookups (one request each), kept whole so the table can show loading and errors.
  const projectsQuery = useList(projectKeys.list(), projectsRepository.list);
  const paymentsQuery = useList(paymentKeys.list(), financeRepository.listPayments);
  const ticketsQuery = useList(ticketKeys.list(), serviceRepository.listTickets);
  const clientsQuery = useList(clientKeys.list(), clientsRepository.list);
  const projects = projectsQuery.data ?? NONE;
  const payments = paymentsQuery.data ?? NONE;
  const tickets = ticketsQuery.data ?? NONE;
  const clients = clientsQuery.data ?? NONE;
  const alerts = useList(alertsLogKeys.list(), insightsRepository.alertsLog);
  const audit = useList(auditLogKeys.list(), insightsRepository.listAuditLog);
  const books = useAccountingAudit();
  const sources = [contracts, projectsQuery, paymentsQuery, ticketsQuery, clientsQuery, alerts, audit, books];
  const isLoading = sources.some((q) => q.isLoading);
  const isError = sources.some((q) => q.isError);
  const retry = () => sources.filter((q) => q.isError).forEach((q) => void q.refetch());
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<AuditRow>();
  const rows = useMemo<AuditRow[]>(
    () => [
      ...projects.flatMap((p) =>
        p.events.map((e) => ({
          id: e.id,
          time: e.time,
          actorId: e.actorId,
          action: f.l(e.action),
          target: e.target ?? p.code,
          area: 'projects'
        }))
      ),
      // Signing and link events, including every message the mock sender "sent" to a customer.
      ...(contracts.data ?? []).flatMap((c) =>
        c.events.map((e) => ({
          id: e.id,
          time: e.at,
          actorId: e.by.startsWith('emp-') ? e.by : undefined,
          action: t(`contracts.events.type.${e.type}`) + (e.detail ? ` · ${e.detail}` : ''),
          target: c.code,
          area: 'sales'
        }))
      ),
      ...payments.map((p) => ({
        id: p.id,
        time: p.date,
        actorId: p.by,
        action: t(`insights.audit.${p.direction}`),
        target: p.code,
        area: 'finance'
      })),
      ...tickets.flatMap((x) =>
        x.history.map((h) => ({
          id: h.id,
          time: h.time,
          actorId: h.actorId,
          action: f.l(h.action),
          target: x.code,
          area: 'maintenance'
        }))
      ),
      ...(alerts.data?.duplicateOverrides ?? []).map((d) => ({
        id: `dup-${d.clientId}-${d.at}`,
        time: d.at,
        actorId: d.actorId,
        action: t('insights.audit.duplicateOverride', { reason: d.reason }),
        target: clientById(d.clientId)?.code ?? d.clientId,
        area: 'sales'
      })),
      // Follow-up log of the scheduled reminders; the checks run without a user, so the actor is the system.
      ...(alerts.data?.reminders ?? []).map((r) => ({
        id: `rem-${r.kind}-${r.recordId}-${r.days}`,
        time: r.at,
        actorId: undefined,
        action:
          r.kind === 'installment'
            ? r.days > 0
              ? t('insights.audit.reminder.dueIn', { n: r.days })
              : r.days === 0
                ? t('insights.audit.reminder.dueToday')
                : t('insights.audit.reminder.overdue', { n: -r.days })
            : t(`insights.audit.reminder.${r.kind}`, { n: r.days }),
        target: r.code,
        area: r.kind === 'installment' ? 'finance' : 'maintenance'
      })),
      // SEC-05: every export (table, dashboard, printed document), whoever made it.
      ...(alerts.data?.exports ?? []).map((x, i) => ({
        id: `export-${x.at}-${i}`,
        time: x.at,
        actorId: x.actorId,
        action:
          x.rows === null
            ? t('insights.audit.printed', { name: x.name })
            : t('insights.audit.exported', { name: x.name, format: x.format.toUpperCase(), rows: f.number(x.rows) }),
        target: x.name,
        area: 'export'
      })),
      // SEC-07 / TC-07: calls refused as outside the caller's role or scope (security reviewers only).
      ...(alerts.data?.denied ?? []).map((x, i) => ({
        id: `denied-${x.at}-${i}`,
        time: x.at,
        actorId: x.actorId,
        action: t('insights.audit.denied', { endpoint: x.endpoint, method: x.method }),
        target: x.path,
        area: 'security'
      })),
      // Every change to the books: entries, reversals, periods, accounts, reconciliations and settings.
      ...(books.data ?? []).map((a) => ({
        id: a.id,
        time: a.at,
        actorId: a.actorId,
        action: f.l(a.action),
        target: a.target,
        area: 'finance'
      })),
      ...(audit.data ?? []).map((entry) => ({
        id: entry.id,
        time: entry.at,
        actorId: entry.actorId,
        action: entry.action,
        target: entry.target,
        area: entry.area,
        changes: entry.changes,
        reason: entry.reason
      }))
    ],
    [f, t, contracts.data, projects, payments, tickets, alerts.data, clientById, books.data, audit.data]
  );

  const details = useOpenRecord(contracts.data ? rows : undefined, auditId);
  const recordLinks = useRecordLinks();
  /** The record an audit entry is about, on its own page. */
  const targetLink = (r: AuditRow) => {
    const project = projects.find((x) => x.code === r.target);
    if (project) return { nav: 'projects', to: `/projects/${project.id}` };
    const contract = contracts.data?.find((x) => x.code === r.target);
    if (contract) return { nav: 'contracts', to: `/sales/contracts?open=${contract.id}` };
    const payment = payments.find((x) => x.code === r.target);
    if (payment) return { nav: 'payments', to: `/finance/payments?open=${payment.id}` };
    const ticket = tickets.find((x) => x.code === r.target);
    if (ticket) return { nav: 'tickets', to: `/service/tickets?open=${ticket.id}` };
    const client = clients.find((x) => x.code === r.target);
    if (client) return { nav: 'clients', to: `/clients/${client.id}` };
    return undefined;
  };
  const target = details.record ? targetLink(details.record) : undefined;
  const actorName = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : t('insights.audit.system'));

  const columns = useMemo<ColumnDef<AuditRow>[]>(
    () => [
      k.date('time', t('insights.audit.time'), (r) => r.time),
      k.label(
        'actor',
        t('insights.audit.actor'),
        (r) => r.actorId ?? SYSTEM,
        (r) => (r.actorId ? f.l(employeeById(r.actorId)?.name) || r.actorId : t('insights.audit.system'))
      ),
      k.text('action', t('insights.audit.action'), (r) => r.action, true),
      k.code(t('insights.audit.target'), (r) => r.target, 'target'),
      k.label(
        'area',
        t('insights.audit.area'),
        (r) => r.area,
        (r) => t(`insights.audit.${r.area}`)
      )
    ],
    [k, f, t, employeeById]
  );

  const actorOptions = useMemo(() => {
    const ids = [...new Set(rows.map((r) => r.actorId ?? SYSTEM))];
    return ids
      .map((id) => ({
        value: id,
        label: id === SYSTEM ? t('insights.audit.system') : f.l(employeeById(id)?.name) || id
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, t, f, employeeById]);

  return (
    <>
      <DataTable<AuditRow>
        data={rows}
        columns={columns}
        getRowId={auditId}
        isLoading={isLoading}
        isError={isError}
        onRetry={retry}
        pageSize={20}
        exportName="audit-log"
        exportTitle={t('insights.audit.title')}
        searchPlaceholder={t('insights.audit.search')}
        initialSorting={[{ id: 'time', desc: true }]}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'area',
            label: t('insights.audit.area'),
            options: areas.map((v) => ({ value: v, label: t(`insights.audit.${v}`) }))
          },
          { columnId: 'actor', label: t('insights.audit.actor'), options: actorOptions }
        ]}
        emptyState={<EmptyState icon={HistoryIcon} title={t('insights.audit.emptyTitle')} />}
      />
      {details.record && (
        <RecordDetails
          open
          size="md"
          onClose={details.close}
          title={`${details.record.target} · ${t(`insights.audit.${details.record.area}`)}`}
          subtitle={f.date(details.record.time)}
          fields={[
            { label: t('insights.audit.action'), value: details.record.action, full: true },
            { label: t('insights.audit.actor'), value: actorName(details.record.actorId) },
            { label: t('insights.audit.target'), value: details.record.target },
            { label: t('insights.audit.area'), value: t(`insights.audit.${details.record.area}`) },
            { label: t('insights.audit.time'), value: f.date(details.record.time) },
            ...(details.record.reason
              ? [{ label: t('insights.audit.reason'), value: details.record.reason, full: true }]
              : [])
          ]}
          links={recordLinks(target ? [{ ...target, label: details.record.target }] : [])}
        >
          {details.record.changes && (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-line text-xs text-fg-subtle">
                    <th className="py-1.5 pe-3 text-start font-medium">{t('insights.audit.field')}</th>
                    <th className="py-1.5 pe-3 text-start font-medium">{t('insights.audit.before')}</th>
                    <th className="py-1.5 text-start font-medium">{t('insights.audit.after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {details.record.changes.map((c) => (
                    <tr key={c.field} className="border-b border-line/60 align-top last:border-0">
                      <td className="py-1.5 pe-3 font-mono text-xs text-fg-muted">{c.field}</td>
                      <td className="break-words py-1.5 pe-3 text-fg-muted">{c.from || '—'}</td>
                      <td className="break-words py-1.5 text-fg">{c.to || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </RecordDetails>
      )}
    </>
  );
}
