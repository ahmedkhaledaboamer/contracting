import type { MockImplementation } from '../lib/api';
import type { contractingContract } from '../features/contracting/repository';
import {
  approveSubcontractCertificate,
  billSubcontractCertificate,
  cancelGuarantee,
  certifyIpc,
  claimGuarantee,
  createIpc,
  createSubcontract,
  createSubcontractCertificate,
  createSubcontractor,
  extendGuarantee,
  invoiceIpc,
  listGuarantees,
  listIpcs,
  listSubcontractCertificates,
  listSubcontractors,
  listSubcontracts,
  listTenders,
  registerGuarantee,
  rejectIpc,
  rejectSubcontractCertificate,
  releaseGuarantee,
  reopenIpc,
  setSubcontractStatus,
  submitIpc,
  updateIpc,
  updateSubcontract,
  updateSubcontractCertificate,
  updateSubcontractor
} from '../features/contracting/engine';

/**
 * The in-browser implementation of the Contracting API (src/features/contracting). The engine keeps every rule and
 * reads the numbers it is sent as numbers; a refusal is a message key the screen translates.
 */
export const contractingMock: MockImplementation<typeof contractingContract> = {
  listIpcs: (_input, { actorId }) => listIpcs(actorId),
  createIpc: (input, { actorId }) => createIpc(input, actorId),
  updateIpc: (input, { actorId }) => updateIpc(input, actorId),
  submitIpc: ({ id }, { actorId }) => submitIpc(id, actorId),
  certifyIpc: (input, { actorId }) => certifyIpc(input, actorId),
  rejectIpc: ({ id, reason }, { actorId }) => rejectIpc(id, reason, actorId),
  reopenIpc: ({ id }, { actorId }) => reopenIpc(id, actorId),
  invoiceIpc: ({ id }, { actorId }) => invoiceIpc(id, actorId),

  listSubcontractors: () => listSubcontractors(),
  createSubcontractor: (input, { actorId }) => createSubcontractor(input, actorId),
  updateSubcontractor: (input, { actorId }) => updateSubcontractor(input, actorId),
  listSubcontracts: (_input, { actorId }) => listSubcontracts(actorId),
  createSubcontract: (input, { actorId }) => createSubcontract(input, actorId),
  updateSubcontract: (input, { actorId }) => updateSubcontract(input, actorId),
  setSubcontractStatus: (input, { actorId }) => setSubcontractStatus(input, actorId),
  listSubcontractCertificates: (_input, { actorId }) => listSubcontractCertificates(actorId),
  createSubcontractCertificate: (input, { actorId }) => createSubcontractCertificate(input, actorId),
  updateSubcontractCertificate: (input, { actorId }) => updateSubcontractCertificate(input, actorId),
  approveSubcontractCertificate: ({ id }, { actorId }) => approveSubcontractCertificate(id, actorId),
  rejectSubcontractCertificate: ({ id, reason }, { actorId }) => rejectSubcontractCertificate(id, reason, actorId),
  billSubcontractCertificate: ({ id }, { actorId }) => billSubcontractCertificate(id, actorId),

  listGuarantees: (_input, { actorId }) => listGuarantees(actorId),
  listTenders: () => listTenders(),
  registerGuarantee: (input, { actorId }) => registerGuarantee(input, actorId),
  extendGuarantee: (input, { actorId }) => extendGuarantee(input, actorId),
  releaseGuarantee: (input, { actorId }) => releaseGuarantee(input, actorId),
  claimGuarantee: (input, { actorId }) => claimGuarantee(input, actorId),
  cancelGuarantee: (input, { actorId }) => cancelGuarantee(input, actorId)
};
