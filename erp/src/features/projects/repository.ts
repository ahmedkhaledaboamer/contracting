import type { VariationBoqInput } from '../operations/engine';
import type { MaterialReconciliation } from './reconciliation';
import type {
  CoordinationLog,
  DelayRecord,
  IssueStatus,
  LaborCostEntry,
  MemberAvailability,
  Project,
  ProjectDocument,
  ProjectIssue,
  ProjectStatus,
  Variation
} from '../../types/operations';
import type { ProjectHandoff } from '../../types/records';
import type { PublicLinkSummary } from '../../types/portal';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  accountingKeys,
  alertsLogKeys,
  checklistKeys,
  clientKeys,
  handoffKeys,
  invoiceKeys,
  materialRequestKeys,
  projectKeys,
  summaryKeys,
  taskKeys,
  workflowKeys
} from '../../lib/api/queryKeys';
import type {
  DelayRecordInput,
  EstimateInput,
  NewProjectDocument,
  RegisterInput,
  ScheduleChangeInput
} from '../operations/engine';
import type { ChangeHistoryEntry } from '../../types/history';
import type { ProjectProfitabilityView } from './costing';
import type { TeamInput } from './team';
import type { LaborInput, LaborRate } from '../labor/engine';
import type { ProjectDetailsInput } from './engine';

const projectOnly = [projectKeys.all];
const projectAndSummary = [projectKeys.all, workflowKeys.all, ...summaryKeys];
const laborAndBooks = [projectKeys.all, accountingKeys.all];

export const projectsContract = {
  list: read<Project[]>('/projects'),
  get: read<Project, { id: string }>('/projects/:id'),
  listUnregistered: read<ProjectHandoff[]>('/projects/unregistered'),
  /** HR leave and current load for the dates, read-only, to pick a team. */
  availability: read<MemberAvailability[], { from: string; to: string; projectId?: string }>('/projects/availability'),
  /** Contract value, recognised revenue and every cost line with its source record, against the budget. */
  profitability: read<ProjectProfitabilityView, { id: string }>('/projects/:id/profitability'),
  /** PRJ-06: planned (with the waste allowance) against issued, returned, consumed and installed, per model. */
  materialReconciliation: read<MaterialReconciliation, { id: string }>('/projects/:id/material-reconciliation'),
  /** Version history of budget, estimate, variation and payment changes on the project. */
  history: read<ChangeHistoryEntry[], { id: string }>('/projects/:id/history'),
  /** Labour timesheet entries (submitted, posted, rejected), optionally for one project. */
  listLabor: read<LaborCostEntry[], { projectId?: string }>('/projects/labor'),
  /** Hourly cost rates of the technical and project staff (from HR salary, else the role default). */
  laborRates: read<LaborRate[]>('/projects/labor/rates'),
  /** Logs hours for the Project Manager's approval. */
  submitLabor: write<LaborCostEntry, Omit<LaborInput, 'projectId'> & { id: string }>(
    'POST',
    '/projects/:id/labor',
    laborAndBooks
  ),
  /** Approve (posts to the project cost and the ledger) or reject with a reason. */
  reviewLabor: write<LaborCostEntry, { id: string; laborId: string; approve: boolean; reason?: string }>(
    'POST',
    '/projects/:id/labor/:laborId/review',
    laborAndBooks
  ),

  register: write<Project, RegisterInput>('POST', '/projects', [
    handoffKeys.all,
    clientKeys.all,
    checklistKeys.all,
    materialRequestKeys.all,
    invoiceKeys.all,
    ...projectAndSummary
  ]),
  reschedulePhase: write<null, { id: string } & ScheduleChangeInput>(
    'POST',
    '/projects/:id/phases/:phaseId/reschedule',
    projectAndSummary
  ),
  /** Technical Manager, then the GM when the project's end moves. */
  reviewSchedule: write<null, { id: string; changeId: string; approve: boolean; comment?: string }>(
    'POST',
    '/projects/:id/schedule-changes/:changeId/review',
    projectAndSummary
  ),
  setMaterialPlan: write<null, { id: string; items: { boqItemId: string; phaseId: string; leadDays: number }[] }>(
    'PATCH',
    '/projects/:id/material-plan',
    projectOnly
  ),
  addMilestone: write<null, { id: string; name: string; date: string; reason?: string }>(
    'POST',
    '/projects/:id/milestones',
    projectOnly
  ),
  updateMilestone: write<Project, { id: string; milestoneId: string; name: string; date: string; reason?: string }>(
    'PATCH',
    '/projects/:id/milestones/:milestoneId',
    projectOnly
  ),
  removeMilestone: write<Project, { id: string; milestoneId: string; reason?: string }>(
    'DELETE',
    '/projects/:id/milestones/:milestoneId',
    projectOnly
  ),
  /** Title, planned dates and Project Manager. */
  updateDetails: write<Project, ProjectDetailsInput & { id: string }>('PATCH', '/projects/:id', projectAndSummary),
  toggleMilestone: write<null, { id: string; milestoneId: string }>(
    'POST',
    '/projects/:id/milestones/:milestoneId/toggle',
    projectOnly
  ),
  setAreaProgress: write<
    null,
    { id: string; areaId: string; percent: number; boqItemId?: string; executedQty?: number }
  >('PATCH', '/projects/:id/areas/:areaId', projectAndSummary),
  reviewProgress: write<null, { id: string; submissionId: string; approve: boolean; comment?: string }>(
    'POST',
    '/projects/:id/progress/:submissionId/review',
    projectAndSummary
  ),
  reviewQc: write<null, { id: string; approve: boolean; reason?: string }>('POST', '/projects/:id/qc-review', [
    checklistKeys.all,
    ...projectAndSummary
  ]),
  createVariation: write<
    Variation,
    {
      id: string;
      description: string;
      costImpact: number;
      budgetImpact?: number;
      timeImpactDays: number;
      paymentSchedule?: Project['paymentTerms'];
      spread?: boolean;
      boqLines?: VariationBoqInput[];
    }
  >('POST', '/projects/:id/variations', projectAndSummary),
  updateVariation: write<
    null,
    {
      id: string;
      variationId: string;
      description: string;
      costImpact: number;
      budgetImpact?: number;
      timeImpactDays: number;
      paymentSchedule?: Project['paymentTerms'];
      spread?: boolean;
      boqLines?: VariationBoqInput[];
    }
  >('PATCH', '/projects/:id/variations/:variationId', projectAndSummary),
  reviewVariation: write<
    null,
    { id: string; variationId: string; stage: Variation['steps'][number]['stage']; approve: boolean; comment?: string }
  >('POST', '/projects/:id/variations/:variationId/review', projectAndSummary),
  /** Revises the working cost estimate with a reason; the baseline stays frozen. */
  reviseEstimate: write<null, EstimateInput & { id: string }>('PATCH', '/projects/:id/estimate', projectOnly),
  setStatus: write<null, { id: string; status: ProjectStatus; reason?: string }>(
    'PATCH',
    '/projects/:id/status',
    projectAndSummary
  ),
  addLog: write<null, { id: string; entry: Omit<CoordinationLog, 'id' | 'by'> }>(
    'POST',
    '/projects/:id/logs',
    projectOnly
  ),
  addIssue: write<null, { id: string; entry: Omit<ProjectIssue, 'id' | 'code'> }>(
    'POST',
    '/projects/:id/issues',
    projectOnly
  ),
  setIssueStatus: write<null, { id: string; issueId: string; status: IssueStatus }>(
    'PATCH',
    '/projects/:id/issues/:issueId',
    projectOnly
  ),
  proposeTeam: write<null, TeamInput & { id: string; note?: string }>('POST', '/projects/:id/team', projectAndSummary),
  decideTeam: write<null, { id: string; approve: boolean; reason?: string }>(
    'POST',
    '/projects/:id/team/decision',
    projectAndSummary
  ),
  /** PRJ-02: the planner submits the baseline; the Technical Manager approves (freezes) or rejects it. */
  submitBaseline: write<Project, { id: string; note?: string }>(
    'POST',
    '/projects/:id/baseline/submit',
    projectAndSummary
  ),
  reviewBaseline: write<Project, { id: string; approve: boolean; comment?: string }>(
    'POST',
    '/projects/:id/baseline/review',
    projectAndSummary
  ),
  /** PRJ-02: material before the baseline is approved, within the items and value the exception states. */
  requestEarlyProcurement: write<
    Project,
    { id: string; reason: string; items: { model: string; qty: number }[]; limit?: number }
  >('POST', '/projects/:id/early-procurement', projectAndSummary),
  reviewEarlyProcurement: write<Project, { id: string; exceptionId: string; approve: boolean; comment?: string }>(
    'POST',
    '/projects/:id/early-procurement/:exceptionId/review',
    projectAndSummary
  ),
  setDelayRecord: write<DelayRecord, DelayRecordInput & { id: string; taskId: string }>(
    'PUT',
    '/projects/:id/delays/:taskId',
    [projectKeys.all, taskKeys.all, alertsLogKeys.all]
  ),
  /** Uploads a document with its file; the same title again is its next revision. */
  addDocument: write<ProjectDocument, { id: string } & NewProjectDocument>(
    'POST',
    '/projects/:id/documents',
    projectOnly
  ),
  /** Sends the client the handover certificate to e-sign: SMS for individuals, email for companies. */
  sendHandoverLink: write<PublicLinkSummary, { id: string }>('POST', '/projects/:id/handover-link', projectOnly)
};

export const projectsRepository = createRepository(projectsContract, apiClient, 'projects');
