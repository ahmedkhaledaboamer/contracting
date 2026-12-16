import { describe, expect, it } from 'vitest';
import { purchaseOrders, purchaseRequests } from '../../data/procurement';
import { suppliers } from '../../data/suppliers';
import type { PurchaseOrder } from '../../types/operations';
import { createRfq, decidePurchaseOrder } from '../operations/engine';

const PROC_MANAGER = 'emp-46';

describe('B9: nothing goes to a supplier that is not active', () => {
  it('refuses an RFQ and an order approval for an inactive supplier', () => {
    const supplier = suppliers.find((s) => s.status === 'active')!;
    const pr = purchaseRequests.find((x) => x.status === 'approved')!;
    supplier.status = 'inactive';
    expect(() => createRfq(pr.id, [supplier.id], '2027-01-10')).toThrow('proc.rules.noSuppliers');
    const po = {
      ...purchaseOrders[0],
      id: 'po-b9',
      status: 'pendingApproval',
      route: undefined,
      requestedBy: 'emp-14',
      supplierId: supplier.id
    } as PurchaseOrder;
    purchaseOrders.push(po);
    expect(() => decidePurchaseOrder(po.id, PROC_MANAGER, true)).toThrow('proc.rules.supplierInactive');
    supplier.status = 'active';
    expect(decidePurchaseOrder(po.id, PROC_MANAGER, true).status).toBe('approved');
  });
});
