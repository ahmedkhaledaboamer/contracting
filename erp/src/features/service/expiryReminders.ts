import type { DeptId, L } from '../../types/domain';
import type { AmcContract, DeviceRecord } from '../../types/backoffice';
import type { Project } from '../../types/operations';
import { amcStatusOf, currentTerm, expiryThresholdOf, remainingDays, type ExpiryThreshold } from './amcTerms';
import { warrantyTermsOf } from './warranty';

export interface ExpiryReminder {
  kind: 'amc' | 'warranty';
  recordId: string;
  code: string;
  /** Dedupe key: one reminder per contract term (or warranty end) and threshold. */
  key: string;
  days: number;
  threshold: ExpiryThreshold;
  /** Department and person for each copy of the alert; `link` replaces the default page for that copy. */
  recipients: { dept: DeptId; recipientId: string; link?: string }[];
  title: L;
  body: L;
  link: string;
}

const n = (days: number) => Math.abs(days);

function titleFor(kind: 'amc' | 'warranty', days: number): L {
  const [en, ar] = kind === 'amc' ? ['AMC', 'عقد الصيانة'] : ['Warranty', 'الضمان'];
  if (days > 0) return { en: `${en} expires in ${days} days`, ar: `${ar} ينتهي خلال ${days} يومًا` };
  if (days === 0) return { en: `${en} expires today`, ar: `${ar} ينتهي اليوم` };
  return { en: `${en} expired ${n(days)} days ago`, ar: `${ar} انتهى منذ ${n(days)} يومًا` };
}

/**
 * Reminders due on `today` for AMC terms and handover warranties: one at each stage (30, 15 and 7 days or fewer left by
 * default) and one on
 * expiry, each once (the caller dedupes by `key`). A record first seen late gets only its tightest threshold.
 * AMC reminders also go to the project's sales owner as a renewal opportunity. A renewed contract is quiet until its
 * new term runs low.
 */
export function expiryReminders({
  amcs,
  projects,
  devices = [],
  today,
  maintenanceManagerId,
  stages
}: {
  amcs: AmcContract[];
  projects: Project[];
  devices?: DeviceRecord[];
  today: string;
  maintenanceManagerId: string;
  /** Days before expiry that remind (Settings › Automation); 30, 15 and 7 by default. */
  stages?: readonly number[];
}): ExpiryReminder[] {
  const out: ExpiryReminder[] = [];
  const manager = { dept: 'maintenance' as const, recipientId: maintenanceManagerId };

  amcs.forEach((amc) => {
    const status = amcStatusOf(amc, today);
    // No renewal reminder for a booked renewal or a cancelled contract.
    if (status === 'renewed' || status === 'cancelled') return;
    const term = currentTerm(amc);
    const days = remainingDays(term.endDate, today);
    const threshold = expiryThresholdOf(days, stages);
    if (threshold === undefined) return;
    out.push({
      kind: 'amc',
      recordId: amc.id,
      code: amc.code,
      key: `amc-${amc.id}-t${term.no}-${threshold}`,
      days,
      threshold,
      // Sales offers the renewal from the customer's page (Sales cannot open the AMC register).
      recipients: [
        manager,
        ...(amc.salesOwnerId
          ? [
              {
                dept: 'sales' as const,
                recipientId: amc.salesOwnerId,
                link: `/clients/${encodeURIComponent(amc.clientId)}`
              }
            ]
          : [])
      ],
      title: titleFor('amc', days),
      body: {
        en: `${amc.code}: covered until ${term.endDate}. Offer the renewal.`,
        ar: `${amc.code}: التغطية حتى ${term.endDate}. اعرض التجديد على العميل.`
      },
      link: `/service/amc?open=${encodeURIComponent(amc.id)}`
    });
  });

  // One warranty per project and end date: devices of a project usually share it, so the inbox is not flooded.
  projects.forEach((project) => {
    const projectDevices = devices.filter((d) => d.projectId === project.id);
    const ends = projectDevices.length
      ? [...new Set(projectDevices.map((d) => d.warrantyEnd))]
      : project.handover
        ? [warrantyTermsOf(project).end]
        : [];
    ends.forEach((end) => {
      const days = remainingDays(end, today);
      const threshold = expiryThresholdOf(days, stages);
      if (threshold === undefined) return;
      out.push({
        kind: 'warranty',
        recordId: project.id,
        code: project.code,
        key: `warranty-${project.id}-${end}-${threshold}`,
        days,
        threshold,
        recipients: [manager],
        title: titleFor('warranty', days),
        body: {
          en: `${project.code} · ${project.title.en}: warranty until ${end}`,
          ar: `${project.code} · ${project.title.ar}: الضمان حتى ${end}`
        },
        link: `/service/warranty?open=${encodeURIComponent(project.id)}`
      });
    });
  });

  return out;
}
