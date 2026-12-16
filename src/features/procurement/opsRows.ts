import type { Currency } from '../../types/domain';
import type { PurchaseOrder, PurchaseRequest } from '../../types/operations';
import { usePermission } from '../../hooks/usePermission';

export type OpsKind = 'pr' | 'po' | 'material';

export interface OpsRow {
  key: string;
  id: string;
  kind: OpsKind;
  code: string;
  projectId: string;
  value: number;
  currency: Currency;
  date: string;
  status: string;
}

export function opsRows(prs: PurchaseRequest[], pos: PurchaseOrder[]): OpsRow[] {
  return [
    // A draft (e.g. raised by minimum stock) is not in anyone's queue until it is submitted.
    ...prs
      .filter((r) => r.status !== 'draft')
      .map((r): OpsRow => ({
        key: `pr-${r.id}`,
        id: r.id,
        kind: 'pr',
        code: r.code,
        projectId: r.projectId,
        value: r.value,
        currency: r.currency,
        date: r.createdAt,
        status: r.status === 'pending' ? 'pending' : r.status === 'rejected' ? 'rejected' : 'approved'
      })),
    ...pos.map((o): OpsRow => ({
      key: `po-${o.id}`,
      id: o.id,
      kind: 'po',
      code: o.code,
      projectId: o.projectId,
      value: o.total,
      currency: o.currency,
      date: o.createdAt,
      status: o.status === 'pendingApproval' ? 'pending' : o.status
    })),
    ...pos
      .filter((o) => o.delivery !== 'ordered')
      .map((o): OpsRow => ({
        key: `mat-${o.id}`,
        id: o.id,
        kind: 'material',
        code: o.code,
        projectId: o.projectId,
        value: o.total,
        currency: o.currency,
        date: o.createdAt,
        status: o.materialApproval
      }))
  ];
}

/** Who decides each kind: Procurement the PR, Management the PO, Technical the delivered material. */
export function useCanDecide() {
  const { can } = usePermission();
  return (kind: OpsKind) =>
    kind === 'pr'
      ? can('procurement', 'approve') || can('management', 'approve')
      : kind === 'po'
        ? can('management', 'approve')
        : can('technical', 'approve');
}
