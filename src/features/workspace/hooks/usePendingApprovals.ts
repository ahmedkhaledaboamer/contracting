import { useMemo } from 'react';

import { useDataScope } from '../../../hooks/useDataScope';
import { useApprovals } from '../../handoff/api';
import { usePermission } from '../../../hooks/usePermission';
import { useProjects, usePurchaseOrders, usePurchaseRequests } from '../../operations/api';
import { pendingTeams } from '../../projects/team';
import { opsRows, useCanDecide } from '../../procurement/opsRows';
import { useInvoices, useLeave, usePayments, usePetty } from '../../backoffice/api';
import { adminRows, useCanDecideAdmin } from '../adminRows';
import { useQuotationList } from '../../../hooks/useLookups';

/** Pending approvals the current role can see; drives the sidebar badge. */
export function usePendingApprovals(): number {
  const quotations = useQuotationList();
  const { data } = useApprovals();
  const inScope = useDataScope();
  const { can, role } = usePermission();
  const canDecide = useCanDecide();
  const prs = usePurchaseRequests();
  const pos = usePurchaseOrders();
  const ops = opsRows(prs.data ?? [], pos.data ?? []).filter((r) => r.status === 'pending' && canDecide(r.kind)).length;
  const quotes = useMemo(
    () =>
      can('sales', 'view') || can('management', 'approve')
        ? (data ?? []).filter((a) => {
            const q = quotations.find((x) => x.id === a.quotationId);
            return a.status === 'pending' && q && inScope(q);
          }).length
        : 0,
    [data, inScope, can, quotations]
  );
  const leave = useLeave();
  const petty = usePetty();
  const pays = usePayments();
  const invs = useInvoices();
  const canDecideAdmin = useCanDecideAdmin();
  const admin = adminRows(leave.data ?? [], petty.data ?? [], pays.data ?? [], invs.data ?? []).filter(
    (r) => r.status === 'pending' && canDecideAdmin(r)
  ).length;
  const projects = useProjects();
  const teams = role === 'technicalManager' ? pendingTeams(projects.data ?? []).length : 0;
  return quotes + ops + admin + teams;
}
