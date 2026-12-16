import type {
  AttendanceRequest,
  FleetCosts,
  OvertimeEntry,
  TimePolicy,
  TimePolicyInput,
  Vehicle,
  VehicleDetails,
  VehicleViolation
} from '../../types/time';
import { read, write } from '../../lib/api';
import {
  assetKeys,
  attendanceKeys,
  payKeys,
  payrollKeys,
  profileKeys,
  summaryKeys,
  timeKeys
} from '../../lib/api/queryKeys';
import type {
  AttendanceAsk,
  HandoverInput,
  OvertimeInput,
  RecoverInput,
  ViolationDecision,
  ViolationInput
} from './timeEngine';

interface Decision {
  id: string;
  approve: boolean;
  reason?: string;
}
const fleet = [timeKeys.all, assetKeys.all];

/** HR-04, HR-06, HR-07, HR-09: the time and vehicle operations of the HR module. */
export const timeContract = {
  timePolicy: read<TimePolicy>('/hr/time-policy'),
  setTimePolicy: write<TimePolicy, TimePolicyInput>('PUT', '/hr/time-policy', [timeKeys.all, payrollKeys.all]),
  setShift: write<null, { id: string; shiftId: string | null; from: string }>('POST', '/hr/profiles/:id/shift', [
    profileKeys.all
  ]),
  adjustLeaveBalance: write<null, { id: string; type: string; days: number; reason: string }>(
    'POST',
    '/hr/profiles/:id/leave-balance',
    [profileKeys.all]
  ),
  listAttendanceRequests: read<AttendanceRequest[]>('/hr/attendance/requests'),
  requestAttendance: write<AttendanceRequest, AttendanceAsk>('POST', '/hr/attendance/requests', [timeKeys.all]),
  decideAttendanceRequest: write<AttendanceRequest, Decision>('POST', '/hr/attendance/requests/:id/decide', [
    timeKeys.all,
    attendanceKeys.all,
    payrollKeys.all
  ]),
  listOvertime: read<OvertimeEntry[]>('/hr/overtime'),
  requestOvertime: write<OvertimeEntry, OvertimeInput>('POST', '/hr/overtime', [timeKeys.all]),
  decideOvertime: write<null, Decision>('POST', '/hr/overtime/:id/decide', [
    timeKeys.all,
    payKeys.all,
    payrollKeys.all,
    ...summaryKeys
  ]),
  listVehicles: read<Vehicle[]>('/hr/vehicles'),
  saveVehicle: write<null, { id: string } & VehicleDetails>('PUT', '/hr/vehicles/:id', fleet),
  handOverVehicle: write<null, { id: string } & HandoverInput>('POST', '/hr/vehicles/:id/handover', fleet),
  takeBackVehicle: write<null, { id: string } & Omit<HandoverInput, 'employeeId'>>(
    'POST',
    '/hr/vehicles/:id/take-back',
    fleet
  ),
  listViolations: read<VehicleViolation[]>('/hr/violations'),
  fleetCosts: read<FleetCosts>('/hr/fleet-costs'),
  addViolation: write<VehicleViolation, ViolationInput>('POST', '/hr/violations', [timeKeys.all]),
  decideViolation: write<VehicleViolation, { id: string } & ViolationDecision>('POST', '/hr/violations/:id/decide', [
    timeKeys.all
  ]),
  /** The employee's part as a deduction, approved like any other. */
  recoverViolation: write<VehicleViolation, { id: string } & RecoverInput>('POST', '/hr/violations/:id/recover', [
    timeKeys.all,
    payKeys.all,
    payrollKeys.all
  ]),
  payViolation: write<VehicleViolation, { id: string; date: string; reference: string }>(
    'POST',
    '/hr/violations/:id/paid',
    [timeKeys.all]
  )
};
