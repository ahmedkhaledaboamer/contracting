import type { CreditStatus, HoldReason } from './creditControl';

/**
 * ACC-07: what holds back a new invoice of `total`, from a credit position already read: its hold reasons, and the
 * limit when what is owed and this invoice together would pass it. Pure, so the screens use it too.
 */
export function invoiceBlockOf(
  status: Pick<CreditStatus, 'reasons' | 'creditLimit' | 'exposure'>,
  total: number
): HoldReason[] {
  const reasons = [...status.reasons];
  if (
    status.creditLimit !== null &&
    status.exposure + total - status.creditLimit > 0.004 &&
    !reasons.includes('overLimit')
  )
    reasons.push('overLimit');
  return reasons;
}
