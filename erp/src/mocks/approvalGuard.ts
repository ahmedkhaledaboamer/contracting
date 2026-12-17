import type { RoleId } from '../types/domain';
import { approvals, boqs, quotations } from '../data/chain';
import { cashAdvances, expenseClaims, invoices, payments, pettyCash, preventiveVisits, tickets } from '../data/finance';
import { materialRequests, purchaseOrders, purchaseRequests } from '../data/procurement';
import { projects } from '../data/projects';
import { allowedRoles, EXTERNAL_ROLES, roleMayCall, ruleFor } from '../lib/accessPolicy';
import { areasCover, type DelegationArea, type LimitKind } from '../lib/accessRules';
import { roles } from '../lib/permissions';
import {
  ensureWithinLimit,
  includesItem,
  inForce,
  usableDelegation,
  type Delegation,
  type PendingItem
} from '../features/security/delegationEngine';
import { heldRoles } from '../features/security/engine';
import type { RecordChain } from '../features/security/approvalPolicy';
import { activeGrantFor, type BreakGlassGrant } from '../features/security/breakGlassEngine';
import {
  chainView,
  decideStep,
  resolveChain,
  saveChain,
  type ChainFacts,
  type WorkingChain
} from './approvalChainEngine';

/** Who a request acts as: the main role, another of their roles, or someone's delegation. */
export interface Acting {
  role: RoleId;
  delegation?: Delegation;
  /** Acting in a role lent by break-glass access ("breakGlass:<role>"). */
  breakGlass?: BreakGlassGrant;
}

/** Reads X-Acting-As ("role:accountant", "delegation:dlg-…"); a string is the refusal. */
export function actingFor(header: string | null, userId: string): Acting | string {
  const held = heldRoles(userId);
  if (!header) return held[0] ? { role: held[0] } : 'common.forbiddenAction';
  const [kind, id = ''] = header.split(/:(.*)/);
  if (kind === 'role') return held.includes(id as RoleId) ? { role: id as RoleId } : 'security.roles.err.notHeld';
  if (kind === 'breakGlass') {
    const grant = activeGrantFor(userId);
    return grant?.roles.includes(id as RoleId)
      ? { role: id as RoleId, breakGlass: grant }
      : 'security.breakGlass.err.ended';
  }
  const delegation = kind === 'delegation' ? usableDelegation(id, userId) : undefined;
  return delegation ? { role: delegation.role, delegation } : 'security.delegation.err.ended';
}

/**
 * Whether a call is part of what was delegated: the decisions of its areas and the reads listed for them, nothing
 * else (audit S-1). A read every member of staff makes is made as the delegate themselves (see openRead).
 */
export function delegationCovers(d: Delegation, domain: string, operation: string, isRead: boolean): boolean {
  if (!ruleFor(domain, operation, isRead) || !roleMayCall(d.role, domain, operation, isRead)) return false;
  return areasCover(d.areas, `${domain}.${operation}`, false);
}

/** A read every signed-in member of staff may make. */
export function openRead(domain: string, operation: string, isRead: boolean): boolean {
  const rule = isRead ? ruleFor(domain, operation, isRead) : undefined;
  // Open to all staff (the external auditor, ROL-02, is not staff).
  return (
    Boolean(rule) &&
    allowedRoles(rule!).filter((r) => !EXTERNAL_ROLES.includes(r)).length >= roles.length - EXTERNAL_ROLES.length
  );
}

type Kind = Exclude<LimitKind, 'quotationDiscount'> | 'boq' | 'materialRequest' | 'visit';
interface Facts {
  makers: (string | undefined)[];
  amount?: number;
  at?: string;
  discount?: number;
  /** Who took an earlier step of the approval. */
  steps?: (string | undefined)[];
  /** False on a step a limit does not govern (Accounts', Sales', the customer's). */
  governed?: boolean;
  /** What the approval policy reads of a purchase order. */
  order?: Pick<ChainFacts, 'project' | 'supplier' | 'advance' | 'poId'>;
}
interface Input {
  id?: string;
  code?: string;
  ids?: string[];
  items?: { kind: string; id: string }[];
  variationId?: string;
  approve?: boolean;
  note?: string;
  reason?: string;
  comment?: string;
}

/** The note a decision call carries (a rejection's reason or an approval's comment), for the chain history. */
const noteOf = (input: Input): string | undefined =>
  [input.note, input.reason, input.comment].find((v) => typeof v === 'string' && v.trim() !== '');

const ADMIN_ITEMS: Record<string, [Kind, string]> = {
  payment: ['payment', 'finance.decidePayments'],
  petty: ['pettyCash', 'finance.decidePetty'],
  invoice: ['invoice', 'finance.decideInvoices']
};

/** The records a call decides. */
function targets(name: string, input: Input): [Kind, string][] {
  const each = (kind: Kind): [Kind, string][] => (input.ids ?? []).map((id) => [kind, id]);
  const one = (kind: Kind): [Kind, string][] => [[kind, input.id ?? '']];
  switch (name) {
    case 'sales.approveQuotations':
      return each('quotation');
    case 'sales.rejectQuotation':
    case 'sales.reviewPaymentSchedule':
      return one('quotation');
    case 'workflow.advance':
      return quotations
        .filter((q) => q.dealId === input.id && q.paymentReview === 'gmPending')
        .map((q) => ['quotation', q.id]);
    case 'presales.approveBoq':
    case 'presales.rejectBoq':
      return [['boq', input.code ?? '']];
    case 'procurement.decidePurchaseRequests':
      return each('purchaseRequest');
    case 'procurement.decidePurchaseOrders':
      return each('purchaseOrder');
    case 'procurement.decideMaterialRequests':
      return each('materialRequest');
    case 'procurement.decideOperations':
      return (input.items ?? [])
        .filter((i) => i.kind === 'pr' || i.kind === 'po')
        .map((i) => [i.kind === 'pr' ? 'purchaseRequest' : 'purchaseOrder', i.id]);
    case 'finance.decidePayments':
      return each('payment');
    case 'finance.executePayment':
      return one('payment');
    case 'finance.decidePetty':
      return each('pettyCash');
    case 'finance.decideAdvances':
      return each('cashAdvance');
    case 'finance.decideClaims':
      return each('expenseClaim');
    case 'finance.decideInvoices':
      return each('invoice');
    case 'workspace.decideAdmin':
      return (input.items ?? []).flatMap((i) => (ADMIN_ITEMS[i.kind] ? [[ADMIN_ITEMS[i.kind][0], i.id]] : [])) as [
        Kind,
        string
      ][];
    case 'projects.reviewVariation':
      return [['variation', `${input.id}/${input.variationId}`]];
    case 'service.decideTicketQuote':
      return one('ticketQuote');
    case 'service.reviewVisitReport':
      return one('visit');
    default:
      return [];
  }
}

function facts(kind: Kind, id: string, name: string): Facts | undefined {
  const byId = <T extends { id: string }>(list: T[]) => list.find((x) => x.id === id);
  switch (kind) {
    case 'quotation': {
      const q = byId(quotations);
      const own = approvals.filter((a) => a.quotationId === id);
      const accounts = own
        .filter((a) => a.stage === 'accounts' && a.status === 'approved')
        .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))[0];
      return (
        q && {
          makers: [q.ownerId, ...(q.makers ?? [])],
          amount: q.total,
          discount: q.discount,
          at: own.find((a) => a.status === 'pending')?.requestedAt ?? q.createdAt,
          steps: name === 'sales.reviewPaymentSchedule' ? [] : [accounts?.decidedBy],
          governed: !own.some((a) => a.stage === 'accounts' && a.status === 'pending')
        }
      );
    }
    case 'boq': {
      const b = boqs.find((x) => x.code === id);
      return b && { makers: [b.submittedBy], at: b.firstSubmittedAt };
    }
    case 'purchaseRequest': {
      const r = byId(purchaseRequests);
      return (
        r && {
          makers: [r.requestedBy ?? materialRequests.find((m) => m.id === r.mrId)?.requestedBy],
          amount: r.value,
          at: r.createdAt
        }
      );
    }
    case 'purchaseOrder': {
      const o = byId(purchaseOrders);
      return (
        o && {
          makers: [o.requestedBy],
          amount: o.total,
          at: o.createdAt,
          order: { project: o.projectId || undefined, supplier: o.supplierId, advance: o.advancePercent, poId: o.id }
        }
      );
    }
    case 'materialRequest': {
      const m = byId(materialRequests);
      return m && { makers: [m.requestedBy], at: m.createdAt };
    }
    case 'payment': {
      const p = byId(payments);
      return (
        p && {
          makers: [p.by],
          amount: p.amount,
          at: p.date,
          steps: name === 'finance.executePayment' ? [p.approvedBy] : []
        }
      );
    }
    case 'pettyCash': {
      const c = byId(pettyCash);
      return c && { makers: [c.employeeId, ...(c.enteredBy ?? [])], amount: c.amount, at: c.date };
    }
    case 'cashAdvance': {
      const a = byId(cashAdvances);
      return a && { makers: [a.employeeId, a.requestedBy], amount: a.amount, at: a.createdAt };
    }
    case 'expenseClaim': {
      const c = byId(expenseClaims);
      return c && { makers: [c.employeeId, c.requestedBy], amount: c.total, at: c.createdAt };
    }
    case 'invoice': {
      const i = byId(invoices);
      return i && { makers: [i.createdBy, ...(i.editedBy ?? [])], amount: i.total, at: i.issueDate };
    }
    case 'variation': {
      const [projectId, variationId] = id.split('/');
      const v = projects.find((p) => p.id === projectId)?.variations.find((x) => x.id === variationId);
      // The GM's, Accounts' and Sales' steps are different people; Sales also records the customer's answer.
      const taken = v?.steps.filter(
        (s) => s.status === 'approved' && !(v.status === 'customerPending' && s.stage === 'sales')
      );
      return (
        v && {
          makers: [v.by, ...(v.makers ?? [])],
          amount: Math.abs(v.costImpact),
          steps: taken?.map((s) => s.by),
          governed: v.status === 'gmPending'
        }
      );
    }
    case 'ticketQuote': {
      const q = byId(tickets)?.quote;
      return q && { makers: [q.by], amount: q.total, at: q.at };
    }
    case 'visit': {
      const v = byId(preventiveVisits);
      return v && { makers: [v.doneBy], at: v.doneAt };
    }
  }
}

const ALWAYS_APPROVE = ['sales.approveQuotations', 'presales.approveBoq', 'workflow.advance', 'finance.executePayment'];

/**
 * What every approval is checked for before its own engine's rules (backend Core/Services/ApprovalGuard.php): the
 * limit of the approver's role and the cap of a delegation; a delegate never decides what the person they stand in
 * for raised (their own request the engines refuse, by person), nor, without "include pending items", what was raised
 * before the delegation started; and one person never takes two steps of one approval, whatever role each is taken in.
 */
export function guardApproval(name: string, rawInput: unknown, actorId: string, acting: Acting): ChainPlan {
  const plan: ChainPlan = { held: [], final: [] };
  const input = (rawInput ?? {}) as Input;
  const { delegation, role } = acting;
  const approve = ALWAYS_APPROVE.includes(name) || (!name.includes('.reject') && Boolean(input.approve));
  if (delegation && name === 'workspace.decideAdmin')
    (input.items ?? []).forEach((i) => {
      const [domain, operation] = (ADMIN_ITEMS[i.kind]?.[1] ?? 'none.none').split('.');
      if (!delegationCovers(delegation, domain, operation, false)) throw new Error('common.forbiddenAction');
    });
  // B4: the approvals inbox decides an order's material only for who may decide material approvals.
  if (
    name === 'procurement.decideOperations' &&
    (input.items ?? []).some((i) => i.kind === 'material') &&
    (!roleMayCall(role, 'procurement', 'decideMaterialApprovals', false) ||
      (delegation && !delegationCovers(delegation, 'procurement', 'decideMaterialApprovals', false)))
  )
    throw new Error('common.forbiddenAction');
  targets(name, input).forEach(([kind, id]) => {
    const f = facts(kind, id, name);
    if (!f) return;
    if (delegation && f.makers.includes(delegation.grantorId)) throw new Error('security.delegation.err.grantorOwn');
    if (delegation && !includesItem(delegation, f.at)) throw new Error('security.delegation.err.notIncluded');
    // ROL-06: the chain Settings › Approvals gives the kind, on the step a limit governs.
    const chain =
      f.governed !== false && name !== 'finance.executePayment' && name !== 'sales.reviewPaymentSchedule'
        ? resolveChain(kind as LimitKind, id, { amount: f.amount, discount: f.discount, ...f.order }, f.at)
        : null;
    if (!approve) {
      if (chain && rejects(name, input))
        plan.final.push(decideStep(chain, f.makers, actorId, role, false, delegation?.grantorId, noteOf(input)));
      return;
    }
    if (f.steps?.includes(actorId)) throw new Error('security.roles.err.twoSteps');
    if (name === 'finance.executePayment') return; // approved already
    if (delegation?.maxAmount !== undefined && f.amount !== undefined && f.amount > delegation.maxAmount)
      throw new Error('security.delegation.err.cap');
    if (chain) {
      // The chain takes the place of the single limit.
      const decided = decideStep(
        chain,
        f.makers.filter(Boolean),
        actorId,
        role,
        true,
        delegation?.grantorId,
        noteOf(input)
      );
      plan[decided.final ? 'final' : 'held'].push(decided);
      return;
    }
    // A limit governs the GM's or CEO's step, on a way in they may take; otherwise nobody could approve.
    if (f.governed === false) return;
    const [domain, operation] = name.split('.');
    const mayApprove = (list: RoleId[]) => list.some((r) => roleMayCall(r, domain, operation, false));
    if (f.amount !== undefined) ensureWithinLimit(kind as LimitKind, f.amount, f.at, role, mayApprove);
    if (f.discount !== undefined) ensureWithinLimit('quotationDiscount', f.discount, f.at, role, mayApprove);
  });
  return plan;
}

/**
 * The chain decisions of a call (ROL-06): those that leave their chain unfinished ("held": recorded at once, and the
 * record is taken out of the call) and those that finish or refuse it (recorded once the call succeeds).
 */
export interface ChainPlan {
  held: WorkingChain[];
  final: WorkingChain[];
}

/** ROL-06 (backend DelegationController::chains): each record's chain for the inbox, and the chains decided before. */
export function chainsFor(kind: LimitKind, ids: string[]): RecordChain[] {
  return ids.slice(0, 100).flatMap((id) => {
    const f = kind === 'quotationDiscount' ? undefined : facts(kind, id, '');
    if (!f) return [];
    const chain =
      f.governed !== false
        ? resolveChain(kind, id, { amount: f.amount, discount: f.discount, ...f.order }, f.at)
        : null;
    const view = chainView(chain, kind, id);
    return view ? [view] : [];
  });
}

/** A call that refuses the record (not one that only does not approve). */
const rejects = (name: string, input: Input) => name.includes('.reject') || input.approve === false;

export const recordChains = (chains: WorkingChain[]) => chains.forEach(saveChain);

const ITEM_KINDS: Record<string, string> = {
  pr: 'purchaseRequest',
  po: 'purchaseOrder',
  payment: 'payment',
  petty: 'pettyCash',
  invoice: 'invoice'
};

/**
 * Takes the held records out of a call that decides several, so the engine decides only the others. Undefined when
 * nothing is left: the call stops with the held steps (202).
 */
export function withoutHeld(rawInput: unknown, held: WorkingChain[]): unknown {
  const input = (rawInput ?? {}) as Input;
  const keys = held.map((c) => `${c.kind}:${c.recordId}`);
  const kind = held[0]?.kind ?? '';
  if (input.ids?.length) {
    const ids = input.ids.filter((id) => !keys.includes(`${kind}:${id}`));
    return ids.length ? { ...input, ids } : undefined;
  }
  if (input.items?.length) {
    const items = input.items.filter((i) => !keys.includes(`${ITEM_KINDS[i.kind] ?? '-'}:${i.id}`));
    return items.length ? { ...input, items } : undefined;
  }
  return undefined;
}

/** ROL-04: what a call decides, for the record of decisions taken on someone's behalf. */
export function decisionOf(name: string, rawInput: unknown): { approve: boolean; targets: [string, string][] } {
  const input = (rawInput ?? {}) as Input;
  return {
    approve: ALWAYS_APPROVE.includes(name) || (!name.includes('.reject') && Boolean(input.approve)),
    targets: targets(name, input)
  };
}

/** The step of a quotation each role decides, and the call it takes. */
const QUOTE_STAGE: Partial<Record<RoleId, ['accounts' | 'gm', string]>> = {
  accountant: ['accounts', 'sales.reviewPaymentSchedule'],
  gm: ['gm', 'sales.approveQuotations'],
  ceo: ['gm', 'sales.approveQuotations']
};

/**
 * ROL-04 (backend DelegationService::pending): what waits for the grantor that the delegate may decide now: in the
 * delegated areas, the grantor's role may decide it, neither of them raised it, it is within the cap and (without
 * "include pending items") it was raised once the delegation started. Empty once the delegation is not in force: the
 * items are the grantor's alone again.
 */
export function pendingForDelegation(d: Delegation, now = Date.now()): PendingItem[] {
  if (!inForce(d, now)) return [];
  const stage = QUOTE_STAGE[d.role];
  type Row = { id: string; code: string };
  const sources: [DelegationArea, Kind, string, () => Row[]][] = [
    ...(stage
      ? [
          [
            'quotations',
            'quotation',
            stage[1],
            () =>
              quotations.filter((q) =>
                approvals.some((a) => a.quotationId === q.id && a.stage === stage[0] && a.status === 'pending')
              )
          ] as [DelegationArea, Kind, string, () => Row[]]
        ]
      : []),
    [
      'boq',
      'boq',
      'presales.approveBoq',
      () => boqs.filter((b) => b.status === 'submitted').map((b) => ({ id: b.code, code: b.code }))
    ],
    [
      'purchasing',
      'purchaseRequest',
      'procurement.decidePurchaseRequests',
      () => purchaseRequests.filter((r) => r.status === 'pending')
    ],
    [
      'purchasing',
      'purchaseOrder',
      'procurement.decidePurchaseOrders',
      () => purchaseOrders.filter((o) => o.status === 'pendingApproval')
    ],
    [
      'purchasing',
      'materialRequest',
      'procurement.decideMaterialRequests',
      () => materialRequests.filter((m) => m.status === 'pending')
    ],
    [
      'payments',
      'payment',
      'finance.decidePayments',
      () => payments.filter((p) => p.direction === 'out' && p.status === 'pendingApproval')
    ],
    ['payments', 'pettyCash', 'finance.decidePetty', () => pettyCash.filter((c) => c.status === 'pending')],
    ['payments', 'cashAdvance', 'finance.decideAdvances', () => cashAdvances.filter((a) => a.status === 'pending')],
    ['payments', 'expenseClaim', 'finance.decideClaims', () => expenseClaims.filter((c) => c.status === 'pending')],
    ['invoices', 'invoice', 'finance.decideInvoices', () => invoices.filter((i) => i.status === 'pendingApproval')],
    [
      'service',
      'ticketQuote',
      'service.decideTicketQuote',
      () => tickets.filter((t) => t.quote?.status === 'pendingApproval')
    ],
    [
      'service',
      'visit',
      'service.reviewVisitReport',
      () => preventiveVisits.filter((v) => v.report?.review?.status === 'pending')
    ]
  ];
  return sources.flatMap(([area, kind, operation, rows]) => {
    const [domain, name] = operation.split('.');
    if (!d.areas.includes(area) || !delegationCovers(d, domain, name, false)) return [];
    return rows().flatMap((row) => {
      const f = facts(kind, row.id, operation);
      if (
        !f ||
        f.makers.includes(d.grantorId) ||
        f.makers.includes(d.delegateId) ||
        !includesItem(d, f.at) ||
        (d.maxAmount !== undefined && f.amount !== undefined && f.amount > d.maxAmount)
      )
        return [];
      return [
        {
          kind,
          id: row.id,
          code: row.code,
          area,
          operation,
          ...(f.amount === undefined ? {} : { amount: f.amount }),
          ...(f.at ? { raisedAt: new Date(f.at).toISOString() } : {})
        }
      ];
    });
  });
}
