import type { Action, DeptId, RoleId } from '../types/domain';
import { mayCall } from '../lib/accessPolicy';

/**
 * Create forms reachable from Quick New and the command palette. Choosing one goes to `to` and the page opens the form
 * at once: the page calls `usePendingForm(id, open)` (src/hooks/usePendingForm.ts). `lead` is a global dialog.
 */
export type QuickFormId =
  | 'lead'
  | 'followUp'
  | 'campaign'
  | 'survey'
  | 'boq'
  | 'quotation'
  | 'task'
  | 'materialRequest'
  | 'labour'
  | 'purchaseRequest'
  | 'ticket'
  | 'invoice'
  | 'payment'
  | 'pettyCash'
  | 'journal'
  | 'leave'
  | 'employee';

export interface QuickFormDef {
  id: QuickFormId;
  /** Translation key of the menu label. */
  label: string;
  /** Page that owns the form. */
  to: string;
  /** Section the item is listed under. */
  group: 'sales' | 'presales' | 'operations' | 'service' | 'finance' | 'hr';
  /** The API operation that creates the record ([domain, operation] in src/lib/accessPolicy.ts). Decides who sees the item. */
  call: [string, string];
  /** Department permission needed (CEO / GM pass every department check). */
  need: { dept: DeptId; action: Action }[];
  /** When set, only these roles (plus CEO / GM) see the item. */
  roles?: RoleId[];
}

export const quickForms: QuickFormDef[] = [
  {
    id: 'lead',
    call: ['sales', 'createLead'],
    label: 'quick.newLead',
    to: '',
    group: 'sales',
    need: [
      { dept: 'sales', action: 'create' },
      { dept: 'marketing', action: 'create' }
    ]
  },
  {
    id: 'followUp',
    call: ['sales', 'createFollowUp'],
    label: 'quick.newFollowUp',
    to: '/sales/follow-ups',
    group: 'sales',
    need: [{ dept: 'sales', action: 'create' }]
  },
  {
    id: 'campaign',
    call: ['marketing', 'createCampaign'],
    label: 'quick.newCampaign',
    to: '/marketing/campaigns',
    group: 'sales',
    need: [{ dept: 'marketing', action: 'create' }]
  },
  {
    id: 'survey',
    call: ['presales', 'requestSurvey'],
    label: 'quick.newSurvey',
    to: '/presales/surveys',
    group: 'presales',
    need: [{ dept: 'presales', action: 'create' }]
  },
  {
    id: 'boq',
    call: ['presales', 'startBoq'],
    label: 'quick.newBoq',
    to: '/presales/boq',
    group: 'presales',
    need: [{ dept: 'presales', action: 'create' }]
  },
  {
    id: 'quotation',
    call: ['presales', 'generateQuotation'],
    label: 'quick.newQuotation',
    to: '/sales/quotations',
    group: 'presales',
    need: [{ dept: 'sales', action: 'edit' }]
  },
  {
    id: 'task',
    call: ['technical', 'createTask'],
    label: 'quick.newTask',
    to: '/technical/tasks',
    group: 'operations',
    need: [{ dept: 'technical', action: 'create' }]
  },
  {
    id: 'materialRequest',
    call: ['technical', 'createMaterialRequest'],
    label: 'quick.newMaterialRequest',
    to: '/technical/material-requests',
    group: 'operations',
    need: [{ dept: 'technical', action: 'create' }]
  },
  {
    id: 'labour',
    call: ['projects', 'submitLabor'],
    label: 'quick.newLabour',
    to: '/projects/labour',
    group: 'operations',
    // The Project Manager logs hours too (accessPolicy projects.submitLabor) but has no technical edit right.
    need: [
      { dept: 'technical', action: 'edit' },
      { dept: 'projects', action: 'edit' }
    ],
    roles: ['projectManager', 'technicalManager', 'technicalEngineer']
  },
  {
    id: 'purchaseRequest',
    call: ['procurement', 'createPurchaseRequest'],
    label: 'quick.newPurchaseRequest',
    to: '/procurement/requests',
    group: 'operations',
    need: [{ dept: 'procurement', action: 'create' }]
  },
  {
    id: 'ticket',
    call: ['service', 'createTicket'],
    label: 'quick.newTicket',
    to: '/service/tickets',
    group: 'service',
    need: [{ dept: 'maintenance', action: 'create' }]
  },
  {
    id: 'invoice',
    call: ['finance', 'createInvoice'],
    label: 'quick.newInvoice',
    to: '/finance/invoices',
    group: 'finance',
    need: [{ dept: 'finance', action: 'create' }]
  },
  {
    id: 'payment',
    call: ['finance', 'recordPayment'],
    label: 'quick.newPayment',
    to: '/finance/payments',
    group: 'finance',
    need: [{ dept: 'finance', action: 'create' }]
  },
  {
    id: 'pettyCash',
    call: ['finance', 'addPetty'],
    label: 'quick.newPettyCash',
    to: '/finance/petty-cash',
    group: 'finance',
    need: [{ dept: 'finance', action: 'create' }]
  },
  {
    id: 'journal',
    call: ['accounting', 'createEntry'],
    label: 'quick.newJournal',
    to: '/finance/journal',
    group: 'finance',
    need: [{ dept: 'finance', action: 'create' }],
    roles: ['accountant']
  },
  {
    id: 'leave',
    call: ['hr', 'requestLeave'],
    label: 'quick.newLeave',
    to: '/hr/leave',
    group: 'hr',
    need: []
  },
  {
    id: 'employee',
    call: ['hr', 'hire'],
    label: 'quick.newEmployee',
    to: '/hr/employees',
    group: 'hr',
    need: [{ dept: 'hr', action: 'create' }],
    roles: ['hrManager']
  }
];

/** Whether a role may use a quick form: any one of its department needs, plus its role list. */
export function canUseQuickForm(
  form: QuickFormDef,
  role: RoleId,
  can: (dept: DeptId, action: Action) => boolean
): boolean {
  // The server's rule decides: an item never shows for a role the API would refuse.
  if (!mayCall(role, form.call[0], form.call[1], false)) return false;
  if (form.need.length > 0 && !form.need.some((n) => can(n.dept, n.action))) return false;
  if (!form.roles || role === 'ceo' || role === 'gm') return true;
  return form.roles.includes(role);
}
