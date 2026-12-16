import type { Employee, SystemId } from '../../types/domain';
import type { TeamRole } from '../../types/operations';
import type {
  AttendanceRecord,
  Candidate,
  CandidateStage,
  CompanyAsset,
  EmployeeDocument,
  EmployeeProfile,
  Evaluation,
  LeaveRequest,
  PayrollRun,
  TrainingRecord
} from '../../types/backoffice';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  assetKeys,
  attendanceKeys,
  candidateKeys,
  documentKeys,
  employeeKeys,
  evaluationKeys,
  leaveKeys,
  payrollKeys,
  profileKeys,
  summaryKeys,
  teamKeys,
  trainingKeys
} from '../../lib/api/queryKeys';
import type {
  DocumentInput,
  EmployeeUpdateInput,
  HireInput,
  PayrollAdjustmentInput,
  SalaryAccountResult
} from '../backoffice/engine';
import type { AttendanceCorrectionInput } from './attendanceCorrection';
import type { PayrollCostRow } from './hrReports';
import { payContract } from './payContract';
import { timeContract } from './timeContract';
import { lettersContract } from './lettersContract';
import type { AssetInput, TrainingChanges } from './hrRecords';
import type { DepartmentInput, JobTitle, JobTitleInput, OrgDepartment } from './orgEngine';

/** ROL-02: HR › Organisation. */
export const orgKeys = {
  departments: ['hr', 'departments'] as const,
  jobTitles: ['hr', 'jobTitles'] as const
};

export const hrContract = {
  listEmployees: read<Employee[]>('/hr/employees'),
  listProfiles: read<EmployeeProfile[]>('/hr/profiles'),
  listAttendance: read<AttendanceRecord[]>('/hr/attendance'),
  listLeave: read<LeaveRequest[]>('/hr/leave'),
  listCandidates: read<Candidate[]>('/hr/candidates'),
  listEvaluations: read<Evaluation[]>('/hr/evaluations'),
  listDocuments: read<EmployeeDocument[]>('/hr/documents'),
  listTraining: read<TrainingRecord[]>('/hr/training'),
  listAssets: read<CompanyAsset[]>('/hr/assets'),
  /** Payroll cost per month and department, totals only (no salary per person): HR Manager, CEO and GM. */
  payrollCost: read<PayrollCostRow[]>('/hr/reports/payroll-cost'),
  /** Who is in each technical role, the field crew, the maintenance team and their certified systems. */
  teams: read<{
    teamByRole: Record<TeamRole, string[]>;
    fieldTeam: string[];
    maintenanceTeam: string[];
    skills: Record<string, SystemId[]>;
  }>('/hr/teams'),

  /** ROL-02: departments and sub-departments, their base department and head. */
  listDepartments: read<OrgDepartment[]>('/hr/departments'),
  /** ROL-02: job titles with their department and grade. */
  listJobTitles: read<JobTitle[]>('/hr/job-titles'),
  createDepartment: write<OrgDepartment, DepartmentInput>('POST', '/hr/departments', [orgKeys.departments]),
  updateDepartment: write<OrgDepartment, { code: string } & DepartmentInput>('PATCH', '/hr/departments/:code', [
    orgKeys.departments,
    orgKeys.jobTitles
  ]),
  createJobTitle: write<JobTitle, JobTitleInput>('POST', '/hr/job-titles', [orgKeys.jobTitles]),
  updateJobTitle: write<JobTitle, { code: string } & JobTitleInput>('PATCH', '/hr/job-titles/:code', [
    orgKeys.jobTitles
  ]),

  hire: write<Employee, HireInput>('POST', '/hr/employees', [
    orgKeys.departments,
    orgKeys.jobTitles,
    employeeKeys.all,
    profileKeys.all,
    teamKeys.all,
    payrollKeys.all,
    ...summaryKeys
  ]),
  importAttendance: write<AttendanceRecord[], { records: Omit<AttendanceRecord, 'id'>[] }>(
    'POST',
    '/hr/attendance/import',
    [attendanceKeys.all, payrollKeys.all]
  ),
  /** HR corrects a recorded day; a reason is required and the original values are kept. */
  correctAttendance: write<AttendanceRecord, { id: string } & AttendanceCorrectionInput>(
    'PATCH',
    '/hr/attendance/:id',
    [attendanceKeys.all, payrollKeys.all]
  ),
  decideAttendanceDeductions: write<null, { ids: string[]; approve: boolean }>('POST', '/hr/attendance/deductions', [
    attendanceKeys.all,
    payrollKeys.all
  ]),
  /** A rejection may carry the reason. */
  moveCandidate: write<null, { id: string; stage: CandidateStage; reason?: string }>(
    'PATCH',
    '/hr/candidates/:id/stage',
    [candidateKeys.all]
  ),
  addCandidate: write<Candidate, Omit<Candidate, 'id' | 'stage' | 'appliedAt' | 'rating'>>('POST', '/hr/candidates', [
    candidateKeys.all
  ]),
  updateCandidate: write<
    Candidate,
    { id: string } & Pick<Candidate, 'name' | 'position' | 'source' | 'email' | 'phone' | 'notes' | 'rating'>
  >('PATCH', '/hr/candidates/:id', [candidateKeys.all]),
  /** HR edits personal and job data (salary is set on the salary screen). */
  updateEmployee: write<Employee, { id: string } & EmployeeUpdateInput>('PATCH', '/hr/employees/:id', [
    orgKeys.departments,
    orgKeys.jobTitles,
    employeeKeys.all,
    profileKeys.all,
    teamKeys.all
  ]),
  /** S-6: the salary bank account (recent sign-in); a change to one on file comes back as a change Accounts decides. */
  setSalaryAccount: write<SalaryAccountResult, { id: string; bankIban?: string }>(
    'PUT',
    '/hr/employees/:id/salary-account',
    [employeeKeys.all, profileKeys.all]
  ),
  /** HR adds an employee document or renews one (with `id`), with the scanned copy. */
  saveDocument: write<EmployeeDocument, DocumentInput>('POST', '/hr/documents', [documentKeys.all, ...summaryKeys]),
  addTraining: write<TrainingRecord, Omit<TrainingRecord, 'id'>>('POST', '/hr/training', [trainingKeys.all]),
  /** HR adjusts one employee's pay on a draft payroll run. */
  adjustPayroll: write<PayrollRun, { id: string } & PayrollAdjustmentInput>('POST', '/hr/payroll/:id/adjustments', [
    payrollKeys.all
  ]),
  requestLeave: write<LeaveRequest, Omit<LeaveRequest, 'id' | 'code' | 'status'>>('POST', '/hr/leave', [
    leaveKeys.all,
    ...summaryKeys
  ]),
  /** A rejection needs a note; an approval may carry one. */
  decideLeave: write<null, { ids: string[]; approve: boolean; note?: string }>('POST', '/hr/leave/decide', [
    leaveKeys.all,
    ...summaryKeys
  ]),
  ...payContract,
  ...timeContract,
  ...lettersContract,
  completeEvaluation: write<null, { id: string; scores: number[] }>('POST', '/hr/evaluations/:id/complete', [
    evaluationKeys.all
  ]),
  completeTraining: write<null, { id: string }>('POST', '/hr/training/:id/complete', [trainingKeys.all]),
  assignAsset: write<null, { id: string; employeeId: string; returnDue?: string }>('POST', '/hr/assets/:id/assign', [
    assetKeys.all
  ]),
  returnAsset: write<null, { id: string }>('POST', '/hr/assets/:id/return', [assetKeys.all]),
  /** HR corrects a planned course; completed training stays as recorded. */
  updateTraining: write<TrainingRecord, { id: string } & TrainingChanges>('PATCH', '/hr/training/:id', [
    trainingKeys.all
  ]),
  /** Removes a planned course that will not take place. */
  deleteTraining: write<null, { id: string }>('DELETE', '/hr/training/:id', [trainingKeys.all]),
  /** Registers equipment that can be handed to staff. */
  addAsset: write<CompanyAsset, AssetInput>('POST', '/hr/assets', [assetKeys.all]),
  updateAsset: write<CompanyAsset, { id: string } & AssetInput>('PATCH', '/hr/assets/:id', [assetKeys.all]),
  /** Disposes of or writes off an asset that is not assigned; it stays in the register. */
  retireAsset: write<CompanyAsset, { id: string; reason: string }>('POST', '/hr/assets/:id/retire', [assetKeys.all]),
  /** The employee (or HR) withdraws a pending request, or an approved one that has not started. */
  cancelLeave: write<LeaveRequest, { id: string; reason?: string }>('POST', '/hr/leave/:id/cancel', [
    leaveKeys.all,
    profileKeys.all,
    ...summaryKeys
  ])
};

export const hrRepository = createRepository(hrContract, apiClient, 'hr');
