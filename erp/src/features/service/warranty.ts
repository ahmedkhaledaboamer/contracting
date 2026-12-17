import type { SystemId } from '../../types/domain';
import type { AmcContract, AmcTerm, DeviceRecord, WarrantySource, WarrantyStatus } from '../../types/backoffice';
import type { Project } from '../../types/operations';
import { dayOf, remainingDays, termEnd, termOn } from './amcTerms';

/**
 * The defects liability period of each trade, in calendar months, used when the project's handover record does not set
 * its own warranty length. Structural works carry the longest cover, waterproofing its usual 10-year guarantee is
 * tracked as 120 months; services and finishes the common 12 to 24 months of UAE contracts.
 */
const systemWarrantyMonths: Record<SystemId, number> = {
  earthworks: 12,
  concrete: 120,
  masonry: 12,
  waterproofing: 120,
  finishes: 12,
  joinery: 24,
  electrical: 24,
  plumbing: 24,
  hvac: 24,
  fireSafety: 24,
  external: 12,
  roads: 12
};

export interface WarrantyTerms {
  start: string;
  months: number;
  end: string;
  source: WarrantySource;
}

/**
 * Warranty of a handed-over project or one of its systems. It starts on the signed handover certificate date,
 * else on the handover record's start date, else on the project end date. The length is the handover record's
 * months, else the catalog term for the system, else 12 months.
 */
export function warrantyTermsOf(project: Pick<Project, 'handover' | 'endDate'>, system?: SystemId): WarrantyTerms {
  const handover = project.handover;
  const source: WarrantySource = handover?.signedAt ? 'certificate' : handover ? 'handover' : 'completion';
  const start = dayOf(handover?.signedAt ?? handover?.warrantyStart ?? project.endDate);
  const months = handover?.warrantyMonths ?? (system ? systemWarrantyMonths[system] : undefined) ?? 12;
  return { start, months, end: termEnd(start, months), source };
}

/** Writes the warranty dates onto an installed device from its project, so every screen reads the same dates. */
export function applyDeviceWarranty(device: DeviceRecord, project: Pick<Project, 'handover' | 'endDate'>) {
  // An imported device keeps the warranty dates of the old system.
  if (device.migrated) return device;
  const terms = warrantyTermsOf(project, device.system);
  device.warrantyStart = terms.start;
  device.warrantyMonths = terms.months;
  device.warrantyEnd = terms.end;
  device.warrantySource = terms.source;
  return device;
}

/**
 * Cover for a ticket: an AMC term on the project covering the system comes first, then the device's warranty (or,
 * without a device, the project's handover warranty). Undefined when the ticket is not linked to a project.
 */
export function warrantyStatusOf({
  projectId,
  clientId,
  system,
  device,
  project,
  amcs,
  at = new Date().toISOString()
}: {
  projectId?: string;
  /** The client: an AMC on a system another company installed covers the client's tickets without a project. */
  clientId?: string;
  system?: SystemId;
  device?: Pick<DeviceRecord, 'warrantyEnd'>;
  project?: Pick<Project, 'handover' | 'endDate'>;
  amcs: (Pick<AmcContract, 'projectId' | 'clientId' | 'coverage'> & {
    terms: Pick<AmcTerm, 'startDate' | 'endDate'>[];
  })[];
  at?: string;
}): WarrantyStatus | undefined {
  const amc = amcs.some(
    (a) =>
      (a.projectId ? a.projectId === projectId : !projectId && !!clientId && a.clientId === clientId) &&
      (!system || a.coverage.includes(system)) &&
      termOn(a, at) !== undefined
  );
  if (amc) return 'amc';
  if (!projectId) return undefined;
  const end = device?.warrantyEnd ?? (project?.handover ? warrantyTermsOf(project, system).end : undefined);
  if (!end) return 'expired';
  return remainingDays(end, dayOf(at)) >= 0 ? 'inWarranty' : 'expired';
}

export const warrantyTone: Record<WarrantyStatus, 'success' | 'danger' | 'info'> = {
  inWarranty: 'success',
  expired: 'danger',
  amc: 'info'
};
