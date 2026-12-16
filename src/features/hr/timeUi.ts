import { useCallback, useMemo } from 'react';
import { z } from 'zod';
import { useAppSelector } from '../../store';
import { useFixedList, useListLabel } from '../../hooks/useFixedLists';
import { hrRepository } from './repository';
import { timeKeys } from '../../lib/api/queryKeys';
import { useList } from '../../lib/api/useCommand';
import { amount, choice, date, minText, numberText, optionalText, quantity, text } from '../../lib/validation';
import type { OvertimeCompensation, OvertimeKind, VehicleViolation, WorkPlace } from '../../types/time';
import { useProfiles } from '../backoffice/api';
import { proofField } from '../finance/schemas';
import { shiftOn, statusOf } from './timeRules';

/** Hooks and form rules of the time and vehicle screens. */
export const useTimePolicy = () => useList(timeKeys.list({ of: 'policy' }), hrRepository.timePolicy);
export const useAttendanceRequests = () =>
  useList(timeKeys.list({ of: 'requests' }), hrRepository.listAttendanceRequests);
export const useOvertime = () => useList(timeKeys.list({ of: 'overtime' }), hrRepository.listOvertime);
export const useVehicles = () => useList(timeKeys.list({ of: 'vehicles' }), hrRepository.listVehicles);
export const useViolations = () => useList(timeKeys.list({ of: 'violations' }), hrRepository.listViolations);
export const useFleetCosts = (enabled: boolean) =>
  useList(timeKeys.list({ of: 'fleetCosts' }), hrRepository.fleetCosts, { enabled });

/** The leave types of HR's rules; Settings › Fixed lists may rename or switch off the first three. */
export function useLeaveTypes() {
  const { data } = useTimePolicy();
  const lang = useAppSelector((s) => s.ui.language);
  const listed = useFixedList('leaveTypes');
  const label = useListLabel('leaveTypes');
  return useMemo(() => {
    const types = data?.leaveTypes ?? [];
    const nameOf = (id: string) => label(id, types.find((x) => x.id === id)?.name);
    const off = (id: string) => listed.some((x) => x.id === id && !x.active);
    const all = (types.length ? types : listed).map((x) => ({ value: x.id, label: nameOf(x.id) }));
    return {
      types,
      nameOf,
      all,
      /** What a new request may ask for. */
      options: all.filter((o) => !off(o.value) && types.find((x) => x.id === o.value)?.active !== false),
      /** Types with a balance. */
      withBalance: all.filter((o) => types.find((x) => x.id === o.value)?.days !== null)
    };
    // `lang` renames the types.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, listed, label, lang]);
}

/** The status the clock and the employee's shift give a day. */
export function useStatusFor() {
  const { data: policy } = useTimePolicy();
  const { data: profiles } = useProfiles();
  return useCallback(
    (employeeId: string, date: string, checkIn?: string) =>
      statusOf(
        policy && shiftOn(profiles?.find((p) => p.employeeId === employeeId)?.shifts, policy, date),
        checkIn || undefined
      ),
    [policy, profiles]
  );
}

const clock = z.string().refine((v) => !v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), 'attendance.import.invalidTime');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'validation.date');
/** An empty field: no limit. */
const orNone = (max: number) =>
  z
    .string()
    .trim()
    .refine((v) => !v || (Number(v) >= 0 && Number(v) <= max), 'validation.invalid')
    .transform((v) => (v ? Number(v) : null));

export const askSchema = z
  .object({ date: date(), checkIn: clock, checkOut: clock, place: z.string().optional(), reason: minText(3) })
  .refine((v) => v.checkIn || v.checkOut, { path: ['checkIn'], message: 'hr.attReq.err.times' })
  .transform((v) => ({ ...v, place: (v.place || undefined) as WorkPlace | undefined }));
export const overtimeSchema = z.object({
  employeeId: choice(),
  date: date(),
  hours: numberText({ min: 0.25, max: 24 }),
  kind: choice<OvertimeKind>(),
  projectId: z.string().optional(),
  compensation: choice<OvertimeCompensation>(),
  reason: minText(3)
});
export const ruleSchema = z.object({
  from: month,
  dayDivisor: numberText({ min: 1, max: 31 }),
  lateFraction: numberText({ min: 0, max: 1 })
});
export const shiftSchema = z.object({
  nameEn: text(),
  nameAr: optionalText(),
  start: clock.refine(Boolean, 'validation.required'),
  end: clock.refine(Boolean, 'validation.required'),
  graceMinutes: quantity(0, 240),
  breakMinutes: quantity(0, 480),
  days: z.array(z.string())
});
export const leaveTypeSchema = z.object({
  nameEn: text(),
  nameAr: optionalText(),
  days: orNone(365),
  payPercent: numberText({ min: 0, max: 100 }),
  accrual: z.enum(['none', 'monthly', 'yearly']),
  carryOver: orNone(365),
  active: z.enum(['yes', 'no'])
});
const rate = () => numberText({ min: 0, max: 5 });
export const overtimeRulesSchema = z.object({
  hoursPerDay: numberText({ min: 1, max: 24 }),
  day: rate(),
  night: rate(),
  rest: rate(),
  holiday: rate()
});
export const shiftAssignSchema = z.object({ employeeId: choice(), shiftId: z.string(), from: date() });
export const balanceSchema = z.object({
  employeeId: choice(),
  type: choice(),
  days: z
    .string()
    .trim()
    .refine((v) => Boolean(Number(v)) && Math.abs(Number(v)) <= 365, 'validation.invalid')
    .transform(Number),
  reason: minText(3)
});
export const vehicleSchema = z.object({
  plate: optionalText(),
  licenceExpiry: optionalText(),
  insuranceExpiry: optionalText(),
  serviceDate: optionalText(),
  serviceKm: orNone(9_999_999),
  mileage: quantity(0)
});
export const takeBackSchema = z.object({ mileage: quantity(0), condition: minText(2) });
export const handoverSchema = takeBackSchema.extend({ employeeId: choice(), projectId: z.string().optional() });
export const violationSchema = z.object({
  assetId: choice(),
  kind: choice<VehicleViolation['kind']>(),
  date: date(),
  time: clock.refine(Boolean, 'validation.required'),
  amount: amount(),
  reference: optionalText(),
  description: minText(3),
  evidence: proofField()
});
export const partySchema = z
  .object({
    party: z.enum(['company', 'employee', 'shared', 'dropped'], { error: 'validation.required' }),
    driverId: z.string().optional(),
    employeeAmount: z.string().optional(),
    reason: minText(3)
  })
  .refine((v) => (v.party !== 'employee' && v.party !== 'shared') || v.driverId, {
    path: ['driverId'],
    message: 'hr.fleet.err.driver'
  })
  .refine((v) => v.party !== 'shared' || Number(v.employeeAmount) > 0, {
    path: ['employeeAmount'],
    message: 'hr.fleet.err.share'
  });
export const recoverSchema = z.object({
  type: choice(),
  month: choice(),
  installments: numberText({ min: 1, max: 60, integer: true })
});
export const paidSchema = z.object({ date: date(), reference: text() });
