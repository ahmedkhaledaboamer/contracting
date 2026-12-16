import { dataAccessRows } from '../features/security/dataAccess';
import type { MockImplementation } from '../lib/api';
import { answerTicketQuote, decideTicketQuote, setTicketQuote, waiveTicketQuote } from '../features/service/paidWork';
import {
  addServiceCost,
  confirmParts,
  decideParts,
  listServiceParts,
  removeServiceCost,
  requestParts,
  serviceProfit
} from '../features/service/serviceCosts';
import { eInvoiceDocument, submitEInvoice } from './eInvoiceMock';
import { createPaymentFile } from './paymentFileMock';
import { requireFeature } from './features';
import { documentNeedsExpiry } from '../features/hr/complianceEngine';
import type { SystemId } from '../types/domain';
import {
  amcContracts,
  bills,
  invoices,
  payments,
  payrollRuns,
  pettyCash,
  preventiveVisits,
  tickets
} from '../data/finance';
import {
  candidates,
  companyAssets,
  vehicleDetails,
  employeeDocuments,
  evaluations,
  leaveRequests,
  profiles,
  trainingRecords
} from '../data/hr';
import { employees } from '../data/employees';
import { projects } from '../data/projects';
import { appSettings, featureOn, taxRates } from '../data/settings';
import { contractTermsFor, withContractTerms } from '../features/hr/contractTerms';
import { fixedLists, messageTemplates } from '../data/settingsStore';
import {
  addListItem,
  createTemplate,
  removeListItem,
  reorderList,
  resetEngineerTargets,
  salesTargetSettings,
  sendTestTemplate,
  setDefaultTargets,
  setEngineerTargets,
  templateSamples,
  updateListItem,
  updateTemplate
} from '../features/settings/engine';
import { auditLogFor } from './auditDiff';
import { myDay, scan } from './myDay';
import { listPayrollRuns, payMock, payrollPartsMock } from './payMock';
import { accrueLeave, attendanceList } from '../features/hr/timeEngine';
import { timeMock } from './timeMock';
import { linesOf, payrollLines } from '../features/hr/payLines';
import {
  deleteReport,
  reportsFor,
  deleteReportSchedule,
  runReportSchedules,
  saveReport,
  saveReportSchedule,
  updateReport,
  updateReportSchedule,
  visibleSchedules
} from '../features/insights/engine';
import {
  applyNotificationPrefs,
  markNotificationsRead,
  notificationPrefsOf,
  setNotificationPrefs,
  withReadState
} from '../features/insights/notificationPrefs';
import { pushDevicesOf, subscribePush, unsubscribePush } from '../features/insights/pushDevices';
import { seededNotifications } from '../data/notifications';
import { budgetReport } from './budgetReport';
import { techTasks } from '../data/projects';
import { computeAutomaticAlerts, delayReports, exportLog, reminderLogs } from '../features/alerts/engine';
import { duplicateLeadAudit } from '../features/handoff/engine';
import { fieldTeam, maintenanceTeam, skills, teamByRole } from '../data/team';
import { systems } from '../config/systems';
import {
  addCandidate,
  addAttendanceRecords,
  addPetty,
  addTraining,
  advancePayroll,
  returnPayroll,
  amcReady,
  assignAsset,
  assignTicket,
  closeTicket,
  confirmTicketClosure,
  correctAttendance,
  completeEvaluation,
  completeTraining,
  completeVisit,
  reviewVisitReport,
  createAmc,
  createBill,
  createInvoice,
  createTicket,
  createTicketFromCall,
  issueCreditNote,
  requestCreditNote,
  answerCreditRequest,
  decideCreditNote,
  voidInvoice,
  setRetention,
  releaseRetention,
  raiseDispute,
  resolveDispute,
  requestWriteOff,
  reverseAllocation,
  decideWriteOff,
  updateBill,
  updateInvoice,
  updatePetty,
  decideInvoice,
  decideAttendanceDeductions,
  decideLeave,
  decidePayment,
  decidePetty,
  executePayment,
  failPayment,
  hasValidProof,
  hireEmployee,
  moveCandidate,
  payPayroll,
  rateTicket,
  registerDevice,
  replaceDevice,
  recordPayment,
  allocatePayment,
  moveCheque,
  requestTaxInvoice,
  refreshOverdue,
  requestRefund,
  decideRefund,
  renewAmc,
  syncDeviceWarranties,
  requestBillPayment,
  requestLeave,
  returnAsset,
  saveEmployeeDocument,
  setPayrollAdjustment,
  startVisit,
  suggestTechnician,
  unbilledTerms,
  updateCandidate,
  updateEmployee,
  setSalaryAccount,
  verifyPayment
} from '../features/backoffice/engine';
import {
  addTicketNote,
  createWarrantyClaim,
  decideWarrantyClaim,
  reschedulePreventiveVisit,
  schedulePreventiveVisit,
  updateAmc,
  updateTicket
} from '../features/backoffice/engine';
import { companyFigures } from '../features/backoffice/metrics';
import { payrollCostRows } from '../features/hr/hrReports';
import { buildDashboard } from '../features/dashboard/buildDashboard';
import type { financeContract } from '../features/finance/repository';
import {
  createDepartment,
  createJobTitle,
  jobTitles,
  orgDepartments,
  staffCounts,
  updateDepartment,
  updateJobTitle
} from '../features/hr/orgEngine';
import type { hrContract } from '../features/hr/repository';
import type { insightsContract } from '../features/insights/repository';
import type { serviceContract } from '../features/service/repository';
import type { workspaceContract } from '../features/workspace/repository';
import { buildCalendar } from '../features/workspace/calendar';
import {
  addAsset,
  assertAssignable,
  cancelLeave,
  deleteTraining,
  retireAsset,
  updateAsset,
  updateTraining
} from '../features/hr/hrRecords';
import { cancelAmc, cancelTicket, reopenTicket } from '../features/service/serviceRecords';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
  visibleEvents
} from '../features/workspace/engine';
import { NO_ROLE, roleOfUser } from '../lib/permissions';
import { deniedAccessLog, reviewsDeniedAccess } from './deniedAccess';
import type { RoleId } from '../types/domain';
import { revokeInvoiceShare, shareInvoice } from '../features/portal/engine';
import { MockHttpError } from './createHandlers';
import {
  closeAdvance,
  decideAdvance,
  decideClaim,
  issueAdvance,
  listAdvances,
  listClaims,
  payClaim,
  requestAdvance,
  reviewSettlement,
  settleAdvance,
  submitClaim
} from '../features/finance/advances';

/** ACC-06: the role the request acts in; a refusal of the person (not the rule) answers 403. */
const expenseRole = (actorId: string) => roleOfUser(actorId) ?? NO_ROLE;
const forbiddenAs403 = <T>(run: () => T): T => {
  try {
    return run();
  } catch (error) {
    if (error instanceof Error && error.message === 'common.forbiddenAction')
      throw new MockHttpError(403, error.message);
    throw error;
  }
};
import { boqBillingStatus } from '../features/finance/boqBilling';
import {
  addPaymentPromise,
  creditList,
  overrideCreditHold,
  postProvision,
  provisionsView,
  reverseProvision,
  setCreditHold,
  setCreditTerms,
  withPromiseStatus
} from '../features/finance/creditControl';
import { canImportEntity, canImportLegacyData } from '../features/migration/contracts';
import { acceptBillMatch, billMatch, setBillLines, voidBill } from '../features/finance/engine';
import { applyLegacyImport, previewLegacyImport } from './legacyImportStore';
import { settingsMock } from './settingsMock';
import { opsSettingsMock } from './opsSettingsMock';
import { financePdfMock, insightsPdfMock, lettersMock, servicePdfMock } from './documentPdfMock';

/** Financial controls: who may take each step. Checked here as a backend would, whatever the screen shows. */
function allow(actorId: string, allowed: RoleId[]) {
  const role = roleOfUser(actorId);
  if (!role || !allowed.includes(role)) throw new MockHttpError(403, 'acct.err.forbidden');
}
/** Outgoing (supplier) payments are approved by the General Manager. */
/** An amount the rules refuse is shown on the amount field. */
const AMOUNT_ERRORS = [
  'finance.refund.tooMuch',
  'finance.ret.tooMuch',
  'finance.pay.overBalance',
  'finance.inv.amountRequired',
  'finance.inv.overInstallment',
  'finance.adv.tooMuch'
];
function onAmount<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof Error && AMOUNT_ERRORS.includes(error.message))
      throw new MockHttpError(422, 'validation.invalid', { amount: error.message });
    throw error;
  }
}

/** ACC-07: the credit control rules that answer on a field. */
const CREDIT_FIELDS: Record<string, string> = {
  'finance.credit.badLimit': 'creditLimit',
  'finance.credit.badTerms': 'paymentTermsDays',
  'finForms.err.reason': 'reason',
  'finance.promise.pastDate': 'date',
  'finance.inv.amountRequired': 'amount',
  'finance.pay.overBalance': 'amount'
};
function onCreditField<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    const field = error instanceof Error ? CREDIT_FIELDS[error.message] : undefined;
    if (field) throw new MockHttpError(422, 'validation.invalid', { [field]: (error as Error).message });
    throw error;
  }
}

const PAYMENT_APPROVERS: RoleId[] = ['gm', 'ceo'];
/** ...and then paid (executed, with proof attached) by the Accountant. */
const PAYMENT_EXECUTORS: RoleId[] = ['accountant'];
/** Payroll: HR submits the run, the Accountant reviews it, the GM / CEO approve it, then the Accountant pays it. */
const PAYROLL_STEPS: RoleId[] = ['hrManager', 'accountant', 'ceo', 'gm'];
const PAYROLL_POSTERS: RoleId[] = ['accountant'];

const done = <T>(run: () => T) => {
  run();
  return null;
};

export const financeMock: MockImplementation<typeof financeContract> = {
  ...financePdfMock,
  listInvoices: () => {
    refreshOverdue();
    return invoices.map(withPromiseStatus);
  },
  listPayments: () => payments,
  listBills: () => bills.map((b) => ({ ...b, match: billMatch(b) })),
  listPetty: () => pettyCash,
  listAdvances: (_input, { actorId }) => listAdvances(actorId, expenseRole(actorId)),
  listClaims: (_input, { actorId }) => listClaims(actorId, expenseRole(actorId)),
  listPayroll: (_input, { actorId }) => listPayrollRuns(actorId),
  payrollLines: ({ month, runId }) => {
    const run = runId && payrollRuns.find((r) => r.id === runId);
    return run ? linesOf(run) : payrollLines(month ?? '');
  },
  billableTerms: () => Object.fromEntries(projects.map((p) => [p.id, unbilledTerms(p)])),
  boqBillingStatus: ({ id }) => {
    const project = projects.find((p) => p.id === id);
    if (!project) throw new MockHttpError(404, 'Project not found');
    return boqBillingStatus(project, invoices);
  },

  // ACC-07 credit control. Sales see their own customers (row scope).
  creditControl: () => {
    refreshOverdue();
    return creditList();
  },
  setCreditTerms: ({ id, creditLimit, paymentTermsDays }, { actorId }) =>
    onCreditField(() =>
      setCreditTerms(
        id,
        creditLimit === null || creditLimit === undefined ? null : Number(creditLimit),
        paymentTermsDays === null || paymentTermsDays === undefined ? null : Number(paymentTermsDays),
        actorId
      )
    ),
  setCreditHold: ({ id, hold, reason }, { actorId }) =>
    onCreditField(() => setCreditHold(id, Boolean(hold), reason ?? '', actorId)),
  overrideCreditHold: ({ id, reason, amount }, { actorId }) =>
    onCreditField(() =>
      overrideCreditHold(
        id,
        reason ?? '',
        actorId,
        amount === null || amount === undefined ? undefined : Number(amount)
      )
    ),
  addPaymentPromise: ({ id, date, amount, note }, { actorId }) =>
    onCreditField(() => withPromiseStatus(addPaymentPromise(id, { date, amount: Number(amount), note }, actorId))),
  listProvisions: () => provisionsView(),
  postProvision: (_input, { actorId }) => postProvision(actorId),
  reverseProvision: ({ id, reason }, { actorId }) => onCreditField(() => reverseProvision(id, reason ?? '', actorId)),

  createInvoice: (input, { actorId }) => onAmount(() => createInvoice(input, actorId)),
  issueTaxInvoice: ({ id }, { actorId }) => requestTaxInvoice(id, actorId),
  shareInvoice: ({ id }, { actorId }) => shareInvoice(id, actorId),
  revokeInvoiceShare: ({ id }, { actorId }) => revokeInvoiceShare(id, actorId),
  decideInvoices: ({ ids, approve }, { actorId }) =>
    done(() => ids.forEach((id) => decideInvoice(id, approve, actorId))),
  updateInvoice: (input, { actorId }) => updateInvoice(input, actorId),
  issueCreditNote: ({ id, amount, reason }, { actorId }) => {
    if (!reason?.trim()) throw new MockHttpError(422, 'validation.invalid', { reason: 'finance.cn.reasonRequired' });
    return issueCreditNote({ id, amount: Number(amount), reason }, actorId);
  },
  requestCreditNote: ({ id, amount, reason }, { actorId }) =>
    requestCreditNote({ id, amount: Number(amount), reason: reason ?? '' }, actorId),
  answerCreditRequest: ({ id, requestId, accept, note }, { actorId }) =>
    answerCreditRequest({ id, requestId, accept: Boolean(accept), note }, actorId),
  decideCreditNote: ({ id, noteId, approve }, { actorId }) =>
    decideCreditNote({ id, noteId, approve: Boolean(approve) }, actorId, roleOfUser(actorId) ?? undefined),
  eInvoice: ({ id, creditNoteId }) => eInvoiceDocument(id, creditNoteId || undefined),
  submitEInvoice: ({ id, creditNoteId }, { actorId }) => {
    requireFeature('eInvoiceSubmission');
    return submitEInvoice(id, creditNoteId || undefined, actorId);
  },
  voidInvoice: ({ id, reason }, { actorId }) => {
    if (!reason?.trim()) throw new MockHttpError(422, 'validation.invalid', { reason: 'finForms.err.reason' });
    return voidInvoice(id, reason, actorId);
  },
  setRetention: ({ id, percent, amount, releaseDate }, { actorId }) =>
    setRetention({ id, percent: Number(percent), amount: Number(amount) || undefined, releaseDate }, actorId),
  releaseRetention: ({ id, amount }, { actorId }) =>
    onAmount(() => releaseRetention(id, actorId, amount === undefined ? undefined : Number(amount))),
  raiseDispute: ({ id, reason }, { actorId }) => {
    if (!reason?.trim()) throw new MockHttpError(422, 'validation.invalid', { reason: 'finForms.err.reason' });
    return raiseDispute({ id, reason }, actorId);
  },
  resolveDispute: ({ id, resolution }, { actorId }) => {
    if (!resolution?.trim())
      throw new MockHttpError(422, 'validation.invalid', { resolution: 'finance.dispute.resolutionRequired' });
    return resolveDispute({ id, resolution }, actorId);
  },
  requestWriteOff: ({ id, reason, amount }, { actorId }) => {
    if (!reason?.trim()) throw new MockHttpError(422, 'validation.invalid', { reason: 'finForms.err.reason' });
    return onAmount(() => requestWriteOff({ id, reason, amount: Number(amount) || undefined }, actorId));
  },
  decideWriteOff: ({ id, approve }, { actorId }) => decideWriteOff({ id, approve: Boolean(approve) }, actorId),
  createBill: (input, { actorId }) =>
    createBill({ ...input, amount: Number(input.amount), dueDays: Number(input.dueDays) }, actorId),
  acceptBillMatch: ({ id, reason }, { actorId }) => acceptBillMatch(id, reason, actorId),
  setBillLines: ({ id, lines }, { actorId }) => setBillLines(id, lines, actorId),
  voidBill: ({ id, reason }, { actorId }) => {
    if (!reason?.trim()) throw new MockHttpError(422, 'validation.invalid', { reason: 'finForms.err.reason' });
    return voidBill(id, reason, actorId);
  },
  updateBill: ({ id, ...input }) =>
    updateBill(id, { ...input, amount: Number(input.amount), dueDays: Number(input.dueDays) }),
  recordPayment: (input, { actorId }) => {
    // Staff record manual payments only; gateway receipts arrive through the portal webhook.
    if (!hasValidProof(input.proof))
      throw new MockHttpError(422, 'validation.invalid', { proof: 'finance.pay.proofRequired' });
    return onAmount(() => recordPayment({ ...input, channel: 'manual', by: actorId }));
  },
  verifyPayment: ({ id, proof, fee, bankAccountId }, { actorId }) =>
    verifyPayment(id, actorId, proof, Number(fee ?? 0), bankAccountId || undefined),
  allocatePayment: (input, { actorId }) =>
    onAmount(() => allocatePayment({ ...input, amount: Number(input.amount) }, actorId)),
  reverseAllocation: (input, { actorId }) =>
    onAmount(() => reverseAllocation({ ...input, amount: Number(input.amount) }, actorId)),
  moveCheque: (input, { actorId }) => moveCheque(input, actorId),
  failPayment: ({ id }, { actorId }) => failPayment(id, actorId),
  refundPayment: ({ id, reason, ...extra }, { actorId }) => {
    if (!reason?.trim())
      throw new MockHttpError(422, 'validation.invalid', { reason: 'finance.pay.refundReasonRequired' });
    return onAmount(() => requestRefund(id, actorId, reason, extra));
  },
  decideRefund: ({ id, approve }, { actorId }) => {
    allow(actorId, PAYMENT_APPROVERS);
    return decideRefund(id, Boolean(approve), actorId);
  },
  requestBillPayment: ({ id, amount, method, reference }, { actorId }) =>
    done(() => requestBillPayment(id, amount, method, reference, actorId)),
  decidePayments: ({ ids, approve }, { actorId }) => {
    allow(actorId, PAYMENT_APPROVERS);
    return done(() => ids.forEach((id) => decidePayment(id, approve, actorId)));
  },
  executePayment: (input, { actorId }) => {
    allow(actorId, PAYMENT_EXECUTORS);
    return executePayment(input, actorId);
  },
  createPaymentFile: ({ ids }, { actorId }) => {
    allow(actorId, PAYMENT_EXECUTORS);
    requireFeature('bankPaymentFile');
    return createPaymentFile(ids ?? [], actorId);
  },
  addPetty: (input, { actorId }) => addPetty(input, actorId),
  updatePetty: ({ id, ...input }, { actorId }) => updatePetty(id, { ...input, amount: Number(input.amount) }, actorId),
  decidePetty: ({ ids, approve }, { actorId }) => done(() => ids.forEach((id) => decidePetty(id, approve, actorId))),
  requestAdvance: (input, { actorId }) => requestAdvance(input, actorId, expenseRole(actorId)),
  decideAdvances: ({ ids, approve, note }, { actorId }) =>
    done(() => ids.forEach((id) => decideAdvance(id, approve, actorId, note))),
  issueAdvance: ({ id, ...input }, { actorId }) => issueAdvance(id, input, actorId),
  settleAdvance: ({ id, ...input }, { actorId }) =>
    forbiddenAs403(() => settleAdvance(id, input, actorId, expenseRole(actorId))),
  reviewSettlement: ({ id, settlementId, approve, note }, { actorId }) =>
    reviewSettlement(id, settlementId, approve, actorId, note),
  closeAdvance: ({ id }, { actorId }) => closeAdvance(id, actorId),
  submitClaim: (input, { actorId }) => submitClaim(input, actorId, expenseRole(actorId)),
  decideClaims: ({ ids, approve, note }, { actorId }) =>
    done(() => ids.forEach((id) => decideClaim(id, approve, actorId, note))),
  payClaim: ({ id, ...input }, { actorId }) => payClaim(id, input, actorId),
  advancePayroll: ({ id }, { actorId }) => {
    const role = roleOfUser(actorId);
    allow(actorId, PAYROLL_STEPS);
    if (!role) throw new MockHttpError(403, 'acct.err.forbidden');
    return done(() => advancePayroll(id, role, actorId));
  },
  returnPayroll: ({ id, reason }, { actorId }) => {
    const role = roleOfUser(actorId);
    allow(actorId, ['accountant', 'ceo', 'gm']);
    if (!role) throw new MockHttpError(403, 'acct.err.forbidden');
    if (!reason?.trim())
      throw new MockHttpError(422, 'validation.invalid', { reason: 'finance.payroll.returnReasonRequired' });
    return done(() => returnPayroll(id, role, actorId, reason));
  },
  payPayroll: ({ id, ...input }, { actorId }) => {
    allow(actorId, PAYROLL_POSTERS);
    const run = payrollRuns.find((r) => r.id === id);
    if (run && run.status !== 'approved' && run.status !== 'paid')
      throw new MockHttpError(409, 'finance.payroll.notApproved');
    if (!hasValidProof(input.proof))
      throw new MockHttpError(422, 'validation.invalid', { proof: 'finance.pay.proofRequired' });
    return payPayroll(id, 'accountant', actorId, input);
  },
  ...payrollPartsMock
};

/** Roles that receive salary, bank and identity fields of employee profiles. */
const PROFILE_FULL_READERS: RoleId[] = ['hrManager', 'accountant'];

/** The vehicles in use, for their reminders. */
const fleetOf = () =>
  companyAssets
    .filter((a) => a.kind === 'vehicle' && a.status !== 'retired')
    .map((a) => ({ id: a.id, code: a.code, name: a.name, ...vehicleDetails[a.id] }));

/** HR-06: a vehicle changes hands with its mileage and condition (HR › Vehicles). */
function refuseVehicle(id: string) {
  if (companyAssets.find((a) => a.id === id)?.kind === 'vehicle') throw new Error('hr.asset.blocked.vehicle');
}

export const hrMock: MockImplementation<typeof hrContract> = {
  listEmployees: () => employees,
  // ROL-02: HR › Organisation (features/hr/orgEngine.ts).
  listDepartments: () => {
    const counts = staffCounts(employees);
    return orgDepartments.map((d) => ({ ...d, staff: counts[d.code] ?? 0 }));
  },
  listJobTitles: () => jobTitles.map((t) => ({ ...t, staff: employees.filter((e) => e.titleCode === t.code).length })),
  createDepartment: (input, { actorId }) => createDepartment(input, actorId, employees),
  updateDepartment: ({ code, ...input }, { actorId }) => updateDepartment(code, input, actorId, employees),
  createJobTitle: (input, { actorId }) => createJobTitle(input, actorId),
  updateJobTitle: ({ code, ...input }, { actorId }) => updateJobTitle(code, input, actorId),
  // Salary, bank and identity fields are for HR (and the Accountant, who pays salaries); others get the rest.
  listProfiles: (_input, { actorId }) => {
    accrueLeave();
    const role = roleOfUser(actorId);
    const read = profiles.map((p) => withContractTerms(p, appSettings.businessHours.weekdays));
    if (role && PROFILE_FULL_READERS.includes(role)) return read;
    // The sales target is pay-related: beyond HR and Accounts only the Sales Manager sees it, for their own team.
    return read.map((p) => ({
      ...contractTermsFor(p, role === 'salesManager' && p.managerId === actorId),
      basic: 0,
      allowances: 0,
      components: undefined,
      paySplit: undefined,
      leaveDate: undefined,
      leaveReason: undefined,
      bankIban: undefined,
      nationalId: '',
      birthDate: ''
    }));
  },
  listAttendance: () => attendanceList(),
  listLeave: () => leaveRequests,
  listCandidates: () => candidates,
  listEvaluations: () => evaluations,
  listDocuments: () => employeeDocuments,
  listTraining: () => trainingRecords,
  listAssets: () => companyAssets,
  payrollCost: () =>
    payrollCostRows(
      payrollRuns.filter((r) => r.status !== 'cancelled'),
      linesOf,
      (id) => employees.find((e) => e.id === id)?.dept,
      (id) => Boolean(profiles.find((p) => p.employeeId === id)?.bankIban)
    ),
  teams: () => ({ teamByRole, fieldTeam, maintenanceTeam: maintenanceTeam.map((e) => e.id), skills }),

  hire: (input) => hireEmployee(input),
  importAttendance: ({ records }, { actorId }) => {
    // HR-04: rows from an attendance device only while Settings › Features has devices on.
    if (records?.some((r) => r.source === 'biometric')) requireFeature('biometric');
    allow(actorId, ['hrManager']);
    return addAttendanceRecords(records, actorId);
  },
  correctAttendance: ({ id, ...input }, { actorId }) => {
    allow(actorId, ['hrManager', 'ceo', 'gm']);
    if (!input.reason?.trim())
      throw new MockHttpError(422, 'validation.invalid', { reason: 'hr.att.correct.reasonRequired' });
    return correctAttendance(id, input, actorId);
  },
  decideAttendanceDeductions: ({ ids, approve }, { actorId }) => {
    allow(actorId, ['hrManager', 'ceo', 'gm']);
    return done(() => decideAttendanceDeductions(ids, approve, actorId));
  },
  moveCandidate: ({ id, stage, reason }) => done(() => moveCandidate(id, stage, reason)),
  addCandidate: (input) => addCandidate(input),
  updateCandidate: ({ id, ...input }) => updateCandidate(id, input),
  updateEmployee: ({ id, ...input }, { actorId }) => {
    allow(actorId, ['hrManager']);
    return updateEmployee(id, input, actorId);
  },
  setSalaryAccount: ({ id, bankIban }, { actorId }) => {
    allow(actorId, ['hrManager']);
    return setSalaryAccount(id, bankIban, actorId);
  },
  saveDocument: (input, { actorId }) => {
    allow(actorId, ['hrManager']);
    if (input.file && !hasValidProof(input.file))
      throw new MockHttpError(422, 'validation.invalid', { file: 'finance.pay.proofRequired' });
    // Every kind but an offer letter needs its expiry date.
    if (!input.expiry && documentNeedsExpiry(input.kind))
      throw new MockHttpError(422, 'validation.invalid', { expiry: 'validation.required' });
    return saveEmployeeDocument(input, actorId);
  },
  addTraining: (input) => addTraining(input),
  adjustPayroll: ({ id, ...input }, { actorId }) => {
    allow(actorId, ['hrManager']);
    if (!input.note?.trim()) throw new MockHttpError(422, 'validation.invalid', { note: 'validation.required' });
    return setPayrollAdjustment(id, input, actorId);
  },
  requestLeave: (input, { actorId }) => {
    // Staff request leave for themselves; HR may enter a request for anyone.
    const role = roleOfUser(actorId);
    if (role !== 'hrManager' && input.employeeId !== actorId) throw new MockHttpError(403, 'hr.leave.ownOnly');
    return requestLeave(input);
  },
  decideLeave: ({ ids, approve, note }, { actorId }) => {
    const role = roleOfUser(actorId);
    if (!role) throw new MockHttpError(403, 'acct.err.forbidden');
    if (!approve && !note?.trim())
      throw new MockHttpError(422, 'validation.invalid', { note: 'hr.leave.noteRequired' });
    return done(() => ids.forEach((id) => decideLeave(id, approve, actorId, role, note)));
  },
  ...payMock,
  ...timeMock,
  ...lettersMock,
  completeEvaluation: ({ id, scores }) => done(() => completeEvaluation(id, scores)),
  completeTraining: ({ id }) => done(() => completeTraining(id)),
  assignAsset: ({ id, employeeId, returnDue }) =>
    done(() => {
      assertAssignable(id);
      refuseVehicle(id);
      assignAsset(id, employeeId, returnDue);
    }),
  returnAsset: ({ id }) =>
    done(() => {
      refuseVehicle(id);
      returnAsset(id);
    }),
  updateTraining: ({ id, ...input }) => updateTraining(id, input),
  deleteTraining: ({ id }, { actorId }) => done(() => deleteTraining(id, actorId)),
  addAsset: (input) => addAsset(input),
  updateAsset: ({ id, ...input }) => updateAsset(id, input),
  retireAsset: ({ id, reason }, { actorId }) => retireAsset(id, reason, actorId),
  cancelLeave: ({ id, reason }, { actorId }) => cancelLeave(id, actorId, reason)
};

export const serviceMock: MockImplementation<typeof serviceContract> = {
  listTickets: () => tickets,
  listAmc: () => amcContracts,
  listAmcReady: () => amcReady(),
  listPreventive: () => preventiveVisits,
  listDevices: () => syncDeviceWarranties(),
  ...servicePdfMock,
  registerDevice: (input, { actorId }) => registerDevice(input, actorId),
  replaceDevice: (input, { actorId }) => replaceDevice(input, actorId),
  suggestions: () =>
    Object.fromEntries(systems.map((s) => [s.id, suggestTechnician(s.id)])) as Partial<Record<SystemId, string>>,

  createTicket: (input, { actorId }) => createTicket(input, actorId),
  createTicketFromCall: (input, { actorId }) => {
    requireFeature('aiCallReview');
    return createTicketFromCall(input, actorId);
  },
  assignTicket: ({ id, techId, priority }, { actorId }) => assignTicket(id, techId, actorId, priority),
  startVisit: ({ id }, { actorId }) => done(() => startVisit(id, actorId)),
  closeTicket: ({ id, ...input }, { actorId }) => done(() => closeTicket(id, actorId, input)),
  confirmTicketClosure: ({ id, note }, { actorId }) => confirmTicketClosure(id, actorId, note),
  rateTicket: ({ id, score }) => done(() => rateTicket(id, score)),
  createAmc: (input, { actorId }) => createAmc(input, actorId),
  renewAmc: (input, { actorId }) => renewAmc(input, actorId),
  completeVisit: ({ id, ...input }, { actorId }) => completeVisit(id, input, actorId),
  reviewVisitReport: ({ id, approve, reason }, { actorId }) => reviewVisitReport(id, approve, actorId, reason),
  setTicketQuote: ({ id, lines }, { actorId }) => setTicketQuote(id, lines, actorId),
  decideTicketQuote: ({ id, approve, reason }, { actorId }) => decideTicketQuote(id, approve, actorId, reason),
  answerTicketQuote: ({ id, accepted, note }, { actorId }) => answerTicketQuote(id, accepted, note, actorId),
  waiveTicketQuote: ({ id, reason }, { actorId }) => waiveTicketQuote(id, reason, actorId),
  updateTicket: (input, { actorId }) => updateTicket(input, actorId),
  addTicketNote: (input, { actorId }) => addTicketNote(input, actorId),
  updateAmc: (input) => updateAmc(input),
  schedulePreventiveVisit: (input) => schedulePreventiveVisit(input),
  reschedulePreventiveVisit: (input, { actorId }) => reschedulePreventiveVisit(input, actorId),
  createWarrantyClaim: (input, { actorId }) => createWarrantyClaim(input, actorId),
  decideWarrantyClaim: (input, { actorId }) => decideWarrantyClaim(input, actorId),
  cancelTicket: ({ id, reason }, { actorId }) => cancelTicket(id, reason, actorId),
  reopenTicket: ({ id, reason }, { actorId }) => reopenTicket(id, reason, actorId),
  cancelAmc: ({ id, ...input }, { actorId }) => cancelAmc(id, input, actorId),
  listParts: (_, { actorId }) => listServiceParts(actorId),
  requestParts: (input, { actorId }) => requestParts(input, actorId),
  decideParts: ({ id, approve, reason }, { actorId }) => decideParts(id, approve, reason ?? '', actorId),
  confirmParts: ({ id, lines, note }, { actorId }) => done(() => confirmParts(id, lines ?? [], note, actorId)),
  listCosts: () => serviceProfit(),
  addCost: (input, { actorId }) => addServiceCost(input, actorId),
  removeCost: ({ id }, { actorId }) => done(() => removeServiceCost(id, actorId))
};

const notificationFeed = (userId: string) =>
  withReadState(
    userId,
    applyNotificationPrefs(userId, [
      ...runReportSchedules(),
      ...computeAutomaticAlerts({
        tasks: techTasks,
        projects,
        invoices,
        amcs: amcContracts,
        devices: syncDeviceWarranties(),
        notifications: seededNotifications(),
        visits: preventiveVisits,
        documents: employeeDocuments,
        vehicles: fleetOf(),
        payments,
        petty: pettyCash,
        tickets
      })
    ])
  );

export const insightsMock: MockImplementation<typeof insightsContract> = {
  ...insightsPdfMock,
  // GEN-02: the branch filter is ignored while Settings › Features has one branch.
  dashboard: ({ range, branch, dept, pm, owner }) =>
    buildDashboard(range, featureOn('multiBranch') ? branch : 'all', { dept, pm, owner }),
  figures: ({ branch }) => companyFigures(featureOn('multiBranch') ? branch : 'all'),
  // Content posts show only while Settings › Features has digital marketing on.
  calendar: (_, { actorId }) =>
    buildCalendar(actorId).filter((entry) => entry.kind !== 'content' || featureOn('digitalMarketing')),
  notifications: (_, { actorId }) => notificationFeed(actorId),
  markNotificationsRead: ({ ids, all }, { actorId }) => {
    markNotificationsRead(actorId, all ? notificationFeed(actorId).map((n) => n.id) : (ids ?? []));
    return { ok: true };
  },
  notificationPrefs: (_, { actorId }) => notificationPrefsOf(actorId),
  setNotificationPrefs: (input, { actorId }) => setNotificationPrefs(actorId, input),
  // INT-01: the mock records the browsers only; nothing is pushed.
  pushDevices: (_, { actorId }) => pushDevicesOf(actorId),
  subscribePush: (input, { actorId }) => {
    try {
      return subscribePush(actorId, input, typeof navigator === 'undefined' ? null : navigator.userAgent);
    } catch (error) {
      const key = (error as Error).message;
      throw new MockHttpError(422, key, { [key.endsWith('.keys') ? 'keys' : 'endpoint']: key });
    }
  },
  unsubscribePush: ({ id }, { actorId }) => {
    try {
      unsubscribePush(actorId, id);
    } catch {
      throw new MockHttpError(404, 'common.notFound');
    }
    return null;
  },
  alertsLog: (_input, { actorId }) => {
    // The checks run on read, as a scheduler would have run them by now.
    computeAutomaticAlerts({
      tasks: techTasks,
      projects,
      invoices,
      amcs: amcContracts,
      devices: syncDeviceWarranties(),
      notifications: seededNotifications(),
      visits: preventiveVisits,
      documents: employeeDocuments,
      vehicles: fleetOf(),
      payments,
      petty: pettyCash,
      tickets
    });
    return {
      delays: delayReports,
      reminders: reminderLogs,
      duplicateOverrides: duplicateLeadAudit,
      exports: exportLog,
      denied: reviewsDeniedAccess(roleOfUser(actorId)) ? [...deniedAccessLog].reverse() : []
    };
  },
  listAuditLog: (_, { actorId }) => auditLogFor(roleOfUser(actorId)),
  reportError: () => ({ ok: true }),
  budgetReport: ({ from, to }) => budgetReport(from, to),
  dataAccessLog: () => dataAccessRows(exportLog),
  logExport: ({ name, format, rows }, { actorId }) => {
    exportLog.unshift({ at: new Date().toISOString(), actorId, name, format, rows });
    return { ok: true };
  },
  ...settingsMock,
  ...opsSettingsMock,
  listReports: (_, { actorId }) => reportsFor(actorId),
  saveReport: (report, { actorId }) => saveReport(report, actorId),
  updateReport: ({ id, ...report }, { actorId }) => updateReport(id, report, actorId),
  deleteReport: ({ id }, { actorId }) => deleteReport(id, actorId),
  listReportSchedules: (_, { actorId }) => visibleSchedules(actorId),
  saveReportSchedule: (input, { actorId }) => saveReportSchedule(input, actorId),
  updateReportSchedule: ({ id, ...input }, { actorId }) => {
    const saved = updateReportSchedule(id, input, actorId);
    if (!saved) throw new MockHttpError(403, 'common.forbiddenAction');
    return saved;
  },
  deleteReportSchedule: ({ id }, { actorId }) => {
    if (!deleteReportSchedule(id, actorId)) throw new MockHttpError(403, 'common.forbiddenAction');
    return null;
  },
  dryRunImport: ({ entity, csv, mapping, existing }, { actorId }) => {
    const role = roleOfUser(actorId);
    if (!role || !canImportEntity(role, entity)) throw new MockHttpError(403, 'migration.forbidden');
    return previewLegacyImport({ entity, csv, mapping, existing, addsOnly: !canImportLegacyData(role), actorId });
  },
  applyImport: ({ dryRun }, { actorId }) => {
    const role = roleOfUser(actorId);
    if (!role || !canImportEntity(role, dryRun.entity)) throw new MockHttpError(403, 'migration.forbidden');
    return applyLegacyImport(dryRun.id, actorId);
  },

  setTaxRate: ({ country, rate }) => {
    const tax = taxRates.find((x) => x.country === country);
    if (tax) tax.rate = rate;
    return null;
  },
  fixedLists: () => fixedLists,
  addListItem: ({ list, label, color }) => addListItem(list, { label, color }),
  updateListItem: ({ list, id, ...changes }) => updateListItem(list, id, changes),
  reorderList: ({ list, ids }) => reorderList(list, ids),
  removeListItem: ({ list, id }) => removeListItem(list, id),
  templates: () => messageTemplates,
  templateSamples: () => templateSamples(),
  createTemplate: (input, { actorId }) => createTemplate(input, actorId),
  updateTemplate: ({ id, ...input }, { actorId }) => updateTemplate(id, input, actorId),
  sendTestTemplate: ({ id }, { actorId }) => {
    if (messageTemplates.find((x) => x.id === id)?.channel === 'sms') requireFeature('sms');
    return sendTestTemplate(id, actorId);
  },
  salesTargets: () => salesTargetSettings(),
  setDefaultTargets: (values) => setDefaultTargets(values),
  setEngineerTargets: ({ engineerId, month, values }) => setEngineerTargets(engineerId, month, values),
  resetEngineerTargets: ({ engineerId, month }) => resetEngineerTargets(engineerId, month)
};

export const workspaceMock: MockImplementation<typeof workspaceContract> = {
  myDay: (_, { actorId }) => myDay(actorId),
  scan: ({ code }, { actorId }) => scan(code, actorId),
  listEvents: (_, { actorId }) => visibleEvents(actorId),
  createEvent: (input, { actorId }) => createCalendarEvent(input, actorId),
  updateEvent: ({ id, ...input }, { actorId }) => updateCalendarEvent(id, input, actorId),
  deleteEvent: ({ id }, { actorId }) => deleteCalendarEvent(id, actorId),
  decideAdmin: ({ items, approve }, { actorId }) => {
    if (items.some((item) => item.kind === 'payment')) allow(actorId, PAYMENT_APPROVERS);
    return done(() =>
      items.forEach(({ kind, id }) => {
        if (kind === 'leave') {
          const role = roleOfUser(actorId);
          if (!role) throw new MockHttpError(403, 'acct.err.forbidden');
          decideLeave(id, approve, actorId, role);
        }
        if (kind === 'petty') decidePetty(id, approve, actorId);
        if (kind === 'payment') decidePayment(id, approve, actorId);
        if (kind === 'invoice') decideInvoice(id, approve, actorId);
      })
    );
  }
};
