/**
 * Phase 3 records. The engine lives in ./engine/*, split by aggregate; this barrel keeps every existing import
 * path working.
 */
import './engine/shared';
export type { InvoiceInput } from './engine/invoices';
export {
  unbilledTerms,
  createInvoice,
  decideInvoice,
  requestTaxInvoice,
  createContractInvoice,
  refreshOverdue
} from './engine/invoices';
export type { PaymentInput, RecordPaymentResult, RefundInput } from './engine/payments';
export {
  hasValidProof,
  recordPayment,
  allocatePayment,
  reverseAllocation,
  moveCheque,
  verifyPayment,
  failPayment,
  requestRefund,
  decideRefund,
  paymentFacts,
  demoProof
} from './engine/payments';
export type {
  InvoiceUpdateInput,
  CreditNoteInput,
  CreditRequestInput,
  CreditRequestAnswer,
  CreditNoteDecision
} from './engine/invoiceChanges';
export {
  updateInvoice,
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
  decideWriteOff
} from './engine/invoiceChanges';
export type { BillInput, ExecutePaymentInput } from './engine/payables';
export {
  createBill,
  updateBill,
  requestBillPayment,
  decidePayment,
  executePayment,
  addPetty,
  updatePetty,
  decidePetty
} from './engine/payables';
export type {
  HireInput,
  EmployeeUpdateInput,
  SalaryAccountResult,
  DocumentInput,
  PayrollAdjustmentInput
} from './engine/hr';
export {
  advancePayroll,
  returnPayroll,
  payPayroll,
  requestLeave,
  decideLeave,
  addAttendanceRecords,
  correctAttendance,
  decideAttendanceDeductions,
  hireEmployee,
  moveCandidate,
  addCandidate,
  completeEvaluation,
  completeTraining,
  assignAsset,
  returnAsset,
  updateEmployee,
  setSalaryAccount,
  saveEmployeeDocument,
  updateCandidate,
  addTraining,
  setPayrollAdjustment
} from './engine/hr';
export type {
  TicketInput,
  CallTicketInput,
  CloseTicketInput,
  VisitReportInput,
  TicketUpdateInput,
  TicketNoteInput
} from './engine/tickets';
export {
  projectDevices,
  createTicket,
  createTicketFromCall,
  assignTicket,
  suggestTechnician,
  startVisit,
  closeTicket,
  confirmTicketClosure,
  rateTicket,
  completeVisit,
  reviewVisitReport,
  updateTicket,
  addTicketNote
} from './engine/tickets';
export type {
  VisitScheduleInput,
  WarrantyClaimInput,
  AmcInput,
  AmcRenewInput,
  DeviceInput,
  ReplaceDeviceInput,
  AmcEditInput
} from './engine/amc';
export {
  schedulePreventiveVisit,
  reschedulePreventiveVisit,
  createWarrantyClaim,
  decideWarrantyClaim,
  registerDevice,
  replaceDevice,
  syncDeviceWarranties,
  amcReady,
  createAmc,
  renewAmc,
  updateAmc
} from './engine/amc';
import './engine/seed';
