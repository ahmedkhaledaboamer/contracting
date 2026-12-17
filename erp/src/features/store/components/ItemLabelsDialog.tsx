import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { PrinterIcon } from 'lucide-react';
import { inventoryKeys } from '../../../lib/api/queryKeys';
import { useFormat } from '../../../lib/format';
import { printLabels, type LabelFormat } from '../../../lib/printLabels';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import { storeRepository } from '../repository';

const FORMATS: LabelFormat[] = ['both', 'barcode', 'qr'];

/**
 * STR-04: prints barcode / QR labels of the items chosen (all items when none are), one per item or one per serial
 * number in stock, as many copies of each as asked; the browser prints them as 60 × 40 mm stickers.
 */
export function ItemLabelsDialog({
  open,
  itemIds,
  total,
  onClose
}: {
  open: boolean;
  /** The items chosen; empty prints every item. */
  itemIds: string[];
  total: number;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [serials, setSerials] = useState(false);
  const [copies, setCopies] = useState('1');
  const [format, setFormat] = useState<LabelFormat>('both');
  const n = Math.max(1, Math.min(50, Number(copies) || 1));
  const input = { ids: itemIds.join(','), serials, copies: n };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [...inventoryKeys.all, 'labels', input],
    queryFn: ({ signal }) => storeRepository.itemLabels(input, signal),
    enabled: open
  });
  const count = (data ?? []).reduce((s, l) => s + l.copies, 0);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('stk.labels.title')}
      description={t('stk.labels.hint')}
      footer={
        <>
          <Button size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<PrinterIcon />}
            disabled={!data?.length}
            onClick={() => data && printLabels(data, (l) => f.l(l.name), format, i18n.dir() === 'rtl')}
          >
            {t('stk.labels.print')}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px]">
        <p className="text-fg-muted">
          {t('stk.labels.items')}:{' '}
          {itemIds.length ? f.number(itemIds.length) : t('stk.labels.allItems', { n: f.number(total) })}
        </p>
        <Field label={t('stk.labels.format')}>
          <SegmentedControl
            ariaLabel={t('stk.labels.format')}
            value={format}
            onChange={setFormat}
            options={FORMATS.map((v) => ({ value: v, label: t(`stk.labels.formats.${v}`) }))}
          />
        </Field>
        <Field label={t('stk.labels.copies')} htmlFor="label-copies">
          <NumberInput id="label-copies" value={copies} onChange={setCopies} min={1} max={50} className="w-24" />
        </Field>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={serials} onChange={(e) => setSerials(e.target.checked)} />
          <span>
            {t('stk.labels.serials')}
            <span className="block text-xs text-fg-subtle">{t('stk.labels.serialsHint')}</span>
          </span>
        </label>
        {isLoading ? (
          <Skeleton className="h-8 w-40" />
        ) : isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <p className="font-medium">{t('stk.labels.count', { n: f.number(count) })}</p>
        )}
      </div>
    </Dialog>
  );
}
