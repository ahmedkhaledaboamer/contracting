import type { CatalogProduct } from '../types/domain';
import type { SystemId } from '../types/domain';
import type { PaymentMilestone, Quotation, QuotationItem, QuotationStatus } from '../types/records';
import type { BoqDocument } from '../types/boq';
import { defaultPaymentSchedule } from '../config/settingsDefaults';
import { priceTotals, round2 } from './money';

/** Same maths as the BOQ builder, for a saved document. */
export function boqTotals(doc: BoqDocument) {
  const materialsCost = doc.items.reduce((s, i) => s + i.qty * i.unitCost, 0);
  const materialsSell = doc.items.reduce((s, i) => s + i.qty * i.unitCost * (1 + i.margin / 100), 0);
  const servicesCost = doc.costs.labor + doc.costs.programming + doc.costs.other;
  const servicesSell = servicesCost * (1 + doc.serviceMargin / 100);
  const priced = priceTotals(materialsSell + servicesSell, doc.discount, doc.vat);
  const subtotal = materialsSell + servicesSell;
  const net = priced.net;
  const totalCost = materialsCost + servicesCost;
  return {
    materialsCost,
    materialsSell,
    servicesCost,
    servicesSell,
    subtotal,
    net,
    vat: priced.vat,
    total: priced.total,
    totalCost,
    profit: net - totalCost,
    margin: net > 0 ? ((net - totalCost) / net) * 100 : 0
  };
}

/**
 * Carries every BOQ figure into a quotation. The payment schedule comes from Settings › Approvals (the engine passes
 * it); the proposal's 40/40/20 is the default. A quotation has no validity period (SAL-09): it stays open until it is
 * cancelled or replaced.
 */
export function quotationFromBoq(
  doc: BoqDocument,
  id: string,
  code: string,
  status: QuotationStatus,
  version = 1,
  schedule: PaymentMilestone[] = defaultPaymentSchedule,
  /** Where a line's picture, and a missing specification, come from. */
  catalogue: CatalogProduct[] = []
): Quotation {
  const totals = boqTotals(doc);
  const bySystem = new Map<SystemId, number>();
  doc.items.forEach((i) =>
    bySystem.set(i.system, (bySystem.get(i.system) ?? 0) + i.qty * i.unitCost * (1 + i.margin / 100))
  );
  const scale = totals.materialsSell ? totals.subtotal / totals.materialsSell : 1;
  return {
    id,
    code,
    version,
    title: doc.title,
    clientId: doc.clientId,
    dealId: doc.dealId,
    ownerId: doc.ownerId,
    boqCode: doc.code,
    boqVersion: doc.version,
    surveyCode: doc.surveyCode,
    currency: doc.currency,
    projectType: doc.projectType,
    paymentSchedule: structuredClone(schedule),
    paymentReview: 'draft',
    lines: Array.from(bySystem, ([system, amount]) => ({ system, amount: Math.round(amount * scale) })),
    items: customerItems(doc, scale, Math.round(totals.subtotal), catalogue),
    subtotal: Math.round(totals.subtotal),
    discount: doc.discount,
    net: totals.net,
    vat: doc.vat,
    total: totals.total,
    cost: Math.round(totals.totalCost),
    status,
    createdAt: new Date().toISOString()
  };
}

/**
 * SAL-08: the BOQ lines as the customer sees them. Labour and programming are spread over them, so they add up to the
 * subtotal (the last one takes the rounding). Never a cost or a margin.
 */
function customerItems(
  doc: BoqDocument,
  scale: number,
  subtotal: number,
  catalogue: CatalogProduct[]
): QuotationItem[] {
  let left = subtotal;
  return doc.items.map((i, k) => {
    const amount = round2(k === doc.items.length - 1 ? left : i.qty * i.unitCost * (1 + i.margin / 100) * scale);
    left -= amount;
    const product =
      catalogue.find((p) => p.id === i.materialId) ??
      catalogue.find((p) => p.model.toLowerCase() === i.model.toLowerCase());
    return {
      system: i.system,
      name: i.name,
      brand: i.brand,
      model: i.model,
      // PRE-03: the item code the BOQ line carries.
      ...(i.sku || product?.sku ? { sku: i.sku || product?.sku } : {}),
      spec: i.spec || product?.spec,
      ...(product?.image ? { image: product.image } : {}),
      qty: i.qty,
      unitPrice: i.qty > 0 ? round2(amount / i.qty) : 0,
      amount
    };
  });
}

export function applyDiscount(q: Quotation, discount: number): Quotation {
  const { net, total } = priceTotals(q.subtotal, discount, q.vat);
  return { ...q, discount, net, total };
}
