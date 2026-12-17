import { placement } from '../../hr/orgEngine';
import type { RoleId, DeptId, BranchId, Employee } from '../../../types/domain';
import { departmentManagerOf, managerBlocker } from '../../hr/managers';
import { custody, linesOf, openMonth, isMonthly } from '../../hr/payLines';
import { leaveType, onApprovedLeave, openingBalances } from '../../hr/timeEngine';
import type {
  PayrollRun,
  LeaveRequest,
  AttendanceRecord,
  CandidateStage,
  Candidate,
  Evaluation,
  CompanyAsset,
  EmployeeProfile,
  DocumentKind,
  PaymentProof,
  EmployeeDocument,
  TrainingRecord,
  PayrollAdjustment
} from '../../../types/backoffice';
import { payrollRuns } from '../../../data/finance';
import {
  leaveRequests,
  profileOf,
  attendance,
  profiles,
  candidates,
  evaluations,
  trainingRecords,
  companyAssets,
  employeeDocuments
} from '../../../data/hr';
import { advancePayrollRun, returnPayrollRun, type PayrollPaymentInput, payPayrollRun } from '../../hr/payrollEngine';
import { approveAttendanceDeductions } from '../../hr/attendanceImport';
import {
  canRecordAttendance,
  type AttendanceCorrectionInput,
  correctAttendanceRecord
} from '../../hr/attendanceCorrection';
import { leaveChain, leaveStageOf, decideLeaveStep } from '../../hr/complianceEngine';
import { auditSensitive } from '../../security/audit';
import { contractTermsPatch, type ContractTermsInput } from '../../hr/contractTerms';
import { employees, employeeById } from '../../../data/employees';
import { nextCode, featureOn } from '../../../data/settings';
import { must, nextSerial } from '../../engineUtils';
import { roleOfUser, can } from '../../../lib/permissions';
import { accountOf } from '../../security/accounts';
import { onApproved, type SensitiveChange, proposeChange } from '../../security/sensitiveChanges';
import { now, notify, plusDays } from './shared';

export function advancePayroll(id: string, role: RoleId, actorId: string): PayrollRun {
  const run = must(
    payrollRuns.find((r) => r.id === id),
    'Payroll run'
  );
  if (run.kind === 'final' && run.status === 'draft' && custody(run.entries?.[0]?.employeeId ?? '').length)
    throw new Error('hr.final.err.assets');
  Object.assign(run, advancePayrollRun(run, role, actorId, now(), linesOf(run)));
  // Owed to staff from here on (accounting › postPayroll).
  if (run.status === 'approved') run.accrued = true;
  auditSensitive(actorId, 'payroll', `payroll run: ${run.status}`, run.id);
  if (run.status === 'submitted') notifyPayroll('finance', run, 'to review', 'بانتظار المراجعة');
  else if (run.status === 'reviewed' && !run.approvals)
    notifyPayroll('management', run, 'needs approval', 'بانتظار الاعتماد');
  else if (run.status === 'approved') notifyPayroll('finance', run, 'approved, to pay', 'معتمدة بانتظار الدفع');
  return run;
}

const notifyPayroll = (dept: 'hr' | 'finance' | 'management', run: PayrollRun, en: string, ar: string) =>
  notify(
    'approval',
    dept,
    { en: `Payroll ${run.month} ${en}`, ar: `رواتب ${run.month} ${ar}` },
    { en: '', ar: '' },
    `/finance/payroll?run=${encodeURIComponent(run.id)}`
  );

/** Accounts or the GM / CEO send a run back to HR with the reason. */
export function returnPayroll(id: string, role: RoleId, actorId: string, reason: string): PayrollRun {
  const run = must(
    payrollRuns.find((r) => r.id === id),
    'Payroll run'
  );
  Object.assign(run, returnPayrollRun(run, role, actorId, reason, now()));
  auditSensitive(actorId, 'payroll', `returned payroll run: ${reason.trim()}`, run.id);
  notifyPayroll('hr', run, 'sent back', 'أُعيدت للتعديل');
  return run;
}

/** Accounts pays an approved run by WPS, bank transfer or manually, with date, reference and proof. */
export function payPayroll(id: string, role: RoleId, actorId: string, input: PayrollPaymentInput): PayrollRun {
  const run = must(
    payrollRuns.find((r) => r.id === id),
    'Payroll run'
  );
  if (run.payments?.length) throw new Error('finance.payroll.alreadyPaid');
  Object.assign(run, payPayrollRun(run, role, actorId, input, now()));
  auditSensitive(actorId, 'payroll', `paid payroll run by ${input.method} (${input.reference.trim()})`, run.id);
  return run;
}

/* ---------- HR ---------- */

export function requestLeave(input: Omit<LeaveRequest, 'id' | 'code' | 'status'>): LeaveRequest {
  if (!leaveType(input.type)?.active) throw new Error('hr.leave.err.type');
  const row: LeaveRequest = {
    ...input,
    id: `lv-${nextSerial()}`,
    code: nextCode('leave'),
    status: 'pending',
    approvalStage: 'departmentManager'
  };
  leaveRequests.unshift(row);
  return row;
}

export function decideLeave(id: string, approve: boolean, actorId: string, role: RoleId, note?: string): LeaveRequest {
  const row = must(
    leaveRequests.find((l) => l.id === id),
    'Leave'
  );
  // A rejection always says why, so the employee knows.
  if (!approve && !note?.trim()) throw new Error('hr.leave.noteRequired');
  const profile = profileOf(row.employeeId);
  const chain = leaveChain(row.employeeId, profile?.managerId);
  const stage = leaveStageOf(row, chain);
  const next = decideLeaveStep(row, { id: actorId, role }, chain, approve);
  const pay = leaveType(row.type)?.payPercent ?? 100;
  if (next.status === 'approved' && pay < 100) {
    // Its days come off the pay of their months, so those payrolls are still open.
    if (row.from.slice(0, 7) < openMonth()) throw new Error('hr.att.payrollClosed');
    row.payPercent = pay;
    next.payPercent = pay;
  }
  Object.assign(row, next, {
    decisions: [...(row.decisions ?? []), { by: actorId, at: now(), stage, approve, note: note?.trim() || undefined }]
  });
  if (next.status === 'approved' && profile && (leaveType(row.type)?.days ?? null) !== null)
    profile.balances[row.type] = Math.max(0, (profile.balances[row.type] ?? 0) - row.days);
  // The department manager approved: the request now waits for the HR Manager.
  if (row.status === 'pending' && row.approvalStage === 'hr' && stage === 'departmentManager') {
    const name = employees.find((e) => e.id === row.employeeId)?.name;
    notify(
      'approval',
      'hr',
      {
        en: `Leave request ${row.code} awaits HR approval`,
        ar: `طلب الإجازة ${row.code} بانتظار اعتماد الموارد البشرية`
      },
      {
        en: `${name?.en ?? row.employeeId} · ${row.days} days`,
        ar: `${name?.ar ?? row.employeeId} · ${row.days} يوم`
      },
      `/hr/leave?open=${encodeURIComponent(row.id)}`
    );
  }
  auditSensitive(actorId, 'leave', approve ? 'approved leave step' : 'rejected leave request', row.code);
  return row;
}

export function addAttendanceRecords(records: Omit<AttendanceRecord, 'id'>[], actorId: string): AttendanceRecord[] {
  // Manual entry and imports are HR only, whoever calls the engine.
  if (!canRecordAttendance(roleOfUser(actorId))) throw new Error('hr.att.correct.hrOnly');
  if (records.some((r) => (r.status === 'absent' || r.status === 'late') && onApprovedLeave(r.employeeId, r.date)))
    throw new Error('hr.att.onLeave');
  const created = records.map((record, index) => ({
    ...record,
    original: undefined,
    corrections: undefined,
    id: `att-${nextSerial()}-${index}`
  }));
  attendance.unshift(...created);
  auditSensitive(actorId, 'attendance', `imported ${created.length} attendance rows`, created[0]?.date ?? 'attendance');
  return created;
}

/** HR corrects a recorded day with a reason; the original values and each correction stay on the record. */
export function correctAttendance(id: string, input: AttendanceCorrectionInput, actorId: string): AttendanceRecord {
  const row = must(
    attendance.find((a) => a.id === id),
    'Attendance record'
  );
  const role = roleOfUser(actorId);
  Object.assign(row, correctAttendanceRecord(row, input, role, actorId, now()));
  const last = row.corrections?.[row.corrections.length - 1];
  auditSensitive(
    actorId,
    'attendance',
    `corrected attendance (${last?.before.status} ${last?.before.checkIn ?? '—'}-${last?.before.checkOut ?? '—'} → ${row.status} ${row.checkIn ?? '—'}-${row.checkOut ?? '—'}): ${input.reason.trim()}`,
    `${row.employeeId} ${row.date.slice(0, 10)}`
  );
  return row;
}

export function decideAttendanceDeductions(ids: string[], approve: boolean, actorId: string): void {
  const updated = approveAttendanceDeductions(attendance, ids, actorId, approve);
  attendance.splice(0, attendance.length, ...updated);
  auditSensitive(
    actorId,
    'attendance',
    approve ? 'approved payroll deductions' : 'rejected payroll deductions',
    ids.join(',')
  );
}

export interface HireInput {
  name: string;
  /** Free text; the job title's names when `titleCode` is picked. */
  title?: string;
  /** ROL-02: any open department of HR › Organisation (the ten base codes among them). */
  dept: string;
  /** ROL-02: a job title of HR › Organisation, of that department or one above it. */
  titleCode?: string;
  branch: BranchId;
  email: string;
  phone: string;
  basic: number;
  /** Who the new hire reports to; defaults to the head of the department. Same department or management only. */
  managerId?: string;
}

/**
 * Adds an employee and their HR profile. The manager defaults to the department head (a new sales engineer joins the
 * Sales Manager's team, which drives the sales row scope); HR may pick another manager in the department or management.
 */
export function hireEmployee({
  name,
  title,
  dept: unit,
  titleCode,
  branch,
  email,
  phone,
  basic,
  managerId
}: HireInput): Employee {
  // ROL-02: `dept` becomes the base department whose permissions apply; the sub-department and title come with it.
  const place = placement(unit, titleCode);
  const dept = place.dept;
  const manager = managerId?.trim() || departmentManagerOf(dept);
  const blocked = managerBlocker(dept, manager, employees);
  if (blocked) throw new Error(blocked);
  const id = `emp-${employees.length + 1}`;
  const employee: Employee = {
    id,
    code: nextCode('employee'),
    name: { en: name, ar: name },
    title: place.title ?? { en: title ?? '', ar: title ?? '' },
    dept,
    ...(place.unit ? { unit: place.unit } : {}),
    ...(place.titleCode ? { titleCode: place.titleCode } : {}),
    // GEN-02: one branch unless Settings › Features has several on: a new employee joins the head office.
    branch: featureOn('multiBranch') ? branch : 'dubai',
    email,
    phone
  };
  employees.push(employee);
  employeeById[id] = employee;
  profiles.push({
    employeeId: id,
    managerId: manager,
    hireDate: now(),
    birthDate: now(),
    nationality: { en: '—', ar: '—' },
    nationalId: '—',
    contractType: 'permanent',
    contractEnd: plusDays(now(), 3650),
    basic,
    allowances: 0,
    balances: openingBalances()
  });
  return employee;
}

/** Moves a candidate; a rejection may carry the reason, which is cleared when the candidate moves on again. */
export function moveCandidate(id: string, stage: CandidateStage, reason?: string) {
  const row = must(
    candidates.find((c) => c.id === id),
    'Candidate'
  );
  row.stage = stage;
  row.rejectionReason = stage === 'rejected' ? reason?.trim() || row.rejectionReason : undefined;
}

export function addCandidate(input: Omit<Candidate, 'id' | 'stage' | 'appliedAt' | 'rating'>): Candidate {
  const row: Candidate = { ...input, id: `cd-${nextSerial()}`, stage: 'applied', rating: 3, appliedAt: now() };
  candidates.unshift(row);
  return row;
}

export function completeEvaluation(id: string, scores: number[]): Evaluation {
  const ev = must(
    evaluations.find((e) => e.id === id),
    'Evaluation'
  );
  // Completed reviews, and the past cycles imported from the old system, are read-only.
  if (ev.status === 'completed' || ev.migrated) throw new Error('hr.ev.alreadyCompleted');
  ev.kpis = ev.kpis.map((k, i) => ({ ...k, score: scores[i] ?? k.score }));
  ev.rating = Math.round(ev.kpis.reduce((s, k) => s + k.score, 0) / ev.kpis.length) / 20;
  ev.status = 'completed';
  return ev;
}

export function completeTraining(id: string) {
  must(
    trainingRecords.find((x) => x.id === id),
    'Training'
  ).status = 'completed';
}

export function assignAsset(id: string, employeeId: string, returnDue?: string): CompanyAsset {
  const a = must(
    companyAssets.find((x) => x.id === id),
    'Asset'
  );
  Object.assign(a, { employeeId, assignedAt: now(), returnDue, status: 'assigned' });
  return a;
}

export function returnAsset(id: string): CompanyAsset {
  const a = must(
    companyAssets.find((x) => x.id === id),
    'Asset'
  );
  Object.assign(a, { employeeId: undefined, assignedAt: undefined, returnDue: undefined, status: 'available' });
  return a;
}

/** HR edits an employee's personal and job data. Salary changes go through approval (hr › payEngine). */
export interface EmployeeUpdateInput extends ContractTermsInput {
  name: string;
  title?: string;
  /** ROL-02: any open department of HR › Organisation; a closed one only if the employee is already in it. */
  dept: string;
  titleCode?: string;
  branch: BranchId;
  email: string;
  phone: string;
  managerId?: string;
  nationality: string;
  nationalId: string;
  birthDate: string;
  hireDate: string;
  contractType: EmployeeProfile['contractType'];
  contractEnd?: string;
  bankIban?: string;
}

/**
 * ROL-02: whoever moves to another department starts there without the extra roles of the old one; an account whose
 * main role does not work in the new department closes until the administrator gives it one that does.
 */
function accessAfterMove(employeeId: string, dept: DeptId, actorId: string) {
  const account = accountOf(employeeId);
  if (!account || account.builtIn || !account.active || ['ceo', 'gm', 'systemAdmin'].includes(account.role)) return;
  const stays = can(account.role, dept, 'edit') || can(account.role, dept, 'approve');
  if (stays && !account.extraRoles?.length) return;
  Object.assign(account, { extraRoles: [], active: stays, updatedAt: now(), updatedBy: actorId });
  auditSensitive(actorId, 'security', `access reviewed after a move to ${dept}`, employeeId);
}

onApproved('salaryIban', (employeeId, after) => {
  const profile = profileOf(employeeId);
  if (profile) profile.bankIban = (after.bankIban as string | null) ?? undefined;
});

export function updateEmployee(id: string, input: EmployeeUpdateInput, actorId: string): Employee {
  const employee = must(
    employees.find((e) => e.id === id),
    'Employee'
  );
  const profile = must(profileOf(id), 'Profile');
  const place = placement(input.dept, input.titleCode, employee.unit ?? employee.dept);
  input = { ...input, dept: place.dept };
  const title = place.title ?? {
    en: input.title ?? '',
    ar: employee.title.en === input.title ? employee.title.ar : (input.title ?? '')
  };
  const manager = input.managerId?.trim() || undefined;
  if (manager === id) throw new Error('hr.edit.selfManager');
  if (manager) {
    const blocked = managerBlocker(place.dept, manager, employees);
    if (blocked) throw new Error(blocked);
  }
  if (input.contractType === 'fixedTerm' && !input.contractEnd) throw new Error('hr.edit.contractEndRequired');
  // Contract terms: each left out keeps what is on file.
  const terms = contractTermsPatch(input);
  if (employee.dept !== place.dept) accessAfterMove(id, place.dept, actorId);
  // S-6: the salary account has its own call (setSalaryAccount); this one keeps the account on file.
  if (
    input.bankIban !== undefined &&
    (input.bankIban.replace(/\s/g, '').toUpperCase() || undefined) !== profile.bankIban
  )
    throw new Error('hr.edit.ibanSeparate');
  Object.assign(employee, {
    name: { en: input.name, ar: employee.name.en === input.name ? employee.name.ar : input.name },
    title,
    dept: place.dept,
    unit: place.unit,
    titleCode: place.titleCode,
    // GEN-02: the branch changes only while Settings › Features has several branches on.
    branch: featureOn('multiBranch') ? input.branch : employee.branch,
    email: input.email,
    phone: input.phone
  });
  employeeById[id] = employee;
  Object.assign(profile, {
    managerId: manager,
    nationality:
      profile.nationality.en === input.nationality
        ? profile.nationality
        : { en: input.nationality, ar: input.nationality },
    nationalId: input.nationalId,
    birthDate: input.birthDate,
    hireDate: input.hireDate,
    contractType: input.contractType,
    contractEnd: input.contractType === 'fixedTerm' ? (input.contractEnd as string) : plusDays(input.hireDate, 3650),
    ...terms
  });
  auditSensitive(actorId, 'employee', 'updated employee profile', id);
  return employee;
}

export type SalaryAccountResult = { employeeId: string; bankIban: string | null } | SensitiveChange;

/**
 * S-6: the bank account the salary is paid into (hr.setSalaryAccount, recent sign-in). Set for the first time it is
 * saved; a change to one on file waits for Accounts and the answer is the waiting change.
 */
export function setSalaryAccount(id: string, bankIban: string | undefined, actorId: string): SalaryAccountResult {
  const profile = must(profileOf(id), 'Profile');
  const iban = bankIban?.replace(/\s/g, '').toUpperCase() || undefined;
  if (iban && !/^AE\d{21}$/.test(iban)) throw new Error('hr.edit.ibanInvalid');
  if (iban === profile.bankIban) return { employeeId: id, bankIban: iban ?? null };
  if (profile.bankIban)
    return proposeChange('salaryIban', id, { bankIban: profile.bankIban }, { bankIban: iban ?? null }, actorId);
  profile.bankIban = iban;
  auditSensitive(actorId, 'employee', 'set the salary bank account', id);
  return { employeeId: id, bankIban: iban ?? null };
}

export interface DocumentInput {
  /** Set to renew or replace an existing document; blank adds a new one. */
  id?: string;
  employeeId: string;
  kind: DocumentKind;
  number: string;
  /** Blank or left out only for an offer letter (it does not expire). */
  expiry?: string;
  file?: PaymentProof;
}

/** HR adds an employee document, or renews one (new number, expiry and scan replace the old ones). */
export function saveEmployeeDocument(input: DocumentInput, actorId: string): EmployeeDocument {
  if (!employees.some((e) => e.id === input.employeeId)) throw new Error('hr.edit.unknownEmployee');
  const file = input.file ? { ...input.file, uploadedBy: actorId, uploadedAt: now() } : undefined;
  if (input.id) {
    const doc = must(
      employeeDocuments.find((d) => d.id === input.id),
      'Document'
    );
    Object.assign(doc, {
      kind: input.kind,
      number: input.number,
      expiry: input.expiry || undefined,
      file: file ?? doc.file,
      updatedAt: now()
    });
    auditSensitive(actorId, 'employee', `renewed ${doc.kind} document`, doc.employeeId);
    return doc;
  }
  const doc: EmployeeDocument = {
    id: `doc-${nextSerial()}`,
    employeeId: input.employeeId,
    kind: input.kind,
    number: input.number,
    expiry: input.expiry || undefined,
    file,
    updatedAt: now()
  };
  employeeDocuments.unshift(doc);
  auditSensitive(actorId, 'employee', `added ${doc.kind} document`, doc.employeeId);
  return doc;
}

export function updateCandidate(
  id: string,
  input: Pick<Candidate, 'name' | 'position' | 'source' | 'email' | 'phone' | 'notes' | 'rating'>
): Candidate {
  const row = must(
    candidates.find((c) => c.id === id),
    'Candidate'
  );
  Object.assign(row, input);
  return row;
}

export function addTraining(input: Omit<TrainingRecord, 'id'>): TrainingRecord {
  if (!employees.some((e) => e.id === input.employeeId)) throw new Error('hr.edit.unknownEmployee');
  const row: TrainingRecord = { ...input, id: `tr-${nextSerial()}` };
  trainingRecords.unshift(row);
  return row;
}

export type PayrollAdjustmentInput = Pick<
  PayrollAdjustment,
  'employeeId' | 'allowances' | 'overtime' | 'deductions' | 'note' | 'split'
>;

/** HR sets one employee's extra allowances, overtime and deductions on a draft run; all zero removes it. */
export function setPayrollAdjustment(runId: string, input: PayrollAdjustmentInput, actorId: string): PayrollRun {
  const run = must(
    payrollRuns.find((r) => r.id === runId),
    'Payroll run'
  );
  if (run.status !== 'draft' || !isMonthly(run)) throw new Error('hr.adj.notDraft');
  if (!employees.some((e) => e.id === input.employeeId)) throw new Error('hr.edit.unknownEmployee');
  const others = (run.adjustments ?? []).filter((a) => a.employeeId !== input.employeeId);
  const empty = !input.allowances && !input.overtime && !input.deductions && !input.split;
  run.adjustments = empty ? others : [...others, { ...input, note: input.note.trim(), by: actorId, at: now() }];
  auditSensitive(actorId, 'payroll', `adjusted pay for ${input.employeeId}: ${input.note.trim()}`, run.id);
  return run;
}
