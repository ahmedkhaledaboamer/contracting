import type { RoleId } from '../types/domain';
import type { Variation } from '../types/operations';

/**
 * Who clears each step of a variation. A financial change needs the GM; a payment-schedule change then goes to
 * Accounts, Sales and the customer, whose approval Sales documents. Each step belongs to its own department.
 */
export const variationApprovers: Record<Variation['steps'][number]['stage'], RoleId[]> = {
  gm: ['gm', 'ceo'],
  accounts: ['accountant'],
  sales: ['salesManager'],
  customer: ['salesManager', 'salesEngineer']
};
