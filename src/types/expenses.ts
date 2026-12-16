import type { L } from './domain';

/** ACC-06: how money leaves (or comes back to) the company for an advance or a claim. */
export type ExpenseMoneyMethod = 'pettyCash' | 'cash' | 'bank';
export const expenseMoneyMethods: ExpenseMoneyMethod[] = ['pettyCash', 'cash', 'bank'];

/** One spending line of an advance settlement or an expense claim, with its evidence. */
export interface ExpenseLine {
  id: string;
  category: L;
  description: string;
  /** VAT inclusive. */
  amount: number;
  /** The receipt's date, YYYY-MM-DD. */
  date: string;
  projectId?: string;
  receipt?: { no: string; supplier: string; trn?: string };
  attachment?: { name: string; url: string };
  /** The evidence exception: why there is neither a receipt nor a file. */
  noReceiptReason?: string;
  /** The recoverable VAT inside the amount (a tax receipt with the supplier's TRN). */
  vat: number;
}

export type ExpenseLineInput = Omit<ExpenseLine, 'id' | 'vat'>;

export interface ExpenseMoney {
  date: string;
  method: ExpenseMoneyMethod;
  reference: string;
  bankAccountId?: string;
  by: string;
  at: string;
}

export interface AdvanceSettlement {
  id: string;
  lines: ExpenseLine[];
  returned: number;
  returnMethod?: ExpenseMoneyMethod;
  status: 'pending' | 'accepted' | 'rejected';
  by: string;
  at: string;
  reviewedBy?: string;
  reviewedAt?: string;
  note?: string;
}

export type CashAdvanceStatus = 'pending' | 'approved' | 'rejected' | 'issued' | 'settled' | 'closed';

export interface CashAdvance {
  id: string;
  code: string;
  employeeId: string;
  projectId?: string;
  department?: string;
  purpose: string;
  amount: number;
  dueDate: string;
  status: CashAdvanceStatus;
  requestedBy: string;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  issue?: ExpenseMoney;
  settlements: AdvanceSettlement[];
  /** Worked out on every read. */
  spent: number;
  returnedTotal: number;
  outstanding: number;
  overdue: boolean;
  closedBy?: string;
  closedAt?: string;
}

export interface ExpenseClaim {
  id: string;
  code: string;
  employeeId: string;
  projectId?: string;
  purpose: string;
  lines: ExpenseLine[];
  total: number;
  vat: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  requestedBy: string;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  payment?: ExpenseMoney;
}
