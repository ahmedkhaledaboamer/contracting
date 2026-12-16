import type { RoleId } from '../types/domain';
import type { ScheduleChange } from '../types/records';

/**
 * Who acts on each step of a payment-schedule change. Sales proposes; Accounts reviews, then the GM approves; Sales
 * finally records the customer's documented approval. Sales can never apply a schedule on its own.
 */
export const scheduleChangeRoles: Record<'propose' | ScheduleChange['steps'][number]['stage'], RoleId[]> = {
  propose: ['salesManager', 'salesEngineer'],
  accounts: ['accountant'],
  gm: ['gm', 'ceo'],
  customer: ['salesManager', 'salesEngineer']
};
