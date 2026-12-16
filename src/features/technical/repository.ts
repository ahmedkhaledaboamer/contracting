import type {
  Checklist,
  IssueStatus,
  MaterialKit,
  MaterialRequest,
  SiteIssue,
  SiteReport,
  SiteVisit,
  Snag,
  SrfForm,
  TaskStatus,
  TechTask
} from '../../types/operations';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  allocationKeys,
  checklistKeys,
  costKeys,
  inventoryKeys,
  movementKeys,
  materialIssueKeys,
  materialKitKeys,
  srfFormKeys,
  materialRequestKeys,
  projectKeys,
  purchaseRequestKeys,
  siteReportKeys,
  siteVisitKeys,
  snagKeys,
  summaryKeys,
  taskKeys,
  workflowKeys
} from '../../lib/api/queryKeys';
import type { MaterialRequestInput, VisitCorrection } from '../operations/engine';
import type { SnagUpdate, TaskUpdate } from './engine';
import type { IssuedPdf } from '../documents/issuedPdf';

export const technicalContract = {
  listTasks: read<TechTask[]>('/technical/tasks'),
  listReports: read<SiteReport[]>('/technical/reports'),
  /** SRV-02: an approved site report as a server PDF. */
  siteReportPdf: read<IssuedPdf, { id: string }>('/technical/reports/:id/pdf'),
  listChecklists: read<Checklist[]>('/technical/checklists'),
  listSnags: read<Snag[]>('/technical/snags'),
  listVisits: read<SiteVisit[]>('/technical/visits'),
  /** Material the store issued to the site, without prices. */
  listMaterialIssues: read<SiteIssue[]>('/technical/material-issues'),

  /** SRF-03: material that goes together, for requests. */
  listMaterialKits: read<MaterialKit[]>('/technical/material-kits'),
  saveMaterialKits: write<MaterialKit[], { kits: (Omit<MaterialKit, 'id'> & { id?: string })[] }>(
    'PUT',
    '/technical/material-kits',
    [materialKitKeys.all]
  ),

  /** PRJ-06: each model's own waste percent (the rest take the setting's), for the over-BOQ preview; no stock. */
  listWastePercents: read<{ model: string; wastePercent: number }[]>('/technical/waste-percents'),

  /** SRF-03: the questions a material request asks for each system. */
  listSrfForms: read<SrfForm[]>('/technical/srf-forms'),
  /** A changed form gets the next version; requests already raised keep theirs. */
  saveSrfForms: write<SrfForm[], { forms: Pick<SrfForm, 'system' | 'fields'>[] }>('PUT', '/technical/srf-forms', [
    srfFormKeys.all
  ]),

  createTask: write<TechTask, Omit<TechTask, 'id' | 'code'>>('POST', '/technical/tasks', [
    taskKeys.all,
    ...summaryKeys
  ]),
  moveTask: write<null, { id: string; status: TaskStatus }>('PATCH', '/technical/tasks/:id/status', [
    taskKeys.all,
    ...summaryKeys
  ]),
  /** Title, assignee, priority, dates and links to the material, purchase request and order. */
  updateTask: write<TechTask, TaskUpdate & { id: string }>('PATCH', '/technical/tasks/:id', [
    taskKeys.all,
    projectKeys.all,
    ...summaryKeys
  ]),
  addReport: write<SiteReport, Omit<SiteReport, 'id' | 'code' | 'review'>>('POST', '/technical/reports', [
    siteReportKeys.all,
    projectKeys.all
  ]),
  reviewReport: write<SiteReport, { id: string; approve: boolean; reason?: string }>(
    'POST',
    '/technical/reports/:id/review',
    [siteReportKeys.all]
  ),
  setCheckItem: write<null, { id: string; itemId: string; state: Checklist['items'][number]['state'] }>(
    'PATCH',
    '/technical/checklists/:id/items/:itemId',
    [checklistKeys.all, projectKeys.all, workflowKeys.all]
  ),
  addSnag: write<Snag, Omit<Snag, 'id' | 'code'>>('POST', '/technical/snags', [snagKeys.all, projectKeys.all]),
  updateSnag: write<Snag, SnagUpdate & { id: string }>('PATCH', '/technical/snags/:id', [
    snagKeys.all,
    projectKeys.all
  ]),
  /** Adds a test to a checklist; an earlier testing approval goes back to pending. */
  addCheckItem: write<Checklist, { id: string; label: string; mandatory: boolean }>(
    'POST',
    '/technical/checklists/:id/items',
    [checklistKeys.all, projectKeys.all, workflowKeys.all]
  ),
  setSnagStatus: write<null, { id: string; status: IssueStatus }>('PATCH', '/technical/snags/:id/status', [
    snagKeys.all,
    projectKeys.all
  ]),
  checkIn: write<null, { employeeId: string; projectId: string }>('POST', '/technical/visits/check-in', [
    siteVisitKeys.all
  ]),
  checkOut: write<null, { employeeId: string }>('POST', '/technical/visits/check-out', [siteVisitKeys.all]),
  /** Corrects a visit's check-in / check-out times with a reason; the replaced times are kept. */
  correctVisit: write<SiteVisit, VisitCorrection>('POST', '/technical/visits/correct', [siteVisitKeys.all]),
  /** The site confirms what reached it; a shortage needs a note. */
  confirmMaterialIssue: write<SiteIssue, { id: string; lines?: { model: string; qty: number }[]; note?: string }>(
    'POST',
    '/technical/material-issues/:id/confirm',
    [materialIssueKeys.all, allocationKeys.all, projectKeys.all]
  ),
  /** The requester is the signed-in user, and costs come from our own records. It waits for approval. */
  createMaterialRequest: write<{ mr: MaterialRequest }, Omit<MaterialRequestInput, 'requestedBy'>>(
    'POST',
    '/technical/material-requests',
    [
      materialRequestKeys.all,
      purchaseRequestKeys.all,
      allocationKeys.all,
      inventoryKeys.all,
      movementKeys.all,
      costKeys.all,
      projectKeys.all,
      workflowKeys.all,
      ...summaryKeys
    ]
  )
};

export const technicalRepository = createRepository(technicalContract, apiClient, 'technical');
