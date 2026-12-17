import type { Currency } from '../../types/domain';
import type { Invoice, LeaveRequest, Payment, PettyCash } from '../../types/backoffice';
import { usePermission } from '../../hooks/usePermission';
import { useProfileOf } from '../../hooks/useLookups';
import { leaveBlocker, leaveChain } from '../hr/complianceEngine';

type AdminKind = 'leave' | 'petty' | 'payment' | 'invoice';

export interface AdminRow {
  key: string;
  id: string;
  kind: AdminKind;
  code: string;
  value: number;
  currency: Currency;
  date: string;
  status: 'pending' | 'approved' | 'rejected';
  leaveStage?: LeaveRequest['approvalStage'];
  employeeId?: string;
  /** Who raised it (claimant and who entered the claim, payment requester, invoice maker and editors): never approvers. */
  raisedBy?: string[];
}

export function adminRows(
  leave: LeaveRequest[],
  petty: PettyCash[],
  payments: Payment[],
  invoices: Invoice[]
): AdminRow[] {
  return [
    // A cancelled request was withdrawn; nothing is left to approve.
    ...leave
      .filter(
        (r): r is LeaveRequest & { status: Exclude<LeaveRequest['status'], 'cancelled'> } => r.status !== 'cancelled'
      )
      .map((r): AdminRow => ({
        key: `lv-${r.id}`,
        id: r.id,
        kind: 'leave',
        code: r.code,
        value: r.days,
        currency: 'AED',
        date: r.from,
        status: r.status,
        leaveStage: r.approvalStage ?? 'departmentManager',
        employeeId: r.employeeId
      })),
    // A claim imported from the old system is history, not something to approve.
    ...petty.flatMap((r): AdminRow[] =>
      r.status === 'imported'
        ? []
        : [
            {
              key: `pc-${r.id}`,
              id: r.id,
              kind: 'petty',
              code: r.code,
              value: r.amount,
              currency: 'AED',
              date: r.date,
              status: r.status,
              employeeId: r.employeeId,
              raisedBy: [r.employeeId, ...(r.enteredBy ?? [])]
            }
          ]
    ),
    ...payments
      .filter((p) => p.direction === 'out')
      .map((r): AdminRow => ({
        key: `py-${r.id}`,
        id: r.id,
        kind: 'payment',
        code: r.code,
        value: r.amount,
        currency: r.currency,
        date: r.date,
        status: r.status === 'pendingApproval' ? 'pending' : r.status === 'rejected' ? 'rejected' : 'approved',
        raisedBy: [r.by]
      })),
    ...invoices.map((r): AdminRow => ({
      key: `iv-${r.id}`,
      id: r.id,
      kind: 'invoice',
      code: r.code,
      value: r.total,
      currency: r.currency,
      date: r.issueDate,
      status: r.status === 'pendingApproval' ? 'pending' : r.status === 'rejected' ? 'rejected' : 'approved',
      raisedBy: [...(r.createdBy ? [r.createdBy] : []), ...(r.editedBy ?? [])]
    }))
  ];
}

/** True when the signed-in user raised the item: maker-checker hands it to another approver. */
export const raisedByMe = (row: AdminRow, userId: string) => Boolean(row.raisedBy?.includes(userId));

/** The employee's department manager decides first; HR decides the second leave stage. Never your own item. */
export function useCanDecideAdmin() {
  const { can, role, user } = usePermission();
  const profileOf = useProfileOf();
  return (row: AdminRow) =>
    !raisedByMe(row, user.id) &&
    (row.kind === 'leave'
      ? !leaveBlocker(
          { approvalStage: row.leaveStage, employeeId: row.employeeId ?? '' },
          { id: user.id, role },
          leaveChain(row.employeeId ?? '', profileOf(row.employeeId ?? '')?.managerId)
        )
      : row.kind === 'payment'
        ? can('management', 'approve')
        : can('finance', 'approve'));
}
