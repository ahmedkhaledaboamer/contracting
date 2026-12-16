import type { MockImplementation } from '../lib/api';
import type { siteContract } from '../features/site/repository';
import {
  addEquipmentLog,
  cancelInspection,
  closeIncident,
  closeNcr,
  closePermit,
  createDailyReport,
  createEquipment,
  createInspection,
  createNcr,
  decideInspection,
  decidePermit,
  equipmentCosts,
  listDailyReports,
  listEquipment,
  listEquipmentLogs,
  listIncidents,
  listInspections,
  listNcrs,
  listPermits,
  listSiteProjects,
  listToolboxTalks,
  moveEquipment,
  recordToolboxTalk,
  reportIncident,
  requestPermit,
  reviewDailyReport,
  submitDailyReport,
  updateDailyReport,
  updateEquipment,
  updateIncident,
  updateNcr
} from '../features/site/engine';

/** The in-browser implementation of the Site Operations API (src/features/site). */
export const siteMock: MockImplementation<typeof siteContract> = {
  listSiteProjects: () => listSiteProjects(),

  listEquipment: (_input, { actorId }) => listEquipment(actorId),
  createEquipment: (input, { actorId }) => createEquipment(input, actorId),
  updateEquipment: ({ id, ...input }, { actorId }) => updateEquipment(id, input, actorId),
  moveEquipment: ({ id, ...input }, { actorId }) => moveEquipment(id, input, actorId),
  listEquipmentLogs: (_input, { actorId }) => listEquipmentLogs(actorId),
  addEquipmentLog: (input, { actorId }) => addEquipmentLog(input, actorId),
  equipmentCosts: () => equipmentCosts(),

  listDailyReports: () => listDailyReports(),
  createDailyReport: (input, { actorId }) => createDailyReport(input, actorId),
  updateDailyReport: ({ id, ...input }, { actorId }) => updateDailyReport(id, input, actorId),
  submitDailyReport: ({ id }, { actorId }) => submitDailyReport(id, actorId),
  reviewDailyReport: ({ id, ...input }, { actorId }) => reviewDailyReport(id, input, actorId),

  listIncidents: () => listIncidents(),
  reportIncident: (input, { actorId }) => reportIncident(input, actorId),
  updateIncident: ({ id, ...input }, { actorId }) => updateIncident(id, input, actorId),
  closeIncident: ({ id }, { actorId }) => closeIncident(id, actorId),
  listToolboxTalks: () => listToolboxTalks(),
  recordToolboxTalk: (input, { actorId }) => recordToolboxTalk(input, actorId),
  listPermits: () => listPermits(),
  requestPermit: (input, { actorId }) => requestPermit(input, actorId),
  decidePermit: ({ id, ...input }, { actorId }) => decidePermit(id, input, actorId),
  closePermit: ({ id, ...input }, { actorId }) => closePermit(id, input, actorId),

  listInspections: () => listInspections(),
  createInspection: (input, { actorId }) => createInspection(input, actorId),
  decideInspection: ({ id, ...input }, { actorId }) => decideInspection(id, input, actorId),
  cancelInspection: ({ id, ...input }, { actorId }) => cancelInspection(id, input, actorId),
  listNcrs: () => listNcrs(),
  createNcr: (input, { actorId }) => createNcr(input, actorId),
  updateNcr: ({ id, ...input }, { actorId }) => updateNcr(id, input, actorId),
  closeNcr: ({ id }, { actorId }) => closeNcr(id, actorId)
};
