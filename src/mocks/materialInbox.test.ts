import { describe, expect, it } from 'vitest';
import { guardApproval } from './approvalGuard';

describe('B4: the approvals inbox decides material only for who may decide material approvals', () => {
  const decide = (role: 'procurementManager' | 'technicalManager', kind: 'material' | 'po') =>
    guardApproval('procurement.decideOperations', { items: [{ kind, id: 'po-none' }], approve: true }, 'emp-x', {
      role
    });

  it('refuses Procurement and lets the Technical Manager through', () => {
    expect(() => decide('procurementManager', 'material')).toThrow('common.forbiddenAction');
    expect(() => decide('procurementManager', 'po')).not.toThrow();
    expect(() => decide('technicalManager', 'material')).not.toThrow();
  });
});
