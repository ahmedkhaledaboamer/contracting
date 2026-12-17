import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDownIcon, PackagePlusIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import type { BoqItem, SystemId } from '../../../types/domain';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { cn } from '../../../lib/cn';
import type { SystemTotals } from '../hooks/useBoq';
import { AmountInput } from '../../../components/ui/AmountInput';
import { PercentInput, QuantityInput } from '../../../components/ui/NumberInput';
import { boqMarginSchema, boqQuantitySchema } from '../schemas';
import { useCatalogList } from '../../../hooks/useLookups';

const cellInput =
  'h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-[13px] text-fg outline-none transition-colors hover:border-line focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/15 disabled:hover:border-transparent';

interface BoqSystemGroupProps {
  system: SystemId;
  items: BoqItem[];
  totals?: SystemTotals;
  editable: boolean;
  showCost: boolean;
  onUpdate: (id: string, patch: Partial<BoqItem>) => void;
  onRemove: (item: BoqItem) => void;
  onAddFromCatalog: (system: SystemId) => void;
  onAddBlank: (system: SystemId) => void;
}

export function BoqSystemGroup({
  system,
  items,
  totals,
  editable,
  showCost,
  onUpdate,
  onRemove,
  onAddFromCatalog,
  onAddBlank
}: BoqSystemGroupProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const [open, setOpen] = useState(true);
  const def = systemById[system];
  const Icon = def.icon;
  const money = (v: number) => f.money(v);
  const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v)));
  const catalog = useCatalogList();
  // The line's own copy of the specification, else the catalog material with the same brand and model.
  const specOf = (item: BoqItem) =>
    item.spec ??
    catalog.find(
      (m) =>
        m.id === item.materialId ||
        (m.brand.toLowerCase() === item.brand.toLowerCase() && m.model.toLowerCase() === item.model.toLowerCase())
    )?.spec;

  // PRE-03: the line's catalog material and the alternatives approved for it, to swap the line to one.
  const productOf = (item: BoqItem) =>
    catalog.find((m) => m.id === item.materialId) ??
    catalog.find(
      (m) => m.brand.toLowerCase() === item.brand.toLowerCase() && m.model.toLowerCase() === item.model.toLowerCase()
    );
  const alternativesOf = (item: BoqItem) =>
    (productOf(item)?.alternatives ?? []).flatMap((a) => catalog.filter((m) => m.id === a.materialId));
  const swapToAlternative = (item: BoqItem, id: string) => {
    const m = catalog.find((p) => p.id === id);
    if (!m) return;
    onUpdate(item.id, {
      name: m.name,
      brand: m.brand,
      model: m.model,
      unitCost: m.unitCost || item.unitCost,
      materialId: m.id,
      spec: m.spec,
      sku: m.sku
    });
  };

  return (
    <section
      className="overflow-hidden rounded-xl border border-line bg-surface shadow-card"
      aria-label={f.l(def.label)}
    >
      <header className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
        >
          <span
            className="flex size-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: `${def.color}1a`, color: def.color }}
          >
            <Icon className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{f.l(def.label)}</span>
            <span className="block text-xs text-fg-subtle">{t('boq.lines', { n: f.number(items.length) })}</span>
          </span>
          <ChevronDownIcon
            className={cn(
              'size-4 text-fg-subtle transition-transform duration-200',
              !open && '-rotate-90 rtl:rotate-90'
            )}
          />
        </button>
        <div className="hidden text-end sm:block">
          <p className="text-[11px] text-fg-subtle">{showCost ? t('boq.costSell') : t('boq.col.total')}</p>
          <p className="text-[13px] tabular-nums">
            {showCost && (
              <>
                <span className="text-fg-muted">{f.money(totals?.cost ?? 0, { compact: true })}</span>
                <span className="mx-1 text-fg-subtle">/</span>
              </>
            )}
            <span className="font-semibold">{f.money(totals?.sell ?? 0, { compact: true })}</span>
          </p>
        </div>
      </header>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="overflow-x-auto border-t border-line">
              <table className="w-full min-w-[1100px] text-[13px]">
                <thead>
                  <tr className="bg-surface-2/60 text-xs text-fg-subtle">
                    <th className="w-8 px-3 py-2 text-start font-medium">#</th>
                    <th className="min-w-[220px] px-1 py-2 text-start font-medium">{t('boq.col.item')}</th>
                    <th className="w-28 px-1 py-2 text-start font-medium">{t('boq.col.brand')}</th>
                    <th className="w-36 px-1 py-2 text-start font-medium">{t('boq.col.model')}</th>
                    <th className="w-20 px-1 py-2 text-end font-medium">{t('boq.col.qty')}</th>
                    {showCost && <th className="w-28 px-1 py-2 text-end font-medium">{t('boq.col.unitCost')}</th>}
                    {showCost && <th className="w-20 px-1 py-2 text-end font-medium">{t('boq.col.margin')}</th>}
                    <th className="w-28 px-2 py-2 text-end font-medium">{t('boq.col.unitPrice')}</th>
                    <th className="w-32 px-2 py-2 text-end font-medium">{t('boq.col.total')}</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const unitPrice = item.unitCost * (1 + item.margin / 100);
                    return (
                      <tr key={item.id} className="group border-t border-line">
                        <td className="px-3 text-xs text-fg-subtle tabular-nums">{f.number(idx + 1)}</td>
                        <td className="px-1 py-1">
                          <input
                            aria-label={t('boq.col.item')}
                            disabled={!editable}
                            className={cellInput}
                            value={f.l(item.name)}
                            onChange={(e) =>
                              onUpdate(item.id, { name: { ...item.name, [f.isRtl ? 'ar' : 'en']: e.target.value } })
                            }
                          />
                          {specOf(item) && (
                            <p className="line-clamp-2 px-2 pb-1 text-[11px] text-fg-subtle" title={specOf(item)}>
                              {specOf(item)}
                            </p>
                          )}
                          {(item.sku ?? productOf(item)?.sku) && (
                            <p className="px-2 pb-1 font-mono text-[11px] text-fg-subtle">
                              {item.sku ?? productOf(item)?.sku}
                            </p>
                          )}
                          {editable && alternativesOf(item).length > 0 && (
                            <select
                              aria-label={t('itemMaster.alt.pick')}
                              className="mx-2 mb-1 h-7 rounded-md border border-line bg-surface px-1 text-[11px] text-fg-muted"
                              value=""
                              onChange={(e) => swapToAlternative(item, e.target.value)}
                            >
                              <option value="">
                                {t('itemMaster.alt.pickCount', { count: alternativesOf(item).length })}
                              </option>
                              {alternativesOf(item).map((m) => (
                                <option key={m.id} value={m.id}>
                                  {`${f.l(m.name)} · ${m.brand} ${m.model}`}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="px-1 py-1">
                          <input
                            aria-label={t('boq.col.brand')}
                            disabled={!editable}
                            className={cellInput}
                            value={item.brand}
                            onChange={(e) => onUpdate(item.id, { brand: e.target.value })}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <input
                            aria-label={t('boq.col.model')}
                            dir="ltr"
                            disabled={!editable}
                            className={cn(cellInput, 'font-mono text-xs')}
                            value={item.model}
                            onChange={(e) => onUpdate(item.id, { model: e.target.value })}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <QuantityInput
                            bare
                            aria-label={t('boq.col.qty')}
                            min={0}
                            max={999999}
                            step={1}
                            disabled={!editable}
                            className={cn(cellInput, 'text-end tabular-nums')}
                            value={String(item.qty)}
                            onChange={(value) => {
                              const parsed = boqQuantitySchema.safeParse(value);
                              if (parsed.success) onUpdate(item.id, { qty: parsed.data });
                            }}
                          />
                        </td>
                        {showCost && (
                          <td className="px-1 py-1">
                            <AmountInput
                              bare
                              aria-label={t('boq.col.unitCost')}
                              disabled={!editable}
                              className={cn(cellInput, 'text-end tabular-nums')}
                              value={String(item.unitCost)}
                              onChange={(v) => onUpdate(item.id, { unitCost: num(v) })}
                            />
                          </td>
                        )}
                        {showCost && (
                          <td className="px-1 py-1">
                            <PercentInput
                              bare
                              aria-label={t('boq.col.margin')}
                              min={0}
                              max={200}
                              step={0.1}
                              disabled={!editable}
                              className={cn(cellInput, 'text-end tabular-nums', item.margin < 15 && 'text-danger')}
                              value={String(item.margin)}
                              onChange={(value) => {
                                const parsed = boqMarginSchema.safeParse(value);
                                if (parsed.success) onUpdate(item.id, { margin: parsed.data });
                              }}
                            />
                          </td>
                        )}
                        <td className="px-2 text-end text-fg-muted tabular-nums">
                          {f.money(unitPrice, { decimals: 2 })}
                        </td>
                        <td className="px-2 text-end font-semibold tabular-nums">{money(unitPrice * item.qty)}</td>
                        <td className="px-1 text-center">
                          {editable && (
                            <button
                              type="button"
                              aria-label={t('boq.removeLine')}
                              onClick={() => onRemove(item)}
                              className="rounded-md p-1.5 text-fg-subtle opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger focus:opacity-100 group-hover:opacity-100"
                            >
                              <Trash2Icon className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {items.length === 0 && (
                    <tr className="border-t border-line">
                      <td colSpan={10} className="px-4 py-6 text-center text-[13px] text-fg-subtle">
                        {t('boq.emptySystem')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-3 py-1.5 text-[11px] text-fg-subtle">{t('boq.roundingNote')}</p>
            {editable && (
              <div className="flex items-center gap-2 border-t border-line bg-surface-2/30 px-3 py-2">
                <Button size="xs" variant="ghost" icon={<PackagePlusIcon />} onClick={() => onAddFromCatalog(system)}>
                  {t('boq.addFromCatalog')}
                </Button>
                <Button size="xs" variant="ghost" icon={<PlusIcon />} onClick={() => onAddBlank(system)}>
                  {t('boq.addCustom')}
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
