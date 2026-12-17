import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useFixedList } from '../../../../hooks/useFixedLists';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { CheckIcon, XIcon, PencilIcon, CoinsIcon, PlusIcon } from 'lucide-react';
import type { PettyCash } from '../../../../types/backoffice';
import { mayCall } from '../../../../lib/accessPolicy';
import { errorText } from '../../../../lib/api/errorText';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { usePetty } from '../../../backoffice/api';
import { useProjects } from '../../../operations/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { financeRepository } from '../../repository';
import { useProjectCode, useEmployeeList } from '../../../../hooks/useLookups';
import { pettyCashSchema } from '../../schemas';
import { PettyTopUpDialog } from '../../../accounting/components/FixedAssetForms';
import { usePendingForm } from '../../../../hooks/usePendingForm';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { byId, byCode } from './shared';

export function PettyCashPage() {
  const projectCode = useProjectCode();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<PettyCash>();
  const { data, isLoading, isError, refetch } = usePetty();
  const projects = useProjects();
  const add = useCommand(financeRepository.addPetty);
  const update = useCommand(financeRepository.updatePetty);
  const decide = useCommand(financeRepository.decidePetty, ({ id, approve }: { id: string; approve: boolean }) => ({
    ids: [id],
    approve
  }));
  const [adding, setAdding] = useState(false);
  const [toppingUp, setToppingUp] = useState(false);
  /** A pending claim being corrected; the same form as a new one. */
  const [editing, setEditing] = useState<PettyCash | null>(null);
  const rows = data ?? [];
  const canApprove = can('finance', 'approve');
  const reason = canApprove ? undefined : t('common.noPermission');
  const editReason = can('finance', 'edit') ? undefined : t('common.noPermission');
  const decided = {
    onSuccess: () => toast.success(t('common.updated')),
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  // Quick New › Petty cash opens the expense form at once.
  usePendingForm('pettyCash', () =>
    can('finance', 'create') ? setAdding(true) : toast.info(t('common.noPermission'))
  );
  const formOpen = adding || editing !== null;
  const closeForm = () => {
    setAdding(false);
    setEditing(null);
  };
  /** Keeps the stored bilingual text when the field was not changed. */
  const keep = (typed: string, before?: { en: string; ar: string }) =>
    before && typed === f.l(before) ? before : { en: typed, ar: typed };
  // Categories from Settings › Fixed lists; an expense keeps a category that was switched off since.
  const expenseCategories = useFixedList('expenseCategories');
  const categoryOptions = expenseCategories
    .filter((c) => c.active || (editing && f.l(c.label) === f.l(editing.category)))
    .map((c) => ({ value: f.l(c.label), label: f.l(c.label) }));
  if (editing && !categoryOptions.some((o) => o.value === f.l(editing.category)))
    categoryOptions.push({ value: f.l(editing.category), label: f.l(editing.category) });
  const categoryOf = (typed: string) =>
    expenseCategories.find((c) => f.l(c.label) === typed)?.label ?? keep(typed, editing?.category);
  const spent = rows.filter((r) => r.status === 'approved').reduce((s, r) => s + r.amount, 0);
  const details = useOpenRecord(data, byId, { keys: byCode });
  /** Nobody approves their own expense claim, nor one they entered for someone else. */
  const decideReason = (r: PettyCash) =>
    reason ??
    (r.employeeId === user.id || r.enteredBy?.includes(user.id) ? t('finance.blocked.ownRequestHint') : undefined);
  const pettyActions = (r: PettyCash) =>
    r.status !== 'pending' ? null : (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          disabledReason={decideReason(r)}
          onClick={() => decide.mutate({ id: r.id, approve: true }, decided)}
        >
          {t('approvals.approve')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          icon={<XIcon />}
          disabledReason={decideReason(r)}
          onClick={() => decide.mutate({ id: r.id, approve: false }, decided)}
        >
          {t('approvals.reject')}
        </Button>
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('finance.petty.editTitle', { code: r.code })}
          disabledReason={editReason}
          onClick={() => setEditing(r)}
        >
          <PencilIcon />
        </Button>
      </>
    );

  const columns = useMemo<ColumnDef<PettyCash>[]>(
    () => [
      k.code(t('finance.petty.code'), (r) => r.code),
      k.date('date', t('finance.pay.date'), (r) => r.date),
      k.employee('employee', t('finance.petty.employee'), (r) => r.employeeId),
      k.text('category', t('finance.petty.category'), (r) => f.l(r.category)),
      k.text('description', t('finance.petty.description'), (r) => f.l(r.description), true),
      k.code(t('projects.col.code'), (r) => projectCode(r.projectId), 'project'),
      k.money('amount', t('finance.pay.amount'), (r) => r.amount),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions(pettyActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, projectCode, reason, editReason]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.petty.title')}
        description={t('finance.petty.subtitle')}
        actions={
          <>
            {mayCall(role, 'accounting', 'topUpPettyCash', false) && (
              <Button size="sm" icon={<CoinsIcon />} onClick={() => setToppingUp(true)}>
                {t('finForms.petty.topUp')}
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabledReason={can('finance', 'create') ? undefined : t('common.noPermission')}
            >
              {t('finance.petty.new')}
            </Button>
          </>
        }
      />
      <PettyTopUpDialog open={toppingUp} onClose={() => setToppingUp(false)} />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('finance.petty.spent'), value: f.money(spent, { compact: true }) },
          { label: t('status.pending'), value: f.number(rows.filter((r) => r.status === 'pending').length) },
          { label: t('status.approved'), value: f.number(rows.filter((r) => r.status === 'approved').length) },
          { label: t('common.total'), value: f.number(rows.length) }
        ]}
      />

      <DataTable<PettyCash>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="petty-cash"
        importEntity="pettyCash"
        exportTitle={t('finance.petty.title')}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('finance.petty.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['pending', 'approved', 'rejected', 'imported'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={CoinsIcon} title={t('finance.petty.emptyTitle')} />}
      />
      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.category)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('finance.pay.date'), value: f.date(details.record.date) },
            {
              label: t('finance.petty.employee'),
              value: f.l(employees.find((e) => e.id === details.record?.employeeId)?.name) || details.record.employeeId
            },
            { label: t('finance.petty.category'), value: f.l(details.record.category) },
            { label: t('finance.pay.amount'), value: f.money(details.record.amount) },
            ...(details.record.receipt
              ? [
                  { label: t('finance.petty.vat'), value: f.money(details.record.vat ?? 0) },
                  {
                    label: t('finance.petty.receiptNo'),
                    value: `${details.record.receipt.no} · ${details.record.receipt.supplier}`
                  },
                  { label: t('finance.petty.receiptTrn'), value: details.record.receipt.trn }
                ]
              : []),
            {
              label: t('projects.col.code'),
              value: details.record.projectId ? projectCode(details.record.projectId) : t('finance.bill.noProject')
            },
            { label: t('finance.petty.description'), value: f.l(details.record.description), full: true },
            ...(details.record.attachment
              ? [
                  {
                    label: t('finance.petty.attachment'),
                    value: (
                      <a
                        href={details.record.attachment.url}
                        download={details.record.attachment.name}
                        className="font-medium text-accent hover:underline"
                      >
                        {details.record.attachment.name}
                      </a>
                    ),
                    full: true
                  }
                ]
              : [])
          ]}
          links={
            details.record.projectId
              ? [
                  {
                    label: projectCode(details.record.projectId),
                    to: `/projects/${encodeURIComponent(details.record.projectId)}`
                  }
                ]
              : []
          }
          actions={pettyActions(details.record)}
        />
      )}

      <FormDialog
        key={editing?.id ?? (adding ? 'new' : 'closed')}
        schema={pettyCashSchema}
        serverError={editing ? update.error : add.error}
        open={formOpen}
        onClose={closeForm}
        title={editing ? t('finance.petty.editTitle', { code: editing.code }) : t('finance.petty.new')}
        submitLabel={editing ? t('common.save') : t('common.add')}
        busy={add.isPending || update.isPending}
        initial={
          editing
            ? {
                employeeId: editing.employeeId,
                amount: String(editing.amount),
                category: f.l(editing.category),
                projectId: editing.projectId ?? '',
                description: f.l(editing.description),
                taxReceipt: editing.receipt ? 'yes' : 'no',
                receiptNo: editing.receipt?.no ?? '',
                receiptTrn: editing.receipt?.trn ?? '',
                receiptSupplier: editing.receipt?.supplier ?? ''
              }
            : { taxReceipt: 'no' }
        }
        fields={[
          {
            name: 'employeeId',
            label: t('finance.petty.employee'),
            type: 'select',
            required: true,
            options: employees.map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          { name: 'amount', label: t('finance.petty.amountAed'), type: 'amount', required: true },
          {
            name: 'category',
            label: t('finance.petty.category'),
            type: 'select',
            required: true,
            options: categoryOptions
          },
          {
            name: 'projectId',
            label: t('projects.pick'),
            type: 'select',
            options: [
              { value: '', label: t('finance.bill.noProject') },
              ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.code }))
            ]
          },
          { name: 'description', label: t('finance.petty.description'), required: true, full: true },
          {
            name: 'taxReceipt',
            label: t('finance.petty.taxReceipt'),
            type: 'select',
            hint: t('finance.petty.taxReceiptHint'),
            full: true,
            options: (['no', 'yes'] as const).map((v) => ({ value: v, label: t(`finance.petty.receiptOptions.${v}`) }))
          },
          ...(['receiptNo', 'receiptSupplier', 'receiptTrn'] as const).map((name) => ({
            name,
            label: t(`finance.petty.${name}`),
            required: true,
            showWhen: (v: Record<string, string | string[]>) => v.taxReceipt === 'yes'
          })),
          {
            name: 'file',
            label: t('finance.petty.attachment'),
            type: 'file',
            accept: '.pdf,image/png,image/jpeg,image/webp',
            hint: editing?.attachment
              ? t('finance.petty.attachmentKept', { name: editing.attachment.name })
              : t('finance.petty.attachmentHint'),
            full: true
          }
        ]}
        onSubmit={(v) => {
          const entry = {
            employeeId: v.employeeId,
            amount: v.amount,
            category: categoryOf(v.category),
            description: keep(v.description, editing?.description),
            projectId: v.projectId || undefined,
            receipt:
              v.taxReceipt === 'yes' ? { no: v.receiptNo, trn: v.receiptTrn, supplier: v.receiptSupplier } : undefined,
            attachment: v.file ? { name: v.file.name, url: v.file.dataUrl } : editing?.attachment
          };
          const after = {
            onSuccess: () => {
              toast.success(editing ? t('finance.petty.updated') : t('common.created'));
              closeForm();
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (editing) update.mutate({ id: editing.id, ...entry }, after);
          else add.mutate(entry, after);
        }}
      />
    </div>
  );
}
