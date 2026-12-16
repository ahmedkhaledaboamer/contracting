import type { DeptId, RoleId, StepStatus, WorkflowCase, WorkflowStep } from '../types/domain';
import { workflowSteps } from '../config/workflowSteps';

export interface ChainLinkData {
  index: number;
  label: string;
  code?: string;
  status: StepStatus;
  dept: DeptId;
}

/** Builds linked-record chips (Lead ↔ Client ↔ Survey ↔ BOQ ↔ … ↔ AMC) for a workflow case. */
export function buildChain(wf: WorkflowCase, l: (v: { en: string; ar: string }) => string): ChainLinkData[] {
  return wf.steps.map((s) => ({
    index: s.index,
    label: l(workflowSteps[s.index].record),
    code: s.recordCode,
    status: s.status,
    dept: workflowSteps[s.index].dept
  }));
}

export function currentStep(wf: WorkflowCase): WorkflowStep {
  return wf.steps.find((s) => s.status === 'active' || s.status === 'blocked') ?? wf.steps[wf.steps.length - 1];
}

export function progressOf(wf: WorkflowCase): number {
  const done = wf.steps.filter((s) => s.status === 'done').length;
  return Math.round((done / wf.steps.length) * 100);
}

/** Where a workflow step's record lives inside the app. */
export function routeForStep(index: number, clientId: string): string {
  const key = workflowSteps[index].key;
  if (key === 'register') return `/clients/${clientId}`;
  if (key === 'survey') return '/presales/surveys';
  if (key === 'boq') return '/presales/boq';
  if (key === 'receive') return '/sales/leads';
  if (key === 'quote') return '/sales/quotations';
  if (key === 'approval') return '/approvals';
  if (key === 'contract') return '/sales/contracts';
  if (key === 'materials') return '/technical/material-requests';
  if (key === 'purchase') return '/procurement/orders';
  if (key === 'payment') return '/finance/invoices';
  if (key === 'execution') return '/technical/site-reports';
  if (key === 'testing') return '/technical/testing';
  if (key === 'followup') return '/projects/progress';
  if (key === 'handover') return '/projects/handover';
  return '/service/amc';
}

/** Cases a role may see: sales engineers their own, Marketing only the lead stages, everyone else all. */
export function visibleCases(cases: WorkflowCase[], role: RoleId, userId: string): WorkflowCase[] {
  if (role === 'salesEngineer') return cases.filter((c) => c.steps[1].ownerId === userId);
  if (role === 'marketingManager') return cases.filter((c) => currentStep(c).index <= 1);
  return cases;
}
