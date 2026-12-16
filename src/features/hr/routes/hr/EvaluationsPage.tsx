import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { TargetIcon } from 'lucide-react';
import type { Evaluation } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { Dialog } from '../../../../components/ui/Dialog';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { Field } from '../../../../components/ui/Input';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { PercentInput } from '../../../../components/ui/NumberInput';
import { useEvaluations } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { hrRepository } from '../../repository';
import { useEmployeeName } from '../../../../hooks/useLookups';
import { evaluationScoreSchema } from '../../schemas';
import { errorText } from '../../../../lib/api/errorText';
import { RecordDetails, type RecordField } from '../../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useHrWrite, byId, employeeLink } from './shared';

export function EvaluationsPage() {
  const name = useEmployeeName();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<Evaluation>();
  const { data, isLoading, isError, refetch } = useEvaluations();
  const finish = useCommand(hrRepository.completeEvaluation);
  const canReview = useHrWrite()('completeEvaluation');
  const [editing, setEditing] = useState<Evaluation | null>(null);
  const [scores, setScores] = useState<number[]>([]);
  const rows = data ?? [];
  const done = rows.filter((e) => e.status === 'completed');
  const { record: viewing, open, close } = useOpenRecord(data, byId);

  const columns = useMemo<ColumnDef<Evaluation>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.text('cycle', t('hr.ev.cycle'), (r) => r.cycle),
      ...[0, 1, 2, 3].map((i) => k.number(`kpi${i}`, t(`hr.ev.k${i}`), (r) => r.kpis[i].score)),
      k.number('rating', t('hr.ev.rating'), (r) => Math.round(r.rating * 10) / 10),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions((r) =>
        r.status === 'pending' ? (
          <Button
            size="xs"
            disabledReason={canReview ? undefined : t('hr.onlyHrManager')}
            onClick={() => {
              setScores(r.kpis.map((x) => x.score));
              setEditing(r);
            }}
          >
            {t('hr.ev.review')}
          </Button>
        ) : null
      )
    ],

    [k, t, canReview]
  );

  return (
    <div className={page}>
      <PageHeader title={t('hr.ev.title')} description={t('hr.ev.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('hr.ev.avg'),
            value: `★ ${f.number(done.length ? done.reduce((s, e) => s + e.rating, 0) / done.length : 0, { maximumFractionDigits: 1 })}`
          },
          { label: t('status.completed'), value: f.number(done.length) },
          { label: t('status.pending'), value: f.number(rows.length - done.length) },
          { label: t('hr.ev.top'), value: f.number(done.filter((e) => e.rating >= 4.25).length) }
        ]}
      />

      <DataTable<Evaluation>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        importEntity="evaluations"
        exportName="evaluations"
        exportTitle={t('hr.ev.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        onRowClick={open}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['pending', 'completed'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={TargetIcon} title={t('hr.ev.emptyTitle')} />}
      />

      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${name(viewing.employeeId, f.l) || viewing.employeeId} · ${viewing.cycle}` : ''}
        subtitle={viewing && <StatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                { label: t('hr.ev.cycle'), value: viewing.cycle },
                {
                  label: t('hr.ev.rating'),
                  value: `★ ${f.number(viewing.rating, { maximumFractionDigits: 1 })}`
                },
                ...viewing.kpis.map((kpi): RecordField => ({ label: f.l(kpi.name), value: f.number(kpi.score) }))
              ]
            : []
        }
        links={viewing ? [employeeLink(viewing.employeeId, name(viewing.employeeId, f.l) || viewing.employeeId)] : []}
        actions={
          viewing?.status === 'pending' && (
            <Button
              size="sm"
              variant="primary"
              disabledReason={canReview ? undefined : t('hr.onlyHrManager')}
              onClick={() => {
                setScores(viewing.kpis.map((x) => x.score));
                setEditing(viewing);
                close();
              }}
            >
              {t('hr.ev.review')}
            </Button>
          )
        }
      />

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('hr.ev.review')}
        description={editing ? name(editing.employeeId, f.l) : undefined}
        footer={
          <Button
            size="sm"
            variant="primary"
            loading={finish.isPending}
            onClick={() =>
              editing &&
              finish.mutate(
                { id: editing.id, scores },
                {
                  onSuccess: () => {
                    toast.success(t('common.updated'));
                    setEditing(null);
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('common.save')}
          </Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {editing?.kpis.map((kpi, i) => (
            <Field key={kpi.name.en} label={f.l(kpi.name)} htmlFor={`kpi-${i}`}>
              <PercentInput
                id={`kpi-${i}`}
                min={0}
                max={100}
                step={1}
                value={String(scores[i] ?? 0)}
                onChange={(value) => {
                  const parsed = evaluationScoreSchema.safeParse(value);
                  if (parsed.success) setScores((s) => s.map((v, x) => (x === i ? parsed.data : v)));
                }}
              />
            </Field>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
