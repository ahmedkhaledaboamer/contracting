import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { EyeIcon, LockIcon, PlusIcon, UnlockIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand, useList } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { optionalText, text } from '../../../lib/validation';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import type { DataAccessEntry } from '../../security/dataAccess';
import type { LegalHold } from '../../security/legalHolds';
import { legalHoldKeys, securityRepository } from '../../security/repository';
import { insightsRepository } from '../repository';

const dataAccessKeys = { list: () => ['insights', 'dataAccess'] as const };
const CATEGORIES = ['payslip', 'salary', 'personalDoc', 'bankAccount', 'report', 'document', 'export', 'auditorRead'];
const rowId = (r: { id: string }) => r.id;

/** 08 Event integrity: who viewed or exported sensitive data, kept apart from the changes. */
export function DataAccessTable() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<DataAccessEntry>();
  const employeeById = useEmployeeById();
  const log = useList(dataAccessKeys.list(), insightsRepository.dataAccessLog);
  const who = (id?: string) => (id ? f.l(employeeById(id)?.name) || id : t('insights.audit.system'));
  const columns = useMemo<ColumnDef<DataAccessEntry>[]>(
    () => [
      k.date('at', t('insights.audit.time'), (r) => r.at),
      k.label(
        'actor',
        t('insights.audit.actor'),
        (r) => r.actorId ?? '',
        (r) => who(r.actorId)
      ),
      k.label(
        'category',
        t('insights.dataAccess.category'),
        (r) => r.category,
        (r) => t(`insights.dataAccess.cat.${r.category}`)
      ),
      k.label(
        'kind',
        t('insights.dataAccess.kind'),
        (r) => r.kind,
        (r) => t(`insights.dataAccess.${r.kind}`)
      ),
      k.text('operation', t('insights.dataAccess.operation'), (r) => r.operation, true),
      k.text('period', t('insights.dataAccess.period'), (r) => r.period ?? '')
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, employeeById]
  );
  return (
    <DataTable<DataAccessEntry>
      data={log.data ?? []}
      columns={columns}
      getRowId={rowId}
      isLoading={log.isLoading}
      isError={log.isError}
      onRetry={() => void log.refetch()}
      pageSize={20}
      exportName="data-access-log"
      exportTitle={t('insights.dataAccess.title')}
      searchPlaceholder={t('insights.audit.search')}
      initialSorting={[{ id: 'at', desc: true }]}
      filters={[
        {
          columnId: 'category',
          label: t('insights.dataAccess.category'),
          options: CATEGORIES.map((v) => ({ value: v, label: t(`insights.dataAccess.cat.${v}`) }))
        }
      ]}
      emptyState={<EmptyState icon={EyeIcon} title={t('insights.dataAccess.empty')} />}
    />
  );
}

const holdSchema = z.object({
  kind: z.enum(['record', 'range']),
  module: optionalText(),
  recordId: optionalText(),
  from: optionalText(),
  to: optionalText(),
  reason: text()
});
const releaseSchema = z.object({ reason: text() });

/** 08 Event integrity: legal holds, set and released by the CEO; nothing held is purged or archived. */
export function LegalHoldsPanel() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<LegalHold>();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const holds = useList(legalHoldKeys.all, securityRepository.listLegalHolds);
  const set = useCommand(securityRepository.setLegalHold);
  const release = useCommand(securityRepository.releaseLegalHold);
  const [adding, setAdding] = useState(false);
  const [releasing, setReleasing] = useState<LegalHold | null>(null);
  const blocked = mayCall(role, 'security', 'setLegalHold', false) ? undefined : t('security.hold.onlyCeo');
  const scope = (h: LegalHold) => (h.kind === 'record' ? `${h.module} · ${h.recordId}` : `${h.from} → ${h.to}`);
  const columns = useMemo<ColumnDef<LegalHold>[]>(
    () => [
      k.date('setAt', t('security.hold.setAt'), (r) => r.setAt),
      k.label(
        'kind',
        t('security.hold.kind'),
        (r) => r.kind,
        (r) => t(`security.hold.kind_${r.kind}`)
      ),
      k.text('scope', t('security.hold.scope'), scope, true),
      k.text('reason', t('security.hold.reason'), (r) => r.reason, true),
      k.employee('setBy', t('security.hold.setBy'), (r) => r.setBy),
      {
        id: 'active',
        header: t('security.hold.state'),
        accessorFn: (r) => (r.active ? 'active' : 'released'),
        cell: ({ row }) =>
          row.original.active ? (
            <Badge tone="warning">{t('security.hold.active')}</Badge>
          ) : (
            <Badge tone="neutral">
              {t('security.hold.releasedOn', {
                date: f.date(row.original.releasedAt ?? ''),
                name: f.l(employeeById(row.original.releasedBy ?? '')?.name)
              })}
            </Badge>
          ),
        meta: { label: t('security.hold.state') }
      },
      k.actions((r) =>
        r.active ? (
          <Button
            size="xs"
            variant="ghost"
            icon={<UnlockIcon />}
            disabledReason={blocked}
            onClick={() => setReleasing(r)}
          >
            {t('security.hold.release')}
          </Button>
        ) : null
      )
    ],
    [k, f, t, blocked, employeeById]
  );
  return (
    <>
      <DataTable<LegalHold>
        data={holds.data ?? []}
        columns={columns}
        getRowId={rowId}
        isLoading={holds.isLoading}
        isError={holds.isError}
        onRetry={() => void holds.refetch()}
        pageSize={20}
        exportName="legal-holds"
        exportTitle={t('security.hold.title')}
        searchPlaceholder={t('insights.audit.search')}
        initialSorting={[{ id: 'setAt', desc: true }]}
        toolbar={
          <Button size="sm" icon={<PlusIcon />} disabledReason={blocked} onClick={() => setAdding(true)}>
            {t('security.hold.add')}
          </Button>
        }
        emptyState={<EmptyState icon={LockIcon} title={t('security.hold.empty')} />}
      />
      <FormDialog
        key={adding ? 'hold-open' : 'hold-closed'}
        schema={holdSchema}
        serverError={set.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('security.hold.add')}
        description={t('security.hold.hint')}
        submitLabel={t('security.hold.set')}
        busy={set.isPending}
        initial={{ kind: 'record', module: '', recordId: '', from: '', to: '', reason: '' }}
        fields={[
          {
            name: 'kind',
            label: t('security.hold.kind'),
            type: 'select',
            required: true,
            options: (['record', 'range'] as const).map((v) => ({ value: v, label: t(`security.hold.kind_${v}`) }))
          },
          { name: 'module', label: t('security.hold.module'), hint: t('security.hold.moduleHint') },
          { name: 'recordId', label: t('security.hold.recordId') },
          { name: 'from', label: t('security.hold.from'), type: 'date' },
          { name: 'to', label: t('security.hold.to'), type: 'date' },
          { name: 'reason', label: t('security.hold.reason'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) =>
          set.mutate(
            v.kind === 'record'
              ? { kind: 'record', module: v.module, recordId: v.recordId, reason: v.reason }
              : { kind: 'range', from: v.from, to: v.to, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('security.hold.saved'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={releasing ? `release-${releasing.id}` : 'release-closed'}
        schema={releaseSchema}
        serverError={release.error}
        open={releasing !== null}
        onClose={() => setReleasing(null)}
        title={t('security.hold.release')}
        description={releasing ? scope(releasing) : undefined}
        submitLabel={t('security.hold.release')}
        busy={release.isPending}
        initial={{ reason: '' }}
        fields={[{ name: 'reason', label: t('security.hold.reason'), type: 'textarea', required: true }]}
        onSubmit={(v) =>
          releasing &&
          release.mutate(
            { id: releasing.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('security.hold.released'));
                setReleasing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </>
  );
}
