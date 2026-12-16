import { z } from 'zod';
import type {
  EquipmentCategory,
  EquipmentMoveKind,
  EquipmentOwnership,
  IncidentKind,
  InspectionKind,
  InspectionStatus,
  NcrSource,
  PermitType,
  Severity
} from '../../types/site';
import type { SystemId } from '../../types/domain';
import { choice, date, minText, numberText, optionalText, text } from '../../lib/validation';
import { permitWindowProblem } from './hseRules';
import { dubaiInstant, isClock, isDay } from './siteDates';

/** Form rules of the Site Operations screens. The engine checks the same rules again on save. */

/** An optional calendar day: empty, or a real YYYY-MM-DD. */
const optionalDay = () => z.string().refine((v) => !v || isDay(v), 'validation.date');

export const equipmentSchema = z
  .object({
    nameEn: text(),
    nameAr: optionalText(),
    category: choice<EquipmentCategory>(),
    make: text(),
    model: optionalText(),
    plateOrSerial: text(),
    ownership: choice<EquipmentOwnership>(),
    supplierId: z.string().optional(),
    dailyRate: numberText({ min: 0, max: 1_000_000 }),
    operatorId: z.string().optional(),
    hourMeter: numberText({ min: 0 }),
    nextServiceDate: optionalDay(),
    insuranceExpiry: optionalDay(),
    registrationExpiry: optionalDay(),
    projectId: z.string().optional()
  })
  .refine((v) => v.ownership !== 'rented' || Boolean(v.supplierId), {
    path: ['supplierId'],
    message: 'siteOps.equipment.err.supplier'
  })
  .refine((v) => v.ownership !== 'rented' || v.dailyRate > 0, {
    path: ['dailyRate'],
    message: 'siteOps.equipment.err.rate'
  });

export const moveSchema = z
  .object({
    kind: choice<EquipmentMoveKind>(),
    projectId: z.string().optional(),
    date: date(),
    note: optionalText()
  })
  .refine((v) => v.kind !== 'allocate' || Boolean(v.projectId), {
    path: ['projectId'],
    message: 'siteOps.err.project'
  })
  .refine((v) => v.kind !== 'retire' || v.note.length >= 3, { path: ['note'], message: 'siteOps.err.reason' });

const hours = () => numberText({ min: 0, max: 24 });

export const equipmentLogSchema = z
  .object({
    equipmentId: choice(),
    date: date(),
    hoursWorked: hours(),
    idleHours: hours(),
    fuelLitres: numberText({ min: 0, max: 5000 }),
    operatorId: z.string().optional(),
    note: optionalText()
  })
  .refine((v) => v.hoursWorked + v.idleHours > 0 && v.hoursWorked + v.idleHours <= 24, {
    path: ['hoursWorked'],
    message: 'siteOps.equipment.err.hours'
  });

/** Why a record goes back or is refused: the reader acts on it. */
export const reasonSchema = z.object({ reason: minText(3) });

/** A real calendar day (a date field). */
const day = () => z.string().refine((v) => isDay(v), 'validation.date');
/** A Dubai wall-clock time, `HH:MM`. */
const clock = () => z.string().trim().refine(isClock, 'siteOps.hse.err.time');
const INJURIES: readonly string[] = ['firstAid', 'medicalTreatment', 'lostTime'];

/** The incident form; the project is chosen once, when it is reported (hseRules.incidentProblem has the same rules). */
export const incidentSchema = (isNew: boolean) =>
  z
    .object({
      projectId: isNew ? text() : z.string().optional(),
      date: day(),
      time: clock(),
      kind: choice<IncidentKind>(),
      severity: choice<Severity>(),
      location: minText(2),
      description: minText(5),
      personsInjured: numberText({ min: 0, max: 500, integer: true }),
      lostDays: numberText({ min: 0, max: 365, integer: true }),
      immediateAction: optionalText(),
      rootCause: optionalText(),
      correctiveAction: optionalText()
    })
    .refine((v) => v.kind !== 'nearMiss' || v.personsInjured === 0, {
      path: ['personsInjured'],
      message: 'siteOps.hse.err.nearMissInjured'
    })
    .refine((v) => !INJURIES.includes(v.kind) || v.personsInjured > 0, {
      path: ['personsInjured'],
      message: 'siteOps.hse.err.injured'
    })
    .refine((v) => (v.kind === 'lostTime') === v.lostDays > 0, {
      path: ['lostDays'],
      message: 'siteOps.hse.err.lostDays'
    });

export const toolboxTalkSchema = z.object({
  projectId: text(),
  date: day(),
  topic: minText(3),
  conductedBy: text(),
  attendees: numberText({ min: 1, max: 1000, integer: true }),
  durationMinutes: numberText({ min: 5, max: 240, integer: true }),
  notes: optionalText()
});

/** A permit request: its window is two Dubai date-times, at most seven days apart and not over yet. */
export const permitSchema = z
  .object({
    projectId: text(),
    type: choice<PermitType>(),
    description: minText(5),
    fromDate: day(),
    fromTime: clock(),
    toDate: day(),
    toTime: clock()
  })
  .superRefine((v, ctx) => {
    const problem = permitWindowProblem(
      dubaiInstant(v.fromDate, v.fromTime),
      dubaiInstant(v.toDate, v.toTime),
      Date.now()
    );
    if (problem) ctx.addIssue({ code: 'custom', path: ['toDate'], message: problem });
  });

export const closePermitSchema = z.object({ note: optionalText() });

/** An inspection request; a re-inspection keeps the project of the request it follows. */
export const inspectionSchema = (choosesProject: boolean) =>
  z.object({
    projectId: choosesProject ? text() : z.string().optional(),
    kind: choice<InspectionKind>(),
    trade: choice<SystemId>(),
    location: minText(2),
    description: minText(5),
    requestedFor: day(),
    consultantRef: optionalText()
  });

/** The consultant's decision: comments unless plainly approved (inspectionRules.decisionProblem). */
export const decisionSchema = z
  .object({ status: choice<InspectionStatus>(), comments: optionalText() })
  .refine((v) => v.status === 'approved' || v.comments.length >= 3, {
    path: ['comments'],
    message: 'siteOps.inspections.err.comments'
  });

/** An NCR; the project is chosen once, when it is raised. */
export const ncrSchema = (isNew: boolean) =>
  z.object({
    projectId: isNew ? text() : z.string().optional(),
    raisedBy: choice<NcrSource>(),
    trade: choice<SystemId>(),
    severity: choice<Severity>(),
    location: minText(2),
    description: minText(5),
    dueDate: day(),
    inspectionId: z.string().optional(),
    rootCause: optionalText(),
    correctiveAction: optionalText()
  });
