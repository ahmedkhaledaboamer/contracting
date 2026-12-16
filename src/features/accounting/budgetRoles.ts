import type { RoleId } from '../../types/domain';

/** ACC-01: the Accountant prepares the P&L budget; the GM or CEO approves it (never whoever prepared it). */
export const BUDGET_PREPARERS: RoleId[] = ['accountant'];
export const BUDGET_APPROVERS: RoleId[] = ['gm', 'ceo'];
