import { approvals } from '../../data/chain';
import { invoices, payments, pettyCash } from '../../data/finance';
import { leaveRequests } from '../../data/hr';
import { purchaseOrders, purchaseRequests } from '../../data/procurement';

/** Everything waiting for a decision, company-wide. */
export function pendingCount(): number {
  return (
    approvals.filter((a) => a.status === 'pending').length +
    purchaseRequests.filter((r) => r.status === 'pending').length +
    purchaseOrders.filter((o) => o.status === 'pendingApproval').length +
    purchaseOrders.filter((o) => o.delivery !== 'ordered' && o.materialApproval === 'pending').length +
    leaveRequests.filter((l) => l.status === 'pending').length +
    pettyCash.filter((p) => p.status === 'pending').length +
    payments.filter((p) => p.status === 'pendingApproval').length +
    invoices.filter((i) => i.status === 'pendingApproval').length
  );
}
