import type { SystemId } from '../../types/domain';
import type {
  AmcContract,
  DeviceRecord,
  PreventiveVisit,
  ServiceCost,
  ServicePartsRequest,
  ServiceProfitRow,
  Ticket,
  TicketQuoteLine
} from '../../types/backoffice';
import type { ServicePartsInput } from '../operations/engine';
import type { ServiceCostInput } from './serviceCosts';
import type { IssuedPdf } from '../documents/issuedPdf';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  allocationKeys,
  amcKeys,
  clientKeys,
  deviceKeys,
  inventoryKeys,
  invoiceKeys,
  materialRequestKeys,
  preventiveKeys,
  purchaseRequestKeys,
  serviceCostKeys,
  servicePartKeys,
  summaryKeys,
  ticketKeys,
  workflowKeys
} from '../../lib/api/queryKeys';
import type {
  AmcEditInput,
  AmcInput,
  AmcRenewInput,
  CallTicketInput,
  CloseTicketInput,
  DeviceInput,
  ReplaceDeviceInput,
  TicketInput,
  TicketNoteInput,
  TicketUpdateInput,
  VisitReportInput,
  VisitScheduleInput,
  WarrantyClaimInput
} from '../backoffice/engine';
import type { TicketPriority } from '../../types/records';
import type { Project } from '../../types/operations';

const ticketFlow = [ticketKeys.all, ...summaryKeys];
const amcFlow = [
  amcKeys.all,
  deviceKeys.all,
  preventiveKeys.all,
  invoiceKeys.all,
  clientKeys.all,
  workflowKeys.all,
  ...summaryKeys
];

const partsFlow = [
  servicePartKeys.all,
  serviceCostKeys.all,
  materialRequestKeys.all,
  purchaseRequestKeys.all,
  allocationKeys.all,
  inventoryKeys.all
];

export const serviceContract = {
  listTickets: read<Ticket[]>('/service/tickets'),
  listAmc: read<AmcContract[]>('/service/amc'),
  listAmcReady: read<Project[]>('/service/amc/ready'),
  listPreventive: read<PreventiveVisit[]>('/service/preventive'),
  listDevices: read<DeviceRecord[]>('/service/devices'),
  /** The AMC contract with the AMC terms of its template; a renewal is a new version. */
  amcPdf: read<IssuedPdf, { id: string }>('/service/amc/:id/pdf'),
  /** Once the handover is signed: the devices with serials and warranty dates, and the warranty terms. */
  warrantyCertificatePdf: read<IssuedPdf, { id: string }>('/service/projects/:id/warranty-certificate/pdf'),
  /** A confirmed installation, with the device's real serial number. */
  registerDevice: write<DeviceRecord, DeviceInput>('POST', '/service/devices', [deviceKeys.all]),
  /** Another unit takes a device's place; the old one stays on record. */
  replaceDevice: write<DeviceRecord, ReplaceDeviceInput>('POST', '/service/devices/:serial/replace', [deviceKeys.all]),
  /** Best technician per system, by skill then open workload. */
  suggestions: read<Partial<Record<SystemId, string>>>('/service/technician-suggestions'),

  createTicket: write<Ticket, TicketInput>('POST', '/service/tickets', ticketFlow),
  /** An approved AI call review becomes a ticket (once per call). */
  createTicketFromCall: write<Ticket, CallTicketInput>('POST', '/service/tickets/from-call', ticketFlow),
  /** Maintenance Manager only: assigns the technician and sets the priority. */
  assignTicket: write<Ticket, { id: string; techId: string; priority?: TicketPriority }>(
    'POST',
    '/service/tickets/:id/assign',
    ticketFlow
  ),
  startVisit: write<null, { id: string }>('POST', '/service/tickets/:id/start', ticketFlow),
  /** Resolved on site, with the visit report. */
  closeTicket: write<null, { id: string } & CloseTicketInput>('POST', '/service/tickets/:id/close', ticketFlow),
  /** Customer Service confirms the fix with the customer, then the ticket is closed. */
  confirmTicketClosure: write<Ticket, { id: string; note: string }>(
    'POST',
    '/service/tickets/:id/confirm-closure',
    ticketFlow
  ),
  rateTicket: write<null, { id: string; score: number }>('POST', '/service/tickets/:id/rate', ticketFlow),
  createAmc: write<AmcContract, AmcInput>('POST', '/service/amc', amcFlow),
  /** Adds a term: from the day after the current end, or from today when the contract has lapsed. */
  renewAmc: write<AmcContract, AmcRenewInput>('POST', '/service/amc/:id/renew', amcFlow),
  /** With its report and the customer's signature. */
  completeVisit: write<PreventiveVisit, { id: string } & VisitReportInput>('POST', '/service/preventive/:id/complete', [
    preventiveKeys.all,
    ...summaryKeys
  ]),
  reviewVisitReport: write<PreventiveVisit, { id: string; approve: boolean; reason?: string }>(
    'POST',
    '/service/preventive/:id/review',
    [preventiveKeys.all]
  ),
  /** The price of work no warranty or contract covers; the GM or CEO approves it. */
  setTicketQuote: write<Ticket, { id: string; lines: TicketQuoteLine[] }>(
    'PUT',
    '/service/tickets/:id/quote',
    ticketFlow
  ),
  decideTicketQuote: write<Ticket, { id: string; approve: boolean; reason?: string }>(
    'POST',
    '/service/tickets/:id/quote/decide',
    ticketFlow
  ),
  /** The customer's answer; accepting raises the invoice. */
  answerTicketQuote: write<Ticket, { id: string; accepted: boolean; note: string }>(
    'POST',
    '/service/tickets/:id/quote/answer',
    [...ticketFlow, invoiceKeys.all]
  ),
  waiveTicketQuote: write<Ticket, { id: string; reason: string }>(
    'POST',
    '/service/tickets/:id/quote/waive',
    ticketFlow
  ),
  /** Corrects subject, description, system or device before the ticket is resolved. */
  updateTicket: write<Ticket, TicketUpdateInput>('PATCH', '/service/tickets/:id', ticketFlow),
  /** A comment, or the technician's visit report (work done, parts used). */
  addTicketNote: write<Ticket, TicketNoteInput>('POST', '/service/tickets/:id/notes', ticketFlow),
  /** Corrects the current AMC term before renewal; the value only while its invoice awaits approval. */
  updateAmc: write<AmcContract, AmcEditInput>('PATCH', '/service/amc/:id', amcFlow),
  schedulePreventiveVisit: write<PreventiveVisit, VisitScheduleInput & { amcId: string }>(
    'POST',
    '/service/preventive',
    [preventiveKeys.all, ...summaryKeys]
  ),
  /** A new day needs a reason. */
  reschedulePreventiveVisit: write<PreventiveVisit, VisitScheduleInput & { id: string; reason?: string }>(
    'PATCH',
    '/service/preventive/:id',
    [preventiveKeys.all, ...summaryKeys]
  ),
  /** A claim on a device still under the manufacturer warranty. */
  createWarrantyClaim: write<DeviceRecord, WarrantyClaimInput>('POST', '/service/devices/:serial/claims', [
    deviceKeys.all,
    ticketKeys.all
  ]),
  /** Maintenance Manager records the supplier's answer. */
  decideWarrantyClaim: write<DeviceRecord, { serial: string; claimId: string; approve: boolean; note: string }>(
    'POST',
    '/service/devices/:serial/claims/:claimId/decide',
    [deviceKeys.all]
  ),
  /** Cancels a ticket before it is resolved (duplicate, withdrawn); it closes without a fix. */
  cancelTicket: write<Ticket, { id: string; reason: string }>('POST', '/service/tickets/:id/cancel', ticketFlow),
  /** Reopens a resolved or closed ticket; the SLA restarts. */
  reopenTicket: write<Ticket, { id: string; reason: string }>('POST', '/service/tickets/:id/reopen', ticketFlow),
  /** Ends an AMC early from an effective date; later preventive visits are dropped. */
  cancelAmc: write<AmcContract, { id: string; reason: string; effectiveDate: string }>(
    'POST',
    '/service/amc/:id/cancel',
    amcFlow
  ),
  /** SRV-01: parts asked for on tickets and visits; the store issues them like any material. */
  listParts: read<ServicePartsRequest[]>('/service/parts'),
  requestParts: write<ServicePartsRequest, ServicePartsInput>('POST', '/service/parts', partsFlow),
  decideParts: write<ServicePartsRequest, { id: string; approve: boolean; reason?: string }>(
    'POST',
    '/service/parts/:id/decide',
    partsFlow
  ),
  confirmParts: write<null, { id: string; lines?: { model: string; qty: number }[]; note?: string }>(
    'POST',
    '/service/parts/issues/:id/confirm',
    partsFlow
  ),
  /** The labour and transport recorded, and the profit of each contract and ticket. */
  listCosts: read<{ entries: ServiceCost[]; rows: ServiceProfitRow[] }>('/service/costs'),
  addCost: write<ServiceCost, ServiceCostInput>('POST', '/service/costs', [serviceCostKeys.all]),
  removeCost: write<null, { id: string }>('DELETE', '/service/costs/:id', [serviceCostKeys.all])
};

export const serviceRepository = createRepository(serviceContract, apiClient, 'service');
