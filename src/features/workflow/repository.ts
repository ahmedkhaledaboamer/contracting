import type { WorkflowCase } from '../../types/domain';
import type { AmcContract, Invoice } from '../../types/backoffice';
import type { MaterialRequest, Project, PurchaseOrder, PurchaseRequest } from '../../types/operations';
import { apiClient, createRepository, read, write } from '../../lib/api';
import { allModuleKeys } from '../../lib/api/queryKeys';

export interface CaseFacts {
  project?: Project;
  mr?: MaterialRequest;
  po?: PurchaseOrder;
  pr?: PurchaseRequest;
  testsDone: number;
  testsTotal: number;
  invoice?: Invoice;
  amc?: AmcContract;
}

export const workflowContract = {
  listCases: read<WorkflowCase[]>('/workflow/cases'),
  getFacts: read<CaseFacts, { id: string }>('/workflow/cases/:id/facts'),
  advance: write<null, { id: string }>('POST', '/workflow/cases/:id/advance', allModuleKeys)
};

export const workflowRepository = createRepository(workflowContract, apiClient, 'workflow');
