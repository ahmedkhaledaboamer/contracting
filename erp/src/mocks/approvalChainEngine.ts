import type { RoleId } from '../types/domain';
import type { LimitKind } from '../lib/accessRules';
import { projects } from '../data/projects';
import { purchaseOrders } from '../data/procurement';
import { suppliers } from '../data/suppliers';
import { projectProfitability } from '../features/accounting/engine';
import { limitsAt, policyAt, versionAt } from '../features/security/delegationEngine';
import {
  bandSteps,
  cleanPolicy,
  currentStep,
  describeChain,
  type ApprovalPolicy,
  type ChainChecks,
  type ChainDecision,
  type ChainStep,
  type RecordChain,
  type Simulation,
  type SimulationInput
} from '../features/security/approvalPolicy';

/* ---------- ROL-06 / PRC-04: each record's approval chain (backend Core/Services/ApprovalPolicy.php) ---------- */

/** What the policy reads of a record. */
export interface ChainFacts {
  amount?: number;
  discount?: number;
  project?: string;
  supplier?: string;
  advance?: number;
  poId?: string;
}

interface StoredChain {
  id: string;
  kind: LimitKind;
  recordId: string;
  status: 'open' | 'approved' | 'rejected' | 'void';
  version: string | null;
  amount?: number;
  steps: ChainStep[];
  decisions: ChainDecision[];
  createdAt: string;
  closedAt?: string;
}

/** A chain being decided: the stored one, or the one the policy gives (id null until its first decision is saved). */
export interface WorkingChain {
  id: string | null;
  kind: LimitKind;
  recordId: string;
  version: string | null;
  amount?: number;
  steps: ChainStep[];
  decisions: ChainDecision[];
  blocked: 'budget' | null;
  checks?: ChainChecks;
  /** Set by decideStep: the chain is complete (or refused) with this decision. */
  final?: boolean;
}

/** Newest first. */
export const approvalChains: StoredChain[] = [];

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A project's budget (its approved cost, as on the budget report) and what is committed to it: the cost the ledger
 * holds plus the approved orders not yet delivered, then with this order.
 */
export function budgetCheck(projectId: string | undefined, amount: number, exceptPo?: string) {
  if (!projectId || !projects.some((p) => p.id === projectId)) return undefined;
  const { estimatedCost, actualCost } = projectProfitability(projectId);
  const open = purchaseOrders
    .filter(
      (o) => o.projectId === projectId && o.status === 'approved' && o.delivery !== 'delivered' && o.id !== exceptPo
    )
    .reduce((s, o) => s + o.total, 0);
  const committed = round2(actualCost + open);
  const budget = round2(estimatedCost);
  return { budget, committed, after: round2(committed + amount), over: budget > 0 && committed + amount > budget };
}

export function supplierCheck(id: string | undefined) {
  const s = id ? suppliers.find((x) => x.id === id) : undefined;
  if (!s) return undefined;
  return {
    highRisk: Boolean(s.highRisk),
    unverifiedBank:
      Boolean(s.bankChange) || (Boolean(s.iban) && !s.bankVerified) || (s.bankAccounts ?? []).some((a) => !a.verified)
  };
}

/** The steps a record of a kind needs under a policy; null when the policy has no bands for it (today's behaviour). */
export function stepsFor(
  kind: LimitKind,
  facts: ChainFacts,
  policy: ApprovalPolicy
): { steps: ChainStep[]; blocked: 'budget' | null; checks: ChainChecks } | null {
  const kinds: LimitKind[] = kind === 'quotation' ? ['quotation', 'quotationDiscount'] : [kind];
  if (!kinds.some((k) => (policy.chains[k] ?? []).length)) return null;
  const steps = bandSteps(policy, kind, facts.amount, facts);
  if (kind === 'quotation') steps.push(...bandSteps(policy, 'quotationDiscount', facts.discount, facts));
  let blocked: 'budget' | null = null;
  const checks: ChainChecks = {};
  if (kind === 'purchaseOrder') {
    const extra = (role: RoleId, reason: ChainStep['reason']): ChainStep => ({
      roles: [role],
      users: [],
      mode: 'any',
      reason
    });
    const budget = budgetCheck(facts.project, facts.amount ?? 0, facts.poId);
    if (budget) {
      checks.budget = budget;
      if (budget.over) {
        if (policy.budget.action === 'block') blocked = 'budget';
        else steps.push(extra(policy.budget.role, 'budget'));
      }
    }
    const threshold = policy.advance.percent;
    const advance = facts.advance ?? null;
    checks.advance = {
      percent: advance,
      threshold,
      over: threshold !== null && advance !== null && advance > threshold
    };
    if (checks.advance.over) steps.push(extra(policy.advance.role, 'advance'));
    const supplier = supplierCheck(facts.supplier);
    if (supplier) {
      checks.supplier = supplier;
      if (supplier.highRisk || supplier.unverifiedBank) steps.push(extra(policy.supplierRisk.role, 'supplierRisk'));
    }
  }
  return { steps, blocked, checks };
}

/**
 * The chain a record follows: its open one, or the one the policy gives it (the stricter of when it was raised and
 * now). Null when none applies. A changed amount voids the open chain: it is approved again from the first step.
 */
export function resolveChain(
  kind: LimitKind,
  recordId: string,
  facts: ChainFacts,
  raisedAt?: string
): WorkingChain | null {
  let open = approvalChains.find((c) => c.kind === kind && c.recordId === recordId && c.status === 'open');
  if (open && facts.amount !== undefined && Math.abs((open.amount ?? 0) - facts.amount) > 0.004) {
    Object.assign(open, { status: 'void', closedAt: new Date().toISOString() });
    open = undefined;
  }
  if (open)
    return {
      id: open.id,
      kind,
      recordId,
      version: open.version,
      amount: facts.amount,
      steps: open.steps,
      decisions: [...open.decisions],
      blocked: null
    };
  const times = [Date.now(), ...(raisedAt ? [Date.parse(raisedAt)] : [])];
  const options = times.flatMap((time) => {
    const chain = stepsFor(kind, facts, policyAt(time));
    return chain ? [{ ...chain, version: versionAt(time) }] : [];
  });
  if (!options.length) return null;
  // The stricter: blocked first, then the one with more steps.
  options.sort((a, b) => Number(b.blocked !== null) - Number(a.blocked !== null) || b.steps.length - a.steps.length);
  const best = options[0];
  // No band covers the value and no extra step applies: the single limit, as without bands.
  if (!best.steps.length && best.blocked === null) return null;
  return {
    id: null,
    kind,
    recordId,
    version: best.version,
    amount: facts.amount,
    steps: best.steps,
    decisions: [],
    blocked: best.blocked,
    checks: best.checks
  };
}

/**
 * Records an approval (or a rejection) of the current step by the actor, after the separation checks: never a step
 * of their own request, never two steps of one chain, only a step that names their role or them. The decision's
 * note (a rejection's reason, an approval's comment) is kept for the chain history.
 */
export function decideStep(
  chain: WorkingChain,
  makers: (string | undefined)[],
  actorId: string,
  role: RoleId,
  approve: boolean,
  onBehalfOf?: string,
  note?: string
): WorkingChain {
  let at: number;
  if (approve) {
    if (chain.blocked) throw new Error('settings.policy.err.overBudget');
    if (makers.includes(actorId)) throw new Error('settings.policy.err.own');
    if (chain.decisions.some((d) => d.by === actorId && d.approve)) throw new Error('security.roles.err.twoSteps');
    const current = currentStep(chain.steps, chain.decisions);
    const step = current === null ? undefined : chain.steps[current];
    const taken = chain.decisions.filter((d) => d.step === current && d.approve);
    const mine =
      step && ((step.roles.includes(role) && !taken.some((d) => d.role === role)) || step.users.includes(actorId));
    if (!mine || current === null) throw new Error('settings.policy.err.notYourStep');
    at = current;
  } else {
    at = currentStep(chain.steps, chain.decisions) ?? Math.max(0, chain.steps.length - 1);
  }
  const decisions: ChainDecision[] = [
    ...chain.decisions,
    {
      step: at,
      by: actorId,
      role,
      approve,
      at: new Date().toISOString(),
      ...(onBehalfOf ? { onBehalfOf } : {}),
      ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {})
    }
  ];
  return { ...chain, decisions, final: !approve || currentStep(chain.steps, decisions) === null };
}

/** Saves a chain with its new decision: approved once complete, rejected on a refusal, open otherwise. */
export function saveChain(chain: WorkingChain): void {
  const last = chain.decisions[chain.decisions.length - 1];
  const status = !chain.final ? 'open' : last?.approve ? 'approved' : 'rejected';
  const closedAt = status === 'open' ? undefined : new Date().toISOString();
  const stored = chain.id ? approvalChains.find((c) => c.id === chain.id) : undefined;
  if (stored) {
    Object.assign(stored, { status, decisions: chain.decisions, closedAt });
    return;
  }
  approvalChains.unshift({
    id: `apc-${crypto.randomUUID()}`,
    kind: chain.kind,
    recordId: chain.recordId,
    status,
    version: chain.version,
    amount: chain.amount,
    steps: chain.steps,
    decisions: chain.decisions,
    createdAt: new Date().toISOString(),
    closedAt
  });
}

/** What the inbox shows: each step with its state and approvals, and the chains decided before. */
export function chainView(chain: WorkingChain | null, kind: LimitKind, recordId: string): RecordChain | null {
  const history = approvalChains
    .filter((c) => c.kind === kind && c.recordId === recordId && c.status !== 'open')
    .map((c) => ({
      id: c.id,
      status: c.status as 'approved' | 'rejected' | 'void',
      version: c.version,
      closedAt: c.closedAt ?? null,
      steps: c.steps,
      decisions: c.decisions
    }));
  if (!chain && !history.length) return null;
  return {
    kind,
    id: recordId,
    history,
    ...(chain ? describeChain(chain) : { steps: [], current: null })
  };
}

/**
 * Settings › Approvals › simulation: the chain a request would get, without creating anything. With a draft policy,
 * that one; otherwise the policy in force. Without bands for the kind: today's single limit.
 */
export function simulateChain(input: SimulationInput): Simulation {
  const policy = input.policy ? cleanPolicy(input.policy) : policyAt(Date.now());
  const facts: ChainFacts = {
    amount: Number(input.amount),
    discount: input.discount,
    project: input.projectId || undefined,
    supplier: input.supplierId || undefined,
    advance: input.advancePercent
  };
  const chain = stepsFor(input.kind, facts, policy);
  if (chain && (chain.steps.length || chain.blocked))
    return { configured: true, ...describeChain({ ...chain, decisions: [] }) };
  const limit = limitsAt(Date.now())[input.kind];
  return {
    configured: false,
    steps: [],
    current: null,
    fallback: limit && Number(input.amount) > limit.limit ? { above: limit.above, limit: limit.limit } : null
  };
}
