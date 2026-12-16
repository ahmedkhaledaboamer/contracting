import type {
  DailyReport,
  Equipment,
  EquipmentCosts,
  EquipmentDetails,
  EquipmentLog,
  HseIncident,
  IncidentDetails,
  InspectionRequest,
  Ncr,
  NcrDetails,
  PermitToWork,
  SiteProject,
  ToolboxTalk
} from '../../types/site';
import { apiClient, createRepository, read, write } from '../../lib/api';
import { dailyReportKeys, equipmentKeys, hseKeys, inspectionKeys } from '../../lib/api/queryKeys';
import type {
  DailyReportInput,
  DailyReportUpdate,
  EquipmentInput,
  IncidentInput,
  InspectionDecision,
  InspectionInput,
  NcrInput,
  PermitInput,
  ReviewInput,
  ToolboxTalkInput
} from './engine';
import type { LogInput, MoveInput } from './equipmentRules';

/** The Site Operations API: equipment and plant, daily site reports, HSE, inspection requests and NCRs. */
export const siteContract = {
  /** Project codes and names for the site screens' pickers (no money). */
  listSiteProjects: read<SiteProject[]>('/site/projects'),

  /* Equipment and plant: the register, its movements, the daily usage logs and their cost per project. */
  listEquipment: read<Equipment[]>('/site/equipment'),
  createEquipment: write<Equipment, EquipmentInput>('POST', '/site/equipment', [equipmentKeys.all]),
  updateEquipment: write<Equipment, { id: string } & EquipmentDetails>('PATCH', '/site/equipment/:id', [
    equipmentKeys.all
  ]),
  /** Allocate, return to the yard, maintenance, off-hire or retire; kept as the plant's history. */
  moveEquipment: write<Equipment, { id: string } & MoveInput>('POST', '/site/equipment/:id/move', [equipmentKeys.all]),
  listEquipmentLogs: read<EquipmentLog[]>('/site/equipment-logs'),
  addEquipmentLog: write<EquipmentLog, LogInput>('POST', '/site/equipment-logs', [equipmentKeys.all]),
  equipmentCosts: read<EquipmentCosts>('/site/equipment-costs'),

  /* Daily site reports: one per project and day, written on site and approved (or returned) by the managers. */
  listDailyReports: read<DailyReport[]>('/site/daily-reports'),
  createDailyReport: write<DailyReport, DailyReportInput>('POST', '/site/daily-reports', [dailyReportKeys.all]),
  updateDailyReport: write<DailyReport, { id: string } & DailyReportUpdate>('PATCH', '/site/daily-reports/:id', [
    dailyReportKeys.all
  ]),
  submitDailyReport: write<DailyReport, { id: string }>('POST', '/site/daily-reports/:id/submit', [
    dailyReportKeys.all
  ]),
  /** Approve, or return to the author with the reason. */
  reviewDailyReport: write<DailyReport, { id: string } & ReviewInput>('POST', '/site/daily-reports/:id/review', [
    dailyReportKeys.all
  ]),

  /* HSE: incidents (reported on site, closed by the managers), toolbox talks and permits to work. */
  listIncidents: read<HseIncident[]>('/site/hse/incidents'),
  reportIncident: write<HseIncident, IncidentInput>('POST', '/site/hse/incidents', [hseKeys.all]),
  updateIncident: write<HseIncident, { id: string } & IncidentDetails>('PATCH', '/site/hse/incidents/:id', [
    hseKeys.all
  ]),
  closeIncident: write<HseIncident, { id: string }>('POST', '/site/hse/incidents/:id/close', [hseKeys.all]),
  listToolboxTalks: read<ToolboxTalk[]>('/site/hse/toolbox-talks'),
  recordToolboxTalk: write<ToolboxTalk, ToolboxTalkInput>('POST', '/site/hse/toolbox-talks', [hseKeys.all]),
  listPermits: read<PermitToWork[]>('/site/hse/permits'),
  requestPermit: write<PermitToWork, PermitInput>('POST', '/site/hse/permits', [hseKeys.all]),
  /** Approve, or reject with the reason. */
  decidePermit: write<PermitToWork, { id: string } & ReviewInput>('POST', '/site/hse/permits/:id/decide', [
    hseKeys.all
  ]),
  closePermit: write<PermitToWork, { id: string; note?: string }>('POST', '/site/hse/permits/:id/close', [hseKeys.all]),

  /* Inspection requests to the consultant (and their re-inspection) and non-conformance reports. */
  listInspections: read<InspectionRequest[]>('/site/inspections'),
  createInspection: write<InspectionRequest, InspectionInput>('POST', '/site/inspections', [inspectionKeys.all]),
  /** Records the consultant's decision. */
  decideInspection: write<InspectionRequest, { id: string } & InspectionDecision>(
    'POST',
    '/site/inspections/:id/decide',
    [inspectionKeys.all]
  ),
  cancelInspection: write<InspectionRequest, { id: string; reason?: string }>('POST', '/site/inspections/:id/cancel', [
    inspectionKeys.all
  ]),
  listNcrs: read<Ncr[]>('/site/ncrs'),
  createNcr: write<Ncr, NcrInput>('POST', '/site/ncrs', [inspectionKeys.all]),
  updateNcr: write<Ncr, { id: string } & NcrDetails>('PATCH', '/site/ncrs/:id', [inspectionKeys.all]),
  closeNcr: write<Ncr, { id: string }>('POST', '/site/ncrs/:id/close', [inspectionKeys.all])
};

export const siteRepository = createRepository(siteContract, apiClient, 'site');
