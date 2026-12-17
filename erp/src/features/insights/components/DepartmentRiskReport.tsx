import { useCallback, useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ShieldAlertIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { DeptId } from '../../../types/domain';
import { departmentById } from '../../../config/departments';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { usePredictions } from '../../ai/api';
import type { PredictionLevel, PredictionSignal } from '../../ai/types';
import { departmentKpiRows, departmentReportRoute, riskDept, type DepartmentKpiRow } from '../departmentRisk';

const levelTone: Record<PredictionLevel, Tone> = { low: 'info', medium: 'warning', high: 'danger' };

interface DeptFigure {
  dept: DeptId;
  score: number;
  metric: { en: string; ar: string };
  value: number;
  format: string;
  trend: number;
}

/**
 * Management view (proposal p.17): one KPI row per department with its open risk signals, then every risk signal
 * with a link to the record behind it. CEO / GM.
 */
export function DepartmentRiskReport({ departments }: { departments: DeptFigure[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const predictions = usePredictions(true);
  const signals = useMemo(() => predictions.data?.signals ?? [], [predictions.data]);
  const figureOf = useMemo(() => new Map(departments.map((d) => [d.dept, d])), [departments]);
  const rows = useMemo(() => departmentKpiRows(departments, signals), [departments, signals]);
  const fmt = useCallback(
    (value: number, format: string) =>
      format === 'percent'
        ? f.percent(value, 1)
        : format === 'money'
          ? f.money(value, { compact: true })
          : t('common.daysValue', { n: f.number(value) }),
    [f, t]
  );

  const k = useColumnKit<DepartmentKpiRow>();
  const columns = useMemo<ColumnDef<DepartmentKpiRow>[]>(
    () => [
      k.text('dept', t('deptPerf.col.dept'), (r) => f.l(departmentById[r.dept]?.label), true),
      k.text('metric', t('deptPerf.col.metric'), (r) => f.l(figureOf.get(r.dept)?.metric)),
      {
        id: 'value',
        accessorFn: (r) => r.value,
        header: t('deptPerf.col.value'),
        meta: { label: t('deptPerf.col.value'), align: 'end' },
        cell: ({ row }) => (
          <span className="font-medium tabular-nums">
            {fmt(row.original.value, figureOf.get(row.original.dept)?.format ?? 'percent')}
          </span>
        )
      },
      k.number('trend', t('deptPerf.col.trend'), (r) => r.trend),
      k.number('score', t('deptPerf.col.score'), (r) => r.score),
      k.number('risks', t('deptPerf.col.risks'), (r) => r.risks),
      {
        id: 'topLevel',
        accessorFn: (r) => r.topLevel ?? '',
        header: t('deptPerf.col.topLevel'),
        meta: {
          label: t('deptPerf.col.topLevel'),
          exportValue: (r) => (r.topLevel ? t(`ai.risks.level.${r.topLevel}`) : '')
        },
        cell: ({ row }) =>
          row.original.topLevel ? (
            <Badge tone={levelTone[row.original.topLevel]} dot>
              {t(`ai.risks.level.${row.original.topLevel}`)}
            </Badge>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      }
    ],
    [k, t, f, figureOf, fmt]
  );

  const ks = useColumnKit<PredictionSignal>();
  const signalColumns = useMemo<ColumnDef<PredictionSignal>[]>(
    () => [
      {
        id: 'subject',
        accessorFn: (r) => r.subject.label,
        header: t('deptPerf.col.subject'),
        meta: { label: t('deptPerf.col.subject') },
        cell: ({ row }) => (
          <Link
            to={row.original.subject.href}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-accent hover:underline"
          >
            {row.original.subject.label}
          </Link>
        )
      },
      ks.label(
        'kind',
        t('deptPerf.col.kind'),
        (r) => r.kind,
        (r) => t(`ai.risks.types.${r.kind}`)
      ),
      ks.label(
        'dept',
        t('deptPerf.col.dept'),
        (r) => riskDept[r.kind],
        (r) => f.l(departmentById[riskDept[r.kind]]?.label)
      ),
      ks.percent('probability', t('deptPerf.col.probability'), (r) => r.probability * 100),
      {
        id: 'level',
        accessorFn: (r) => r.level,
        filterFn: 'equalsString',
        header: t('deptPerf.col.topLevel'),
        meta: { label: t('deptPerf.col.topLevel'), exportValue: (r) => t(`ai.risks.level.${r.level}`) },
        cell: ({ row }) => (
          <Badge tone={levelTone[row.original.level]} dot>
            {t(`ai.risks.level.${row.original.level}`)}
          </Badge>
        )
      },
      ks.label(
        'confidence',
        t('deptPerf.col.confidence'),
        (r) => r.confidence,
        (r) => t(`ai.risks.confidence.${r.confidence}`)
      )
    ],
    [ks, t, f]
  );

  return (
    <>
      <Card>
        <CardHeader title={t('deptPerf.title')} subtitle={t('deptPerf.subtitle')} />
        <DataTable<DepartmentKpiRow>
          flush
          data={rows}
          columns={columns}
          getRowId={(r) => r.dept}
          isLoading={predictions.isLoading}
          isError={predictions.isError}
          onRetry={() => void predictions.refetch()}
          exportName="department-performance"
          exportTitle={t('deptPerf.title')}
          canExport={can('management', 'export')}
          onRowClick={(r) => {
            const href = departmentReportRoute[r.dept];
            if (href) void navigate({ href });
          }}
          pageSize={12}
        />
      </Card>
      <Card>
        <CardHeader title={t('deptPerf.risksTitle')} subtitle={t('ai.risks.disclaimer')} />
        <DataTable<PredictionSignal>
          flush
          data={signals}
          columns={signalColumns}
          getRowId={(r) => r.id}
          isLoading={predictions.isLoading}
          isError={predictions.isError}
          onRetry={() => void predictions.refetch()}
          initialSorting={[{ id: 'probability', desc: true }]}
          exportName="risk-alerts"
          exportTitle={t('deptPerf.risksTitle')}
          canExport={can('management', 'export')}
          filters={[
            {
              columnId: 'kind',
              label: t('deptPerf.col.kind'),
              options: (['projectDelay', 'budgetOverrun', 'stockShortage', 'cashFlowPressure'] as const).map((v) => ({
                value: v,
                label: t(`ai.risks.types.${v}`)
              }))
            },
            {
              columnId: 'level',
              label: t('deptPerf.col.topLevel'),
              options: (['high', 'medium', 'low'] as const).map((v) => ({ value: v, label: t(`ai.risks.level.${v}`) }))
            }
          ]}
          onRowClick={(r) => void navigate({ href: r.subject.href })}
          emptyState={<EmptyState icon={ShieldAlertIcon} title={t('ai.risks.empty')} />}
        />
      </Card>
    </>
  );
}
