import { useCallback } from 'react';
import type { DeptId, RoleId } from '../../types/domain';
import { usePermission } from '../../hooks/usePermission';
import { mayCall } from '../../lib/accessPolicy';
import {
  useMaterialRequestList,
  useProjectList,
  usePurchaseOrderList,
  usePurchaseRequestList
} from '../../hooks/useLookups';
import { useAllocations, useCostPostings, useGoodsReceipts, useRfqs } from './api';

interface Link {
  key: string;
  code?: string;
  dept: DeptId;
  to: string;
  /** Drill-down filters for the target list; `open` opens that record's details. */
  search?: Record<string, string>;
}

const none: never[] = [];

/** The list each link is read from. A link a role may not read is left out, so it never looks like a missing step. */
const READ_FROM: Record<string, [domain: string, operation: string]> = {
  mr: ['procurement', 'listMaterialRequests'],
  pr: ['procurement', 'listPurchaseRequests'],
  rfq: ['procurement', 'listRfqs'],
  comparison: ['procurement', 'listRfqs'],
  // The site team reads only orders delivered straight to site, which is not the whole chain.
  po: ['procurement', 'listPurchaseRequests'],
  stockIn: ['store', 'listReceipts'],
  allocation: ['store', 'listAllocations'],
  cost: ['store', 'listCostPostings']
};

const sees = (role: RoleId, key: string) => !READ_FROM[key] || mayCall(role, ...READ_FROM[key], true);

/**
 * Project → MR → PR → RFQ → Comparison → PO → Stock In → Allocation → Cost, for one material request.
 * Built from the lists the procurement and store screens already load, so it adds no request per row.
 */
export function useChainLinks() {
  const { role } = usePermission();
  const materialRequests = useMaterialRequestList();
  const projects = useProjectList();
  const purchaseRequests = usePurchaseRequestList();
  const purchaseOrders = usePurchaseOrderList();
  const rfqs = useRfqs().data ?? none;
  const goodsReceipts = useGoodsReceipts().data ?? none;
  const allocations = useAllocations().data ?? none;
  const costPostings = useCostPostings().data ?? none;

  return useCallback(
    (mrId: string): Link[] => {
      const mr = materialRequests.find((m) => m.id === mrId);
      const project = projects.find((p) => p.id === mr?.projectId);
      const pr = purchaseRequests.find((x) => x.mrId === mrId);
      const rfq = rfqs.find((x) => x.mrId === mrId);
      const po = purchaseOrders.find((x) => x.mrId === mrId);
      const grn = goodsReceipts.find((x) => x.mrId === mrId);
      const alloc = allocations.find((x) => x.mrId === mrId);
      const cost = alloc ? costPostings.find((c) => c.sourceCode === alloc.code) : undefined;
      return [
        {
          key: 'project',
          code: project?.code,
          dept: 'projects',
          to: project ? `/projects/${project.id}` : '/projects'
        },
        {
          key: 'mr',
          code: mr?.code,
          dept: 'technical',
          to: '/technical/material-requests',
          search: mr ? { open: mr.id } : undefined
        },
        {
          key: 'pr',
          code: pr?.code,
          dept: 'procurement',
          to: '/procurement/requests',
          search: pr ? { open: pr.id } : undefined
        },
        {
          key: 'rfq',
          code: rfq?.code,
          dept: 'procurement',
          to: '/procurement/rfqs',
          search: rfq ? { open: rfq.id } : undefined
        },
        {
          key: 'comparison',
          code: rfq && rfq.quotes.length ? `${rfq.quotes.length}×` : undefined,
          dept: 'procurement',
          to: '/procurement/rfqs',
          search: rfq ? { open: rfq.id } : undefined
        },
        {
          key: 'po',
          code: po?.code,
          dept: 'procurement',
          to: '/procurement/orders',
          search: po ? { open: po.id } : undefined
        },
        {
          key: 'stockIn',
          code: grn?.code,
          dept: 'procurement',
          to: '/store/stock-in',
          search: grn ? { open: grn.id } : undefined
        },
        {
          key: 'allocation',
          code: alloc?.code,
          dept: 'procurement',
          to: '/store/allocations',
          search: alloc ? { open: alloc.id } : undefined
        },
        {
          key: 'cost',
          code: cost?.code,
          dept: 'finance',
          to: project ? `/projects/${project.id}` : '/projects',
          search: project && cost ? { tab: 'financials', open: cost.id } : undefined
        }
      ].filter((link) => sees(role, link.key)) as Link[];
    },
    [role, materialRequests, projects, purchaseRequests, rfqs, purchaseOrders, goodsReceipts, allocations, costPostings]
  );
}

/** Compact progress for table rows: how many links of the chain exist. */
export function useChainProgress() {
  const links = useChainLinks();
  return useCallback((mrId: string) => links(mrId).filter((l) => l.code).length, [links]);
}
