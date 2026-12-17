import type { RoleId } from '../../types/domain';
import { roles } from '../../lib/permissions';
import { LIMIT_KINDS, type LimitKind } from '../../lib/accessRules';

/* ---------- ROL-06 / PRC-04: the central approval policy (backend Core/Services/ApprovalPolicy.php) ---------- */

/**
 * Per kind, value bands, each with an ordered list of steps (sequential); a step is one or more roles and/or named
 * people, and "any" of them or "all" of them approve it (parallel), optionally only when a condition on the value
 * holds. A purchase order with a chain also gets extra steps for a project going over budget (or a block), an advance
 * above a percentage, and a high-risk supplier or one whose bank details are not verified. A kind with no bands keeps
 * today's single limit. Every kind ships empty (the bands are the client's decision) except purchase orders: PRC-04
 * asks for a PO matrix and the handover gives no amounts, so default PO bands apply on a fresh install (under AED 50,000
 * the Procurement Manager, from 50,000 the GM, from 200,000 the CEO; the GM or CEO may take a lower band), and with them
 * the budget / advance / supplier steps. They are edited (or removed) in Settings › Approvals like any band.
 */
export interface StepCondition {
  field: 'amount' | 'discount';
  op: 'gt' | 'gte' | 'lt' | 'lte';
  value: number;
}

export interface PolicyStep {
  roles: RoleId[];
  /** Employee ids. */
  users: string[];
  mode: 'any' | 'all';
  condition?: StepCondition;
}

export interface PolicyBand {
  /** From this value (inclusive)… */
  min: number;
  /** …up to this one (exclusive); null: no upper end. */
  max: number | null;
  steps: PolicyStep[];
}

export interface ApprovalPolicy {
  chains: Partial<Record<LimitKind, PolicyBand[]>>;
  budget: { action: 'step' | 'block'; role: RoleId };
  advance: { percent: number | null; role: RoleId };
  supplierRisk: { role: RoleId };
}

/** PRC-04: the default PO bands (AED); none is given in the handover (GM-01 is still open with the client). */
export const DEFAULT_PO_BANDS: PolicyBand[] = [
  { min: 0, max: 50_000, steps: [{ roles: ['procurementManager', 'gm', 'ceo'], users: [], mode: 'any' }] },
  { min: 50_000, max: 200_000, steps: [{ roles: ['gm', 'ceo'], users: [], mode: 'any' }] },
  { min: 200_000, max: null, steps: [{ roles: ['ceo'], users: [], mode: 'any' }] }
];

export const DEFAULT_POLICY: ApprovalPolicy = {
  chains: { purchaseOrder: DEFAULT_PO_BANDS },
  budget: { action: 'step', role: 'gm' },
  advance: { percent: null, role: 'gm' },
  supplierRisk: { role: 'gm' }
};

/** A step of a record's chain, as copied from the policy (extra steps say why). */
export interface ChainStep {
  roles: RoleId[];
  users: string[];
  mode: 'any' | 'all';
  reason?: 'budget' | 'advance' | 'supplierRisk';
}

export interface ChainDecision {
  step: number;
  by: string;
  role: RoleId;
  approve: boolean;
  at: string;
  onBehalfOf?: string;
  /** A rejection's reason or an approval's comment, when the decision carried one. */
  note?: string;
}

export interface ChainChecks {
  budget?: { budget: number; committed: number; after: number; over: boolean };
  advance?: { percent: number | null; threshold: number | null; over: boolean };
  supplier?: { highRisk: boolean; unverifiedBank: boolean };
}

/** A chain as the inbox and the simulation show it. */
export interface ChainView {
  version?: string | null;
  blocked?: 'budget' | null;
  /** The step waiting; null once every step is approved. */
  current: number | null;
  steps: (ChainStep & { status: 'done' | 'current' | 'waiting'; approvals: ChainDecision[] })[];
  checks?: ChainChecks;
}

export interface RecordChain extends ChainView {
  kind: LimitKind;
  id: string;
  history: {
    id: string;
    status: 'approved' | 'rejected' | 'void';
    version?: string | null;
    closedAt?: string | null;
    steps: ChainStep[];
    decisions: ChainDecision[];
  }[];
}

export interface Simulation extends ChainView {
  configured: boolean;
  /** Without bands: today's single limit, when the amount is above it. */
  fallback?: { above: 'gm' | 'ceo'; limit: number } | null;
}

export interface SimulationInput {
  kind: LimitKind;
  amount: number;
  discount?: number;
  projectId?: string;
  supplierId?: string;
  advancePercent?: number;
  /** A draft to try instead of the policy in force. */
  policy?: ApprovalPolicy;
}

const ROLE_IDS = roles.map((r) => r.id);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Checks and normalises a policy; empty bands are left out. */
export function cleanPolicy(input: Partial<ApprovalPolicy> | undefined): ApprovalPolicy {
  if (!input) return DEFAULT_POLICY;
  const role = (value: unknown): RoleId => {
    if (typeof value !== 'string' || !ROLE_IDS.includes(value as RoleId)) throw new Error('settings.policy.err.role');
    return value as RoleId;
  };
  const chains: ApprovalPolicy['chains'] = {};
  Object.entries(input.chains ?? {}).forEach(([kind, bands]) => {
    if (!LIMIT_KINDS.includes(kind as LimitKind) || !Array.isArray(bands)) throw new Error('settings.policy.err.band');
    const out: PolicyBand[] = bands.map((band) => {
      const min = Number(band.min ?? 0);
      const max = band.max === null || band.max === undefined ? null : Number(band.max);
      if (!(min >= 0) || (max !== null && !(max > min))) throw new Error('settings.policy.err.band');
      const steps = (band.steps ?? []).map((step): PolicyStep => {
        const stepRoles = [...new Set((step.roles ?? []).map(role))];
        const users = [...new Set((step.users ?? []).filter((u) => typeof u === 'string'))];
        const mode = step.mode ?? 'any';
        if ((!stepRoles.length && !users.length) || !['any', 'all'].includes(mode))
          throw new Error('settings.policy.err.step');
        const c = step.condition;
        if (
          c &&
          (!['amount', 'discount'].includes(c.field) ||
            !['gt', 'gte', 'lt', 'lte'].includes(c.op) ||
            !Number.isFinite(Number(c.value)))
        )
          throw new Error('settings.policy.err.condition');
        return {
          roles: stepRoles,
          users,
          mode,
          ...(c ? { condition: { field: c.field, op: c.op, value: round2(Number(c.value)) } } : {})
        };
      });
      if (steps.length === 0 || steps.length > 8) throw new Error('settings.policy.err.step');
      return { min: round2(min), max: max === null ? null : round2(max), steps };
    });
    out.sort((a, b) => a.min - b.min);
    // Bands never overlap: each starts where the one before it ended, or later.
    out.forEach((b, i) => {
      if (i > 0 && (out[i - 1].max === null || out[i - 1].max! > b.min)) throw new Error('settings.policy.err.overlap');
    });
    if (out.length) chains[kind as LimitKind] = out;
  });
  const budget = input.budget ?? DEFAULT_POLICY.budget;
  if (!['step', 'block'].includes(budget.action)) throw new Error('settings.policy.err.budget');
  const percent = input.advance?.percent ?? null;
  if (percent !== null && !(percent >= 0 && percent <= 100)) throw new Error('settings.policy.err.advance');
  return {
    chains,
    budget: { action: budget.action, role: role(budget.role ?? 'gm') },
    advance: { percent: percent === null ? null : round2(percent), role: role(input.advance?.role ?? 'gm') },
    supplierRisk: { role: role(input.supplierRisk?.role ?? 'gm') }
  };
}

export const samePolicy = (a: ApprovalPolicy, b: ApprovalPolicy) => JSON.stringify(a) === JSON.stringify(b);

function holds(condition: StepCondition | undefined, facts: { amount?: number; discount?: number }): boolean {
  if (!condition) return true;
  const value = facts[condition.field];
  if (value === undefined || value === null) return false;
  switch (condition.op) {
    case 'gt':
      return value > condition.value;
    case 'gte':
      return value >= condition.value;
    case 'lt':
      return value < condition.value;
    default:
      return value <= condition.value;
  }
}

/** The steps of a band a value falls in, those whose condition holds. */
export function bandSteps(
  policy: ApprovalPolicy,
  kind: LimitKind,
  value: number | undefined,
  facts: { amount?: number; discount?: number }
): ChainStep[] {
  if (value === undefined) return [];
  const band = (policy.chains[kind] ?? []).find((b) => value >= b.min && (b.max === null || value < b.max));
  return (band?.steps ?? [])
    .filter((s) => holds(s.condition, facts))
    .map(({ roles: r, users, mode }) => ({ roles: r, users, mode }));
}

function satisfied(step: ChainStep, approvals: ChainDecision[]): boolean {
  const slots: [string, string][] = [
    ...step.roles.map((r) => ['role', r] as [string, string]),
    ...step.users.map((u) => ['user', u] as [string, string])
  ];
  const filled = ([type, value]: [string, string]) =>
    approvals.some((d) => (type === 'role' ? d.role === value : d.by === value));
  return step.mode === 'any' ? slots.some(filled) : slots.every(filled);
}

/** The first step not yet approved; null once every step is. */
export function currentStep(steps: ChainStep[], decisions: ChainDecision[]): number | null {
  const i = steps.findIndex(
    (s, at) =>
      !satisfied(
        s,
        decisions.filter((d) => d.step === at && d.approve)
      )
  );
  return i === -1 ? null : i;
}

/** Each step with done / current / waiting and the approvals given on it. */
export function describeChain(chain: {
  steps: ChainStep[];
  decisions: ChainDecision[];
  version?: string | null;
  blocked?: 'budget' | null;
  checks?: ChainChecks;
}): ChainView {
  const current = currentStep(chain.steps, chain.decisions);
  return {
    version: chain.version ?? null,
    blocked: chain.blocked ?? null,
    current,
    steps: chain.steps.map((s, i) => ({
      ...s,
      status: current === null || i < current ? 'done' : i === current ? 'current' : 'waiting',
      approvals: chain.decisions.filter((d) => d.step === i && d.approve)
    })),
    checks: chain.checks ?? {}
  };
}
