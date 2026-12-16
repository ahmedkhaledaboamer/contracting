/**
 * The one rounding rule for prices, used by the BOQ, the quotation, the contract, the customer pages and the
 * invoices, so the same document never shows two totals:
 *   subtotal → rounded to the fils (ACC-09); net = subtotal less the discount, rounded; VAT on the rounded net, rounded;
 *   total = net + VAT.
 */
/** Money is kept to the fils. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100 + 0;

export function priceTotals(subtotal: number, discountPercent: number, vatRate: number) {
  const roundedSubtotal = round2(subtotal);
  const net = round2(roundedSubtotal * (1 - discountPercent / 100));
  const vat = round2((net * vatRate) / 100);
  return { subtotal: roundedSubtotal, discount: round2(roundedSubtotal - net), net, vat, total: round2(net + vat) };
}

/**
 * Splits an amount by percentages (a payment schedule) so the parts always add up to the amount: every part is
 * rounded to the fils and the last part takes what rounding left over.
 */
export function splitByPercent(amount: number, percents: readonly number[]): number[] {
  if (percents.length === 0) return [];
  const parts = percents.map((p) => round2((amount * p) / 100));
  const share = percents.reduce((s, p) => s + p, 0);
  // Only a full schedule (100%) must add up to the amount; a partial one is left as it is.
  if (Math.abs(share - 100) < 0.001) {
    parts[parts.length - 1] = round2(amount - parts.slice(0, -1).reduce((s, x) => s + x, 0));
  }
  return parts;
}
