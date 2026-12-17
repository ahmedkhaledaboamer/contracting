import { useCallback, useMemo, useState } from 'react';
import type { BoqItem, CatalogProduct, SystemId } from '../../../types/domain';
import type { BoqDocument } from '../../../data/boq';
import { systems } from '../../../config/systems';
import { useOnChange } from '../../../hooks/useOnChange';
import { priceTotals } from '../../../utils/money';

export type CostKey = 'labor' | 'programming' | 'other';

export interface SystemTotals {
  system: SystemId;
  cost: number;
  sell: number;
  count: number;
}

let uid = 1000;

/** All BOQ editing state & derived totals (materials, services, discount, VAT, margin). */
export function useBoq(doc: BoqDocument | undefined) {
  const [items, setItems] = useState<BoqItem[]>([]);
  const [costs, setCosts] = useState<Record<CostKey, number>>({ labor: 0, programming: 0, other: 0 });
  const [serviceMargin, setServiceMargin] = useState(30);
  const [discount, setDiscount] = useState(0);
  const [extraSystems, setExtraSystems] = useState<SystemId[]>([]);
  const [dirty, setDirty] = useState(false);

  useOnChange(doc, (next) => {
    if (!next) return;
    setItems(next.items);
    setCosts(next.costs);
    setServiceMargin(next.serviceMargin);
    setDiscount(next.discount);
    setDirty(false);
  });

  const touch = () => setDirty(true);

  const updateItem = useCallback((id: string, patch: Partial<BoqItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    setDirty(true);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setDirty(true);
  }, []);

  const addProduct = useCallback((p: CatalogProduct, margin = 25) => {
    uid += 1;
    setItems((prev) => [
      ...prev,
      {
        id: `li-${uid}`,
        system: p.system,
        name: p.name,
        brand: p.brand,
        model: p.model,
        qty: 1,
        unitCost: p.unitCost,
        margin,
        materialId: p.id,
        spec: p.spec
      }
    ]);
    setDirty(true);
  }, []);

  const addBlank = useCallback((system: SystemId) => {
    uid += 1;
    setItems((prev) => [
      ...prev,
      {
        id: `li-${uid}`,
        system,
        name: { en: 'New item', ar: 'بند جديد' },
        brand: '',
        model: '',
        qty: 1,
        unitCost: 0,
        margin: 25
      }
    ]);
    setDirty(true);
  }, []);

  const addSystem = useCallback((system: SystemId) => {
    setExtraSystems((prev) => (prev.includes(system) ? prev : [...prev, system]));
  }, []);

  const groups = useMemo(() => {
    const used = new Set<SystemId>([...items.map((i) => i.system), ...extraSystems]);
    return systems
      .filter((s) => used.has(s.id))
      .map((s) => ({ system: s.id, items: items.filter((i) => i.system === s.id) }));
  }, [items, extraSystems]);

  const totals = useMemo(() => {
    const bySystem: SystemTotals[] = groups.map((g) => ({
      system: g.system,
      count: g.items.length,
      cost: g.items.reduce((s, i) => s + i.qty * i.unitCost, 0),
      sell: g.items.reduce((s, i) => s + i.qty * i.unitCost * (1 + i.margin / 100), 0)
    }));
    const materialsCost = bySystem.reduce((s, x) => s + x.cost, 0);
    const materialsSell = bySystem.reduce((s, x) => s + x.sell, 0);
    const servicesCost = costs.labor + costs.programming + costs.other;
    const servicesSell = servicesCost * (1 + serviceMargin / 100);
    const subtotal = materialsSell + servicesSell;
    // VAT is added on the summary; the net follows the same rounding as the quotation.
    const { discount: discountAmount, net } = priceTotals(subtotal, discount, 0);
    const totalCost = materialsCost + servicesCost;
    const profit = net - totalCost;
    return {
      bySystem,
      materialsCost,
      materialsSell,
      servicesCost,
      servicesSell,
      subtotal,
      discountAmount,
      net,
      totalCost,
      profit,
      margin: net > 0 ? (profit / net) * 100 : 0,
      lineCount: items.length
    };
  }, [groups, costs, serviceMargin, discount, items.length]);

  return {
    items,
    groups,
    totals,
    costs,
    serviceMargin,
    discount,
    dirty,
    setDirty,
    updateItem,
    removeItem,
    addProduct,
    addBlank,
    addSystem,
    setCost: (key: CostKey, value: number) => {
      setCosts((c) => ({ ...c, [key]: value }));
      touch();
    },
    setServiceMargin: (v: number) => {
      setServiceMargin(v);
      touch();
    },
    setDiscount: (v: number) => {
      setDiscount(v);
      touch();
    }
  };
}

export type BoqState = ReturnType<typeof useBoq>;
