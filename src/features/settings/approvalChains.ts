import type { RoleId } from '../../types/domain';

/**
 * Who approves what, as the approved proposal defines it (p.34) and the engines and the permission map
 * (src/lib/accessPolicy.ts) enforce it. Fixed rules: Settings shows them, nobody edits them.
 */

/** A role, or someone outside the role list: the customer, the payment gateway, the requester's department manager. */
export type ChainActor = RoleId | 'customer' | 'gateway' | 'departmentManager' | 'employee';

/** One step; several actors mean any one of them. */
export type ChainStep = ChainActor | ChainActor[];

export interface ApprovalChain {
  id: string;
  /** Who starts the request. */
  from?: ChainActor[];
  /** The approvals, in order. */
  steps: ChainStep[];
  /** A segregation-of-duties rule applies (shown as a note). */
  segregation?: boolean;
}

export const approvalChains: ApprovalChain[] = [
  { id: 'leadAssignment', from: ['marketingManager', 'salesEngineer'], steps: ['salesManager'] },
  { id: 'boq', from: ['presalesEngineer'], steps: ['technicalManager'], segregation: true },
  { id: 'quotation', from: ['salesEngineer'], steps: ['accountant', 'gm'], segregation: true },
  { id: 'scheduleChange', from: ['salesEngineer'], steps: ['accountant', 'gm', 'customer'], segregation: true },
  { id: 'paymentConfirmation', from: ['salesEngineer', 'customer'], steps: [['accountant', 'gateway']] },
  { id: 'projectTeam', from: ['projectManager'], steps: ['technicalManager'], segregation: true },
  {
    id: 'purchasing',
    from: ['projectManager', 'procurementOfficer'],
    steps: ['procurementManager'],
    segregation: true
  },
  { id: 'progress', from: ['technicalEngineer', 'technician'], steps: ['projectManager'] },
  { id: 'testingQc', from: ['technicalEngineer'], steps: ['technicalManager'] },
  { id: 'outgoingPayments', from: ['accountant'], steps: ['gm', 'accountant'], segregation: true },
  { id: 'variations', from: ['projectManager'], steps: ['gm', 'accountant', 'salesManager', 'customer'] },
  { id: 'leave', from: ['employee'], steps: ['departmentManager', 'hrManager'], segregation: true },
  { id: 'payroll', from: ['hrManager'], steps: ['hrManager', 'accountant'], segregation: true },
  { id: 'labourHours', from: ['technician', 'technicalEngineer'], steps: ['projectManager'], segregation: true },
  { id: 'maintenance', from: ['customerServiceAgent'], steps: ['maintenanceManager', 'customerServiceAgent'] }
];
