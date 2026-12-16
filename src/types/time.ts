import type { L } from './domain';
import type { PaymentProof } from './backoffice';

/** HR-04, HR-06, HR-07, HR-09: attendance rules and requests, leave types, overtime and vehicles. */
export interface Shift {
  id: string;
  name: L;
  start: string;
  end: string;
  breakMinutes: number;
  graceMinutes: number;
  /** 0 Sunday … 6 Saturday. */
  days: number[];
}

export interface LeaveTypeRule {
  id: string;
  name: L;
  /** Days a year; null: no balance is kept. */
  days: number | null;
  payPercent: number;
  accrual: 'none' | 'monthly' | 'yearly';
  /** Most days carried into a new year; null: all. */
  carryOver: number | null;
  active: boolean;
  /** The first month a new accrual adds days. */
  since?: string;
}

export const overtimeKinds = ['day', 'night', 'rest', 'holiday'] as const;
export type OvertimeKind = (typeof overtimeKinds)[number];

export interface TimeRule {
  from: string;
  dayDivisor: number;
  lateFraction: number;
}

export interface TimePolicy {
  /** False until HR confirms the rules. */
  confirmed: boolean;
  /** What a day's and a late day's pay are, by month, oldest first. */
  rules: TimeRule[];
  shifts: Shift[];
  leaveTypes: LeaveTypeRule[];
  overtime: { hoursPerDay: number; rates: Record<OvertimeKind, number> };
}

export interface TimePolicyInput extends Partial<Omit<TimePolicy, 'rules'>> {
  rule?: TimeRule;
}

interface Decided {
  status: 'pending' | 'approved' | 'rejected';
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  at: string;
}

export const workPlaces = ['office', 'site', 'warehouse', 'field'] as const;
export type WorkPlace = (typeof workPlaces)[number];

export interface AttendanceRequest extends Decided {
  id: string;
  employeeId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  place?: WorkPlace;
  reason: string;
}

export interface OvertimeEntry extends Decided {
  id: string;
  employeeId: string;
  date: string;
  hours: number;
  kind: OvertimeKind;
  projectId?: string;
  reason: string;
  by: string;
  /** The payroll that pays it. */
  payMonth?: string;
  /** Its pay, for HR and whom it pays. */
  amount?: number;
  /** HR-09: paid (default), or taken as time off added to the annual leave. */
  compensation?: OvertimeCompensation;
  /** The leave days time off added, once approved. */
  leaveDays?: number;
}

export type OvertimeCompensation = 'pay' | 'timeOff';
export const overtimeCompensations: OvertimeCompensation[] = ['pay', 'timeOff'];

export interface VehicleHandover {
  id: string;
  assetId: string;
  employeeId: string;
  outAt: string;
  outKm: number;
  outCondition: string;
  inAt?: string;
  inKm?: number;
  inCondition?: string;
  /** HR-06: the project it was handed over for, for cost allocation. */
  projectId?: string;
}

/** HR-06: the company's vehicle costs, allocated by department or project. */
export interface FleetCosts {
  by: 'department' | 'project';
  /** A department id, a project id, or `unallocated`. */
  rows: { key: string; amount: number; cases: number }[];
  total: number;
}

/** What the register keeps of a vehicle besides its asset. */
export interface VehicleDetails {
  plate?: string;
  licenceExpiry?: string;
  insuranceExpiry?: string;
  serviceDate?: string;
  serviceKm?: number;
  mileage: number;
}

export interface Vehicle extends VehicleDetails {
  id: string;
  code: string;
  name: string;
  employeeId?: string;
  status: 'assigned' | 'available' | 'retired';
  handovers: VehicleHandover[];
}

export const violationKinds = ['traffic', 'parking', 'toll', 'site', 'equipment', 'customer'] as const;

export interface VehicleViolation {
  id: string;
  assetId: string;
  kind: (typeof violationKinds)[number];
  at: string;
  amount: number;
  reference?: string;
  description: string;
  evidence: PaymentProof;
  by: string;
  status: 'pending' | 'decided' | 'dropped';
  /** Who had the vehicle then, for whoever decides. */
  suggestedDriverId?: string;
  driverId?: string;
  party?: 'company' | 'employee' | 'shared';
  employeeAmount: number;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  /** What we paid the authority. */
  paid?: { date: string; reference: string; by: string };
  /** The payroll deduction that recovers the employee's part. */
  deductionId?: string;
}
