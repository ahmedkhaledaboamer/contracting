/**
 * Supplier delays report (proposal p.13): every approved purchase order against its promised date (ETA), and each
 * supplier's on-time record. Delivered orders use the same history as the predictive signals
 * (`deliveryHistory` in src/features/ai/predictions.ts), so the report and the AI risk agree: an order is late from
 * one full day after its ETA.
 */
import type { GoodsReceipt, PurchaseOrder } from '../../types/operations';
import { deliveryHistory } from '../ai/predictions';

const DAY = 86_400_000;
const LATE_FROM_DAYS = 1;

/** onTime / late: delivered. open: not fully delivered, ETA not passed. openLate: not delivered and past its ETA. */
export type PoDelayStatus = 'onTime' | 'late' | 'open' | 'openLate';

export interface PoDelayRow {
  poId: string;
  code: string;
  supplierId: string;
  projectId: string;
  expected: string;
  /** Last receipt (store or direct-to-site); empty while not fully delivered. */
  received?: string;
  /** Delivered: received − expected. Open: days past the ETA so far (0 when not due yet). */
  daysLate: number;
  status: PoDelayStatus;
  total: number;
}

export function poDelayRows(orders: PurchaseOrder[], receipts: GoodsReceipt[], now: Date): PoDelayRow[] {
  const delivered = new Map(
    deliveryHistory({ purchaseOrders: orders, goodsReceipts: receipts }).map((d) => [d.po.id, d])
  );
  return (
    orders
      // An order imported from the old system has no delivery dates here.
      .filter((po) => po.status === 'approved' && !po.migrated)
      .map((po) => {
        const base = {
          poId: po.id,
          code: po.code,
          supplierId: po.supplierId,
          projectId: po.projectId,
          expected: po.eta,
          total: po.total
        };
        const record = delivered.get(po.id);
        if (record) {
          return {
            ...base,
            received: record.receivedAt,
            daysLate: Math.max(0, record.daysLate),
            status: record.late ? 'late' : 'onTime'
          } satisfies PoDelayRow;
        }
        const overdue = Math.floor((now.getTime() - new Date(po.eta).getTime()) / DAY);
        return {
          ...base,
          daysLate: Math.max(0, overdue),
          status: overdue >= LATE_FROM_DAYS ? 'openLate' : 'open'
        } satisfies PoDelayRow;
      })
  );
}

export interface SupplierDelaySummary {
  supplierId: string;
  orders: number;
  delivered: number;
  onTime: number;
  late: number;
  /** On-time share of delivered orders, 0–100; null before the first delivery. */
  onTimePct: number | null;
  /** Average days late over the late deliveries. */
  averageDaysLate: number;
  openLate: number;
  /** Projects waiting on a late delivery or an overdue open order. */
  affectedProjects: string[];
}

export function supplierDelaySummaries(rows: PoDelayRow[]): SupplierDelaySummary[] {
  const bySupplier = new Map<string, PoDelayRow[]>();
  rows.forEach((row) => bySupplier.set(row.supplierId, [...(bySupplier.get(row.supplierId) ?? []), row]));
  return [...bySupplier.entries()].map(([supplierId, own]) => {
    const late = own.filter((r) => r.status === 'late');
    const onTime = own.filter((r) => r.status === 'onTime').length;
    const delivered = late.length + onTime;
    const affected = own.filter((r) => r.status === 'late' || r.status === 'openLate').map((r) => r.projectId);
    return {
      supplierId,
      orders: own.length,
      delivered,
      onTime,
      late: late.length,
      onTimePct: delivered ? (onTime / delivered) * 100 : null,
      averageDaysLate: late.length ? Math.round(late.reduce((s, r) => s + r.daysLate, 0) / late.length) : 0,
      openLate: own.filter((r) => r.status === 'openLate').length,
      affectedProjects: [...new Set(affected)]
    };
  });
}
