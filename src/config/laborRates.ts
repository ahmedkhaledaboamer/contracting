import type { TeamRole } from '../types/operations';

/**
 * Hours paid in a month, used to turn a monthly salary (basic + allowances) into an hourly cost rate:
 * 8 hours × 26 working days, the usual UAE full-time month.
 */
export const MONTHLY_PAID_HOURS = 208;

/**
 * Default hourly cost rate in AED by technical role, used when an employee has no salary in HR.
 * Change a value here to change the default for everyone in that role; `other` covers everyone else.
 */
export const defaultLaborRates: Record<TeamRole | 'other', number> = {
  technicalManager: 60,
  projectEngineer: 45,
  siteSupervisor: 40,
  installation: 30,
  programming: 40,
  testing: 40,
  qc: 40,
  documentation: 30,
  other: 35
};
