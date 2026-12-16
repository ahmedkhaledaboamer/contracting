import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalculatorIcon, PencilIcon, TrendingUpIcon, PlayIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { DepreciationRun, FixedAssetRow } from '../../../types/fixedAssets';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { accountingRepository } from '../repository';
import { fixedAssetSchema } from '../schemas';
import { useCanPost, useFixedAssets, usePeriods } from '../api';
import { BooksGuard } from '../components/BooksShared';
import { useAed, useAedColumn } from '../components/booksFormat';
import { AssetChangeDialog, AssetControls } from '../components/AssetChanges';
import { DisposeAssetDialog, NewFixedAssetDialog } from '../components/FixedAssetForms';
import { useNavigate } from '@tanstack/react-router';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../components/ui/RecordDetails';

const assetId = (r: FixedAssetRow) => r.assetId;
const assetCode = (r: FixedAssetRow) => [r.code];

/**
 * Accounting › Fixed assets & depreciation. The company assets from HR, carried at cost and depreciated
 * straight-line. The Accountant runs the month (one posted entry, Dr depreciation / Cr accumulated depreciation);
 * the CEO and GM view.
 */
export function FixedAssetsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const aedColumn = useAedColumn();
  const k = useColumnKit<FixedAssetRow>();
  const runK = useColumnKit<DepreciationRun>();
  const canPost = useCanPost();
  const { data, isLoading, isError, refetch } = useFixedAssets();
  const periods = usePeriods();
  const run = useCommand(accountingRepository.runDepreciation);
  const save = useCommand(accountingRepository.setFixedAsset);
  const [editing, setEditing] = useState<FixedAssetRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<FixedAssetRow | null>(null);
  const [disposing, setDisposing] = useState<FixedAssetRow | null>(null);
  const runs = useMemo(() => data?.runs ?? [], [data]);
  const assets = useMemo(() => data?.assets ?? [], [data]);
  const navigate = useNavigate();
  // `?open=<asset id or code>` opens the asset.
  const details = useOpenRecord(data?.assets, assetId, { keys: assetCode });
  const a = details.record;
  const assetActions = (r: FixedAssetRow) =>
    !canPost || r.disposed ? null : (
      <>
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('fixedAssets.edit', { code: r.code })}
          onClick={() => setEditing(r)}
        >
          <PencilIcon />
        </Button>
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('fixedAssets.change.title', { code: r.code })}
          onClick={() => setChanging(r)}
        >
          <TrendingUpIcon />
        </Button>
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('finForms.dispose.title', { code: r.code })}
          onClick={() => setDisposing(r)}
        >
          <Trash2Icon />
        </Button>
      </>
    );
  const open = (periods.data ?? []).filter((p) => !p.closed);
  const firstDue = open.find((p) => !runs.some((r) => r.month === p.id))?.id ?? open[0]?.id ?? '';
  const [picked, setPicked] = useState('');
  const month = picked || firstDue;
  const total = (key: 'cost' | 'accumulated' | 'bookValue' | 'monthlyCharge') =>
    assets
      .filter((a) => !a.disposed)
      .reduce((s, a) => s + (key === 'monthlyCharge' && a.fullyDepreciated ? 0 : a[key]), 0);

  const columns = useMemo<ColumnDef<FixedAssetRow>[]>(
    () => [
      k.code(t('fixedAssets.col.code'), (r) => r.code),
      k.text('name', t('fixedAssets.col.name'), (r) => r.name, true),
      k.label(
        'kind',
        t('fixedAssets.col.kind'),
        (r) => r.kind,
        (r) => t(`finForms.asset.categories.${r.kind}`)
      ),
      k.text('location', t('finForms.asset.location'), (r) => r.location ?? '—', true),
      aedColumn('cost', t('fixedAssets.col.cost'), (r) => r.cost),
      aedColumn('residual', t('fixedAssets.col.residual'), (r) => r.residualValue, true),
      k.number('life', t('fixedAssets.col.life'), (r) => r.usefulLifeMonths),
      k.date('start', t('fixedAssets.col.start'), (r) => r.startDate),
      aedColumn('monthly', t('fixedAssets.col.monthly'), (r) => (r.fullyDepreciated ? 0 : r.monthlyCharge), true),
      aedColumn('accumulated', t('fixedAssets.col.accumulated'), (r) => r.accumulated),
      aedColumn('bookValue', t('fixedAssets.col.bookValue'), (r) => r.bookValue),
      k.text('lastMonth', t('fixedAssets.col.lastMonth'), (r) =>
        r.fullyDepreciated ? t('fixedAssets.fully') : (r.lastMonth ?? '—')
      ),
      k.label(
        'state',
        t('finForms.asset.state'),
        (r) => (r.disposed ? 'disposed' : 'inUse'),
        (r) =>
          r.disposal
            ? t('finForms.asset.disposedOn', {
                date: f.date(r.disposal.date),
                result: f.money(r.disposal.gainLoss),
                reason: r.disposal.reason
              })
            : t('finForms.asset.inUse')
      ),
      ...(canPost ? [k.actions(assetActions)] : [])
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, f, aedColumn, canPost]
  );

  const runColumns = useMemo<ColumnDef<DepreciationRun>[]>(
    () => [
      runK.text('month', t('fixedAssets.runs.month'), (r) => r.month, true),
      runK.code(t('fixedAssets.runs.entry'), (r) => r.entryCode, 'entry'),
      runK.date('date', t('fixedAssets.runs.date'), (r) => r.date),
      runK.number('assets', t('fixedAssets.runs.assets'), (r) => r.lines.length),
      runK.money('total', t('fixedAssets.runs.total'), (r) => r.total),
      runK.employee('by', t('fixedAssets.runs.by'), (r) => r.by)
    ],
    [runK, t]
  );

  const doRun = (which: string) =>
    run.mutate(
      { month: which },
      {
        onSuccess: (r) => {
          toast.success(t('fixedAssets.runToast', { month: r.month, code: r.entryCode, amount: aed(r.total) }));
          setPicked('');
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  return (
    <div className={page}>
      <PageHeader
        title={t('fixedAssets.title')}
        description={t('fixedAssets.subtitle')}
        actions={
          canPost ? (
            <>
              <Select
                aria-label={t('fixedAssets.runs.month')}
                value={month}
                className="h-8 w-40 text-[13px]"
                onChange={(e) => setPicked(e.target.value)}
              >
                {(periods.data ?? []).map((p) => (
                  <option key={p.id} value={p.id} disabled={p.closed}>
                    {p.closed ? t('fixedAssets.closedMonth', { month: p.id }) : p.id}
                  </option>
                ))}
              </Select>
              <Button size="sm" icon={<PlusIcon />} onClick={() => setAdding(true)}>
                {t('finForms.asset.new')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<PlayIcon />}
                loading={run.isPending}
                disabledReason={month ? undefined : t('fixedAssets.err.month')}
                onClick={() => doRun(month)}
              >
                {t('fixedAssets.run')}
              </Button>
            </>
          ) : undefined
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('fixedAssets.tiles.cost'), value: f.money(total('cost'), { compact: true }) },
          { label: t('fixedAssets.tiles.accumulated'), value: f.money(total('accumulated'), { compact: true }) },
          { label: t('fixedAssets.tiles.bookValue'), value: f.money(total('bookValue'), { compact: true }) },
          {
            label: t('fixedAssets.tiles.monthly'),
            value: f.money(total('monthlyCharge'), { compact: true }),
            sub: t('fixedAssets.tiles.monthlySub')
          }
        ]}
      />
      <BooksGuard isLoading={isLoading} isError={isError} retry={() => void refetch()}>
        <DataTable<FixedAssetRow>
          data={assets}
          columns={columns}
          getRowId={(r) => r.assetId}
          pinned={['code']}
          importEntity="fixedAssets"
          exportName="fixed-assets"
          exportTitle={t('fixedAssets.title')}
          searchPlaceholder={t('fixedAssets.search')}
          onRowClick={details.open}
          emptyState={<EmptyState icon={CalculatorIcon} title={t('fixedAssets.emptyTitle')} />}
        />
        {data && <AssetControls register={data} runs={doRun} />}
        <Card className="overflow-hidden">
          <CardHeader title={t('fixedAssets.runs.title')} subtitle={t('fixedAssets.runs.subtitle')} />
          <DataTable<DepreciationRun>
            flush
            data={runs}
            columns={runColumns}
            getRowId={(r) => r.id}
            // A run is one posted journal entry: the row opens it.
            onRowClick={(r) => void navigate({ to: '/finance/journal', search: { open: r.entryId } })}
            exportName="depreciation-runs"
            exportTitle={t('fixedAssets.runs.title')}
            emptyState={<EmptyState icon={CalculatorIcon} title={t('fixedAssets.runs.empty')} />}
          />
        </Card>
      </BooksGuard>
      {a && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${a.code} · ${a.name}`}
          subtitle={
            a.disposal
              ? t('finForms.asset.disposedOn', {
                  date: f.date(a.disposal.date),
                  result: f.money(a.disposal.gainLoss),
                  reason: a.disposal.reason
                })
              : t('finForms.asset.inUse')
          }
          fields={[
            { label: t('fixedAssets.col.kind'), value: t(`finForms.asset.categories.${a.kind}`) },
            { label: t('finForms.asset.location'), value: a.location ?? '—' },
            { label: t('fixedAssets.col.cost'), value: aed(a.cost) },
            { label: t('fixedAssets.col.residual'), value: aed(a.residualValue) },
            { label: t('fixedAssets.col.life'), value: f.number(a.usefulLifeMonths) },
            { label: t('fixedAssets.col.start'), value: f.date(a.startDate) },
            { label: t('fixedAssets.col.monthly'), value: aed(a.fullyDepreciated ? 0 : a.monthlyCharge) },
            { label: t('fixedAssets.col.accumulated'), value: aed(a.accumulated) },
            { label: t('fixedAssets.col.bookValue'), value: aed(a.bookValue) },
            {
              label: t('fixedAssets.col.lastMonth'),
              value: a.fullyDepreciated ? t('fixedAssets.fully') : (a.lastMonth ?? '—')
            },
            ...(a.changes ?? []).map((c) => ({
              label: `${t(`fixedAssets.change.kinds.${c.kind}`)} · ${f.date(c.at)}`,
              value: [
                c.kind === 'settings'
                  ? t('fixedAssets.change.settings', {
                      from: `${aed(c.before?.residualValue ?? 0)} / ${c.before?.usefulLifeMonths} / ${c.before?.startDate}`,
                      to: `${aed(c.after?.residualValue ?? 0)} / ${c.after?.usefulLifeMonths} / ${c.after?.startDate}`
                    })
                  : aed(c.amount ?? 0),
                t(`fixedAssets.change.status.${c.status}`),
                c.entryCode,
                c.reason
              ]
                .filter(Boolean)
                .join(' · '),
              full: true
            }))
          ]}
          links={runs
            .filter((r) => r.lines.some((l) => l.assetId === a.assetId))
            .map((r) => ({
              label: `${r.month} · ${r.entryCode}`,
              to: `/finance/journal?open=${encodeURIComponent(r.entryId)}`
            }))}
          actions={assetActions(a)}
        />
      )}
      <AssetChangeDialog asset={changing} onClose={() => setChanging(null)} />
      <NewFixedAssetDialog open={adding} onClose={() => setAdding(false)} />
      <DisposeAssetDialog asset={disposing} onClose={() => setDisposing(null)} />
      <FormDialog
        schema={fixedAssetSchema}
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t('fixedAssets.edit', { code: editing?.code ?? '' })}
        description={t('fixedAssets.editHint')}
        submitLabel={t('common.save')}
        busy={save.isPending}
        serverError={save.error}
        initial={
          editing
            ? {
                residualValue: String(editing.residualValue),
                usefulLifeMonths: String(editing.usefulLifeMonths),
                startDate: editing.startDate
              }
            : undefined
        }
        fields={[
          { name: 'residualValue', label: t('fixedAssets.col.residual'), type: 'amount', required: true },
          { name: 'usefulLifeMonths', label: t('fixedAssets.col.life'), type: 'quantity', required: true },
          { name: 'startDate', label: t('fixedAssets.col.start'), type: 'date', required: true }
        ]}
        onSubmit={(v) =>
          editing &&
          save.mutate(
            { assetId: editing.assetId, cost: editing.cost, ...v },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
