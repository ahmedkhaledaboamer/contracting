import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../../lib/table';
import { RefreshCwIcon, PlusIcon, FileCheckIcon } from 'lucide-react';
import type { EmployeeDocument } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useEmployeeDocs } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useEmployeeById } from '../../../../hooks/useLookups';
import { DOCUMENT_KINDS } from '../../schemas';
import { documentExpiryAlerts } from '../../complianceEngine';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { DocumentDialog } from '../../components/HrForms';
import { useHrWrite, byId, expiryState, daysTo } from './shared';
import { DocumentFileLink } from './DocumentList';

export function DocumentsHrPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<EmployeeDocument>();
  const { data, isLoading, isError, refetch } = useEmployeeDocs();
  const canSave = useHrWrite()('saveDocument');
  const [adding, setAdding] = useState(false);
  const [renewing, setRenewing] = useState<EmployeeDocument | null>(null);
  const rows = data ?? [];
  const alerts = documentExpiryAlerts(rows, new Date());
  const employeeById = useEmployeeById();
  const { record: viewing, open, close } = useOpenRecord(data, byId);
  const holder = (id: string) => f.l(employeeById(id)?.name) || id;
  const count = (s: string) => f.number(rows.filter((d) => d.expiry && expiryState(d.expiry) === s).length);

  const columns = useMemo<ColumnDef<EmployeeDocument>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.label(
        'kind',
        t('hr.doc.kind'),
        (r) => r.kind,
        (r) => t(`hr.doc.${r.kind}`)
      ),
      k.code(t('hr.doc.number'), (r) => r.number),
      k.date('expiry', t('hr.doc.expiry'), (r) => r.expiry),
      k.status('state', t('finance.inv.status'), (r) => (r.expiry ? expiryState(r.expiry) : 'valid')),
      {
        id: 'file',
        header: t('hr.docs.file'),
        accessorFn: (r) => r.file?.name ?? '',
        enableSorting: false,
        meta: { label: t('hr.docs.file') },
        cell: ({ row }) => <DocumentFileLink doc={row.original} />
      },
      k.actions((r) => (
        <Button
          size="xs"
          variant="ghost"
          icon={<RefreshCwIcon />}
          disabledReason={canSave ? undefined : t('hr.onlyHrManager')}
          onClick={() => setRenewing(r)}
        >
          {t('hr.docs.renew')}
        </Button>
      ))
    ],

    [k, t, canSave]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.doc.title')}
        description={t('hr.doc.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            disabledReason={canSave ? undefined : t('hr.onlyHrManager')}
            onClick={() => setAdding(true)}
          >
            {t('hr.docs.add')}
          </Button>
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.expired'), value: count('expired') },
          { label: t('status.expiring'), value: count('expiring') },
          { label: t('status.valid'), value: count('valid') },
          { label: t('hr.doc.alert30'), value: f.number(alerts.filter((alert) => alert.days === 30).length) },
          { label: t('hr.doc.alert15'), value: f.number(alerts.filter((alert) => alert.days === 15).length) },
          { label: t('hr.doc.alert7'), value: f.number(alerts.filter((alert) => alert.days === 7).length) }
        ]}
      />

      <DataTable<EmployeeDocument>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        importEntity="employeeDocuments"
        exportName="employee-documents"
        exportTitle={t('hr.doc.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        onRowClick={open}
        initialSorting={[{ id: 'expiry', desc: false }]}
        filters={[
          {
            columnId: 'kind',
            label: t('hr.doc.kind'),
            options: DOCUMENT_KINDS.map((v) => ({ value: v, label: t(`hr.doc.${v}`) }))
          },
          {
            columnId: 'state',
            label: t('finance.inv.status'),
            options: ['valid', 'expiring', 'expired'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={FileCheckIcon} title={t('hr.doc.emptyTitle')} />}
      />
      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${t(`hr.doc.${viewing.kind}`)} · ${holder(viewing.employeeId)}` : ''}
        subtitle={viewing?.expiry && <StatusBadge status={expiryState(viewing.expiry)} />}
        fields={
          viewing
            ? [
                { label: t('hr.col.employee'), value: holder(viewing.employeeId) },
                { label: t('hr.doc.kind'), value: t(`hr.doc.${viewing.kind}`) },
                { label: t('hr.doc.number'), value: viewing.number },
                { label: t('hr.doc.expiry'), value: viewing.expiry ? f.date(viewing.expiry) : '—' },
                {
                  label: t('hr.details.daysLeft'),
                  value: viewing.expiry ? f.number(daysTo(viewing.expiry)) : undefined
                },
                { label: t('hr.details.renewedOn'), value: viewing.updatedAt ? f.date(viewing.updatedAt) : undefined },
                { label: t('hr.docs.file'), value: <DocumentFileLink doc={viewing} />, full: true }
              ]
            : []
        }
        links={
          viewing
            ? [
                {
                  label: holder(viewing.employeeId),
                  to: `/hr/employees/${encodeURIComponent(viewing.employeeId)}?tab=documents`
                }
              ]
            : []
        }
        actions={
          viewing && (
            <Button
              size="sm"
              icon={<RefreshCwIcon />}
              disabledReason={canSave ? undefined : t('hr.onlyHrManager')}
              onClick={() => {
                setRenewing(viewing);
                close();
              }}
            >
              {t('hr.docs.renew')}
            </Button>
          )
        }
      />
      <DocumentDialog
        open={adding || renewing !== null}
        document={renewing}
        onClose={() => {
          setAdding(false);
          setRenewing(null);
        }}
      />
    </div>
  );
}
