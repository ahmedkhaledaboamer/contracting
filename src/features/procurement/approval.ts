import type { RoleId } from '../../types/domain';
import type { MaterialRequest, Project, PurchaseOrder } from '../../types/operations';

/** Roles that may approve purchase requests, purchase orders, material approvals and stock returns. */
export const PROCUREMENT_APPROVERS: readonly RoleId[] = ['procurementManager', 'ceo', 'gm'];

/**
 * Segregation of duties: only a procurement approver decides, and never on a request they raised themselves.
 * Returns the translation key of the reason, or undefined when the decision is allowed.
 */
export function procurementDecisionBlocker(
  role: RoleId | undefined,
  actorId: string,
  requestedBy?: string
): string | undefined {
  if (!role || !PROCUREMENT_APPROVERS.includes(role)) return 'proc.rules.approverOnly';
  if (requestedBy && requestedBy === actorId) return 'proc.rules.ownRequest';
  return undefined;
}

/** An order's decision; an emergency one, placed without an RFQ, takes the GM or CEO. */
export function purchaseOrderBlocker(
  po: Pick<PurchaseOrder, 'requestedBy' | 'route'>,
  role: RoleId | undefined,
  actorId: string
): string | undefined {
  const blocked = procurementDecisionBlocker(role, actorId, po.requestedBy);
  if (blocked) return blocked;
  return po.route === 'emergency' && role !== 'gm' && role !== 'ceo' ? 'proc.emergency.err.approver' : undefined;
}

const MR_APPROVERS: RoleId[] = ['projectManager', 'technicalManager', 'ceo', 'gm'];
/** SRV-01: parts for a ticket or a visit. */
const PARTS_APPROVERS: RoleId[] = ['maintenanceManager', 'technicalManager', 'ceo', 'gm'];

/**
 * Why someone may not decide a material request: the Project Manager only for his own projects and never more than the
 * BOQ still needs; nobody decides his own.
 */
export function materialRequestBlocker(
  mr: Pick<MaterialRequest, 'requestedBy' | 'overBoq' | 'ticketId' | 'visitId'>,
  project: Pick<Project, 'pmId'> | undefined,
  role: RoleId | undefined,
  actorId: string,
  approve = true
): string | undefined {
  const approvers = mr.ticketId || mr.visitId ? PARTS_APPROVERS : MR_APPROVERS;
  if (!role || !approvers.includes(role)) return 'common.forbiddenAction';
  if (role === 'projectManager' && project?.pmId !== actorId) return 'common.forbiddenAction';
  if (mr.requestedBy === actorId) return 'proc.rules.ownRequest';
  if (approve && mr.overBoq && role === 'projectManager') return 'proc.mr.err.overBoqApprover';
  return undefined;
}
