import { useCreditByClient } from '../backoffice/api';
import type { CreditStatus, HoldReason } from './creditControl';
import { invoiceBlockOf } from './creditRules';

export interface InvoiceCredit {
  status?: CreditStatus;
  /** What holds a new invoice of that total back (empty: nothing). */
  reasons: HoldReason[];
  /** Held back, and no GM override waiting to let it through. */
  blocked: boolean;
}

/** ACC-07: whether a new invoice of `total` for this customer may be raised, from its credit position. */
export function useInvoiceCredit(clientId: string | undefined, total: number): InvoiceCredit {
  const credit = useCreditByClient();
  return invoiceCreditOf(clientId ? credit.get(clientId) : undefined, total);
}

export function invoiceCreditOf(status: CreditStatus | undefined, total: number): InvoiceCredit {
  const reasons = status ? invoiceBlockOf(status, total) : [];
  return { status, reasons, blocked: reasons.length > 0 && !status?.override };
}
