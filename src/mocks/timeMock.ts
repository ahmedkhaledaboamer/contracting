import type { MockImplementation } from '../lib/api';
import { attendanceRequests, timePolicy } from '../data/hr';
import { roleOfUser } from '../lib/permissions';
import { hasValidProof } from '../features/backoffice/engine';
import type { timeContract } from '../features/hr/timeContract';
import {
  adjustBalance,
  askAttendance,
  decideAttendanceRequest,
  decideOvertime,
  decideViolation,
  handOver,
  listOvertime,
  listVehicles,
  listViolations,
  fleetCosts,
  payViolation,
  recordViolation,
  recoverViolation,
  requestOvertime,
  saveVehicle,
  setShift,
  setTimePolicy,
  takeBack
} from '../features/hr/timeEngine';
import { MockHttpError } from './createHandlers';

const done = (run: () => void): null => {
  run();
  return null;
};

export const timeMock: MockImplementation<typeof timeContract> = {
  timePolicy: () => timePolicy,
  setTimePolicy: (input, { actorId }) => setTimePolicy(input, actorId),
  setShift: ({ id, shiftId, from }, { actorId }) => done(() => setShift(id, shiftId, from, actorId)),
  adjustLeaveBalance: ({ id, type, days, reason }, { actorId }) =>
    done(() => adjustBalance(id, type, days, reason, actorId)),
  listAttendanceRequests: () => attendanceRequests,
  requestAttendance: (input, { actorId }) => askAttendance(input, actorId),
  decideAttendanceRequest: ({ id, approve, reason }, { actorId }) =>
    decideAttendanceRequest(id, approve, reason, actorId),
  listOvertime: (_input, { actorId }) => listOvertime(actorId),
  requestOvertime: (input, { actorId }) => {
    if (input.employeeId !== actorId && roleOfUser(actorId) !== 'hrManager')
      throw new MockHttpError(403, 'hr.leave.ownOnly');
    return requestOvertime(input, actorId);
  },
  decideOvertime: ({ id, approve, reason }, { actorId }) => done(() => decideOvertime(id, approve, reason, actorId)),
  listVehicles: (_input, { actorId }) => listVehicles(actorId),
  saveVehicle: ({ id, ...input }, { actorId }) => done(() => saveVehicle(id, input, actorId)),
  handOverVehicle: ({ id, ...input }) => done(() => handOver(id, input)),
  takeBackVehicle: ({ id, ...input }) => done(() => takeBack(id, input)),
  listViolations: (_input, { actorId }) => listViolations(actorId),
  fleetCosts: () => fleetCosts(),
  addViolation: (input, { actorId }) => {
    if (!hasValidProof(input.evidence))
      throw new MockHttpError(422, 'validation.invalid', { proof: 'finance.pay.proofRequired' });
    return recordViolation(input, actorId);
  },
  decideViolation: ({ id, ...input }, { actorId }) => decideViolation(id, input, actorId),
  recoverViolation: ({ id, ...input }, { actorId }) => recoverViolation(id, input, actorId),
  payViolation: ({ id, date, reference }, { actorId }) => payViolation(id, date, reference, actorId)
};
