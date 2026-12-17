import type { Client, DeptId, Health, WorkflowCase, WorkflowStep } from '../types/domain';
import { clients } from './clients';
import { deals } from './deals';
import { workflowSteps } from '../config/workflowSteps';
import { daysAgo } from '../lib/dates';
import { initialBoq } from './boq';
import { nextCode } from './settings';

interface CasePlan {
  client: number;
  current: number;
  blocked?: boolean;
  health?: Health;
}

const plan: CasePlan[] = [
  { client: 0, current: 11, health: 'atRisk' },
  { client: 1, current: 14 },
  { client: 3, current: 9 },
  { client: 4, current: 6 },
  { client: 6, current: 13 },
  { client: 8, current: 4 },
  { client: 10, current: 15 },
  { client: 13, current: 7 },
  { client: 19, current: 12, health: 'delayed' },
  { client: 27, current: 10 },
  { client: 33, current: 8, blocked: true },
  { client: 2, current: 3 },
  { client: 15, current: 5 },
  { client: 22, current: 2 }
];

export function ownerFor(dept: DeptId, client: Client, k: number): string {
  const map: Record<DeptId, string> = {
    marketing: 'emp-9',
    sales: client.ownerId,
    presales: k % 2 ? 'emp-18' : 'emp-10',
    management: 'emp-1',
    technical: k % 2 ? 'emp-17' : 'emp-11',
    projects: 'emp-12',
    procurement: 'emp-14',
    finance: 'emp-13',
    hr: 'emp-15',
    maintenance: 'emp-16'
  };
  return map[dept];
}

export const workflowCases: WorkflowCase[] = plan.map((p, ci) => {
  const client = clients[p.client];
  const deal = deals.find((d) => d.clientId === client.id);
  const steps: WorkflowStep[] = workflowSteps.map((def, idx) => {
    const n = idx + 1;
    const status = n < p.current ? 'done' : n === p.current ? (p.blocked ? 'blocked' : 'active') : 'pending';
    return {
      index: idx,
      status,
      // Steps not reached yet have nobody assigned.
      ownerId: status === 'pending' ? '' : ownerFor(def.dept, client, ci + idx),
      date: n <= p.current ? daysAgo((p.current - n) * 6 + 1) : undefined,
      recordCode:
        n <= p.current
          ? def.key === 'register'
            ? client.code
            : def.key === 'boq' && p.client === 8
              ? initialBoq.code
              : nextCode(def.sequence)
          : undefined,
      note:
        n === p.current && p.blocked
          ? {
              en: 'Waiting for the supplier quotation on the aluminium windows',
              ar: 'بانتظار عرض سعر المورد لنوافذ الألمنيوم'
            }
          : undefined
    };
  });
  return {
    id: `wf-${ci + 1}`,
    code: nextCode('workflowCase'),
    title: deal?.title ?? { en: 'Fit-out Package', ar: 'حزمة أعمال التشطيبات' },
    clientId: client.id,
    dealId: deal?.id,
    value: deal?.value ?? Math.round(client.lifetimeValue * 0.3),
    currency: client.currency,
    startedAt: daysAgo(p.current * 6 + 2),
    steps,
    health: p.blocked ? 'delayed' : (p.health ?? 'onTrack')
  };
});
