import type { AppNotification, L } from '../../types/domain';
import type { AmcContract, DeviceRecord, Invoice } from '../../types/backoffice';
import type { DelayCause, DelayRecord, DelayStatus, EscalationLevel, Project, TechTask } from '../../types/operations';
import type { RoleId } from '../../types/domain';
import type { Lead } from '../../types/records';
import { roles } from '../../lib/permissions';
import { leads as chainLeads } from '../../data/chain';
import { daysOverdue, isLeadFollowUpOverdue } from '../sales/followUpAging';
import { finishVariance, plannedFinishOf } from '../projects/delays';
import { expiryReminders } from '../service/expiryReminders';
import { isMissed } from '../service/visitRules';
import type { PreventiveVisit } from '../../types/backoffice';
import { dayOf } from '../service/amcTerms';
import { employeeDocumentAlerts } from '../hr/documentAlerts';
import { employeeById } from '../../data/employees';
import type { EmployeeDocument, EmployeeProfile } from '../../types/backoffice';
import type { Vehicle, VehicleDetails } from '../../types/time';
import { appSettings, automationSettings, holidayDates } from '../../data/settings';
import { leaveRequests, profileOf, profiles as allProfiles } from '../../data/hr';
import { probationAlerts } from '../hr/contractTerms';
import { leaveChain, leaveStageOf } from '../hr/complianceEngine';
import type { LeaveRequest } from '../../types/backoffice';
import type { Payment, PettyCash, Ticket } from '../../types/backoffice';
import { approvalEscalations, ticketEscalations, type WaitingRequest } from './escalation';
import { installmentReminderMessage } from '../settings/engine';

/** The person who holds a role; alerts go to people, not to a whole department. */
const holder = (role: RoleId) => roles.find((r) => r.id === role)?.userId ?? '';

const DAY = 86_400_000;
const MISSED_ESCALATE_DAYS = 3;

/** One row of the Delay report: the PM's delay record when filed, or a placeholder until it is. */
export interface DelayReport {
  taskId: string;
  taskCode?: string;
  projectId: string;
  recordId?: string;
  cause?: DelayCause;
  reason: L;
  ownerId: string;
  correctiveAction: L;
  targetDate?: string;
  status: DelayStatus | 'unrecorded';
  escalation: EscalationLevel;
  /** When the task was escalated to the Technical Manager (3 days late by default, Settings › Automation). */
  escalatedAt?: string;
  lateDays?: number;
  materialRequestId?: string;
  purchaseOrderId?: string;
}

const unrecorded = {
  reason: { en: 'Cause not recorded yet', ar: 'لم يُسجَّل سبب التأخير بعد' },
  correctiveAction: {
    en: 'Awaiting the delay record from the Project Manager',
    ar: 'بانتظار سجل التأخير من مدير المشروع'
  }
};

/** Builds or refreshes the report row from the delay record, so the report never shows stale text. */
function upsertDelayRow(task: TechTask | undefined, projectId: string, record: DelayRecord | undefined, now: Date) {
  const taskId = task?.id ?? record?.taskId ?? '';
  const index = delayReports.findIndex((row) => row.taskId === taskId);
  const previous = index >= 0 ? delayReports[index] : undefined;
  const row: DelayReport = {
    taskId,
    taskCode: task?.code,
    projectId,
    recordId: record?.id,
    cause: record?.cause,
    reason: record?.detail ?? unrecorded.reason,
    ownerId: record?.ownerId ?? task?.assigneeId ?? '',
    correctiveAction: record?.correctiveAction ?? unrecorded.correctiveAction,
    targetDate: record?.targetDate,
    status: record?.status ?? 'unrecorded',
    escalation: record?.escalation ?? previous?.escalation ?? 'projectManager',
    escalatedAt: previous?.escalatedAt,
    lateDays: task ? finishVariance(task, now) : previous?.lateDays,
    materialRequestId: record?.materialRequestId ?? task?.materialRequestId,
    purchaseOrderId: record?.purchaseOrderId ?? task?.purchaseOrderId
  };
  if (index >= 0) delayReports[index] = row;
  else delayReports.unshift(row);
  return row;
}

export interface ReminderLog {
  kind: 'installment' | 'amc' | 'warranty';
  recordId: string;
  /** The invoice, AMC or project code, for the follow-up log. */
  code: string;
  at: string;
  days: number;
  /** AMC / warranty reminder threshold reached: 30, 15, 7 or 0 (expiry). */
  threshold?: number;
  /** Installments: what the customer is sent, from the default template in Settings › Templates. */
  message?: { channel: 'sms' | 'email'; body: L };
}

/** A Sales Manager created a new customer although one with the same phone or email existed. */
interface DuplicateOverride {
  at: string;
  actorId: string;
  clientId: string;
  reason: string;
}

/** SEC-05: an export (table, dashboard or printed document): who, what, in which format and how many rows. */
export interface ExportLogEntry {
  at: string;
  actorId: string;
  name: string;
  format: 'csv' | 'xlsx' | 'print';
  rows: number | null;
}

/** SEC-07 / TC-07: a call refused because it was outside the caller's role or scope. */
export interface DeniedAccessEntry {
  at: string;
  actorId: string;
  /** The contract key (domain.operation) of the refused call. */
  endpoint: string;
  method: string;
  path: string;
}

/** Everything the scheduled checks produced, for the Delay report and follow-up logs, and the export log. */
export interface AlertsLog {
  delays: DelayReport[];
  reminders: ReminderLog[];
  duplicateOverrides: DuplicateOverride[];
  exports: ExportLogEntry[];
  /** Refused calls; only the CEO, the GM and the system administrator receive them (empty for others). */
  denied: DeniedAccessEntry[];
}

export const exportLog: ExportLogEntry[] = [];

export const delayReports: DelayReport[] = [];
export const reminderLogs: ReminderLog[] = [];
const sent = new Set<string>();

const enc = encodeURIComponent;
/** Opens the task's details (`?open=` takes the code or the id). */
const taskLink = (code: string) => `/technical/tasks?open=${enc(code)}`;

const daysUntil = (date: string, now: Date) => Math.ceil((new Date(date).getTime() - now.getTime()) / DAY);

function alert(target: AppNotification[], key: string, item: Omit<AppNotification, 'id' | 'read'>): boolean {
  if (sent.has(key)) return false;
  sent.add(key);
  target.unshift({ ...item, id: `auto-${key}`, read: false });
  return true;
}

export function computeAutomaticAlerts(input: {
  now?: Date;
  tasks: TechTask[];
  projects: Project[];
  invoices: Invoice[];
  amcs: AmcContract[];
  /** Installed devices, for warranty expiry per project and end date. */
  devices?: DeviceRecord[];
  notifications: AppNotification[];
  /** Preventive visits, for the missed ones. */
  visits?: PreventiveVisit[];
  /** HR-06: vehicles in use, for their licence, insurance and service. */
  vehicles?: (Pick<Vehicle, 'id' | 'code' | 'name'> & Partial<VehicleDetails>)[];
  /** Leads to check for overdue follow-ups; defaults to the live lead list. */
  leads?: Lead[];
  /** Employee documents (visa, Emirates ID, passport, labour card, contract) to check for expiry. */
  documents?: EmployeeDocument[];
  /** HR profiles, for the end of probation; defaults to the live list. */
  profiles?: EmployeeProfile[];
  /** Leave requests to check for a start date that passed without a decision; defaults to the live list. */
  leaves?: LeaveRequest[];
  /** ROL-05: supplier payments, petty cash and tickets to check for escalation (none when left out). */
  payments?: Payment[];
  petty?: PettyCash[];
  tickets?: Ticket[];
}) {
  const now = input.now ?? new Date();
  const timing = automationSettings;

  // Employee document expiry goes to the HR Manager at 30, 15 and 7 days before (Settings › Automation), and on or after
  // the date.
  employeeDocumentAlerts(input.documents ?? [], now, (id) => employeeById[id]?.name, timing.documentExpiryDays).forEach(
    ({ key, ...item }) => alert(input.notifications, key, { ...item, recipientId: holder('hrManager') })
  );

  // The end of an employee's probation goes to the HR Manager 14 days before and on the day, once each.
  probationAlerts(input.profiles ?? allProfiles, now, (id) => employeeById[id]?.name).forEach(({ key, ...item }) =>
    alert(input.notifications, key, { ...item, recipientId: holder('hrManager') })
  );

  // HR-06: a vehicle's licence, insurance and service, to HR; a service also by its mileage.
  (input.vehicles ?? []).forEach((v) => {
    const tell = (key: string, en: string, ar: string, when: string, late: boolean) =>
      alert(input.notifications, `vehicle-${v.id}-${key}`, {
        type: late ? 'overdue' : 'sla',
        dept: 'hr',
        recipientId: holder('hrManager'),
        title: { en: `${v.name}: ${en} due`, ar: `${v.name}: موعد ال${ar}` },
        body: { en: `${v.code} · ${when}`, ar: `${v.code} · ${when}` },
        link: `/hr/fleet?open=${enc(v.id)}`,
        time: now.toISOString()
      });
    const dates: [string, string, string | undefined][] = [
      ['licence', 'ترخيص', v.licenceExpiry],
      ['insurance', 'تأمين', v.insuranceExpiry],
      ['service', 'صيانة', v.serviceDate]
    ];
    dates.forEach(([key, ar, date]) => {
      if (!date) return;
      const left = daysUntil(date, now);
      const stage = left <= 0 ? 0 : [...timing.documentExpiryDays].sort((a, b) => a - b).find((s) => left <= s);
      if (stage !== undefined) tell(`${key}-${date}-${stage}`, key, ar, date, stage === 0);
    });
    if (v.serviceKm && (v.mileage ?? 0) >= v.serviceKm)
      tell(`km-${v.serviceKm}`, 'service', 'صيانة', `${v.mileage} km`, true);
  });

  // A leave request still pending on its start date goes to whoever must decide now (the department manager, then
  // HR), and to the HR Manager in any case, so it is decided or withdrawn instead of being taken without approval.
  const today = dayOf(now.toISOString());
  (input.leaves ?? leaveRequests)
    .filter((leave) => leave.status === 'pending' && dayOf(leave.from) <= today)
    .forEach((leave) => {
      const days = Math.max(0, Math.floor((now.getTime() - new Date(leave.from).getTime()) / DAY));
      const name = employeeById[leave.employeeId]?.name;
      const item = {
        type: 'overdue' as const,
        dept: 'hr' as const,
        title: {
          en: `Leave ${leave.code} started without a decision`,
          ar: `الإجازة ${leave.code} بدأت دون قرار`
        },
        body: {
          en: `${name?.en ?? leave.employeeId} · started ${days} days ago`,
          ar: `${name?.ar ?? leave.employeeId} · بدأت منذ ${days} يوم`
        },
        link: `/hr/leave?open=${enc(leave.id)}`,
        time: now.toISOString()
      };
      const managerId = profileOf(leave.employeeId)?.managerId;
      const decider =
        leaveStageOf(leave, leaveChain(leave.employeeId, managerId)) === 'departmentManager'
          ? managerId
          : holder('hrManager');
      if (decider)
        alert(input.notifications, `leave-${leave.id}-${leave.from}-decider`, { ...item, recipientId: decider });
      if (decider !== holder('hrManager'))
        alert(input.notifications, `leave-${leave.id}-${leave.from}-hr`, { ...item, recipientId: holder('hrManager') });
    });

  // An overdue lead follow-up reminds the owner, and escalates to the Sales Manager once it is the set number of days
  // overdue (1 by default, that is at once).
  (input.leads ?? chainLeads)
    .filter((lead) => isLeadFollowUpOverdue(lead, now))
    .forEach((lead) => {
      const days = daysOverdue(lead.nextFollowUp as string, now);
      const key = `lead-${lead.id}-${lead.nextFollowUp}`;
      const link = `/sales/leads?open=${enc(lead.id)}`;
      alert(input.notifications, `${key}-owner`, {
        type: 'overdue',
        dept: 'sales',
        recipientId: lead.ownerId,
        title: { en: `Follow-up overdue: ${lead.code}`, ar: `متابعة متأخرة: ${lead.code}` },
        body: { en: `${days} days overdue`, ar: `متأخرة ${days} يوم` },
        link,
        time: now.toISOString()
      });
      if (days < timing.followUpEscalationDays) return;
      alert(input.notifications, `${key}-manager`, {
        type: 'overdue',
        dept: 'sales',
        recipientId: holder('salesManager'),
        title: { en: `Lead follow-up escalated: ${lead.code}`, ar: `تصعيد متابعة عميل محتمل: ${lead.code}` },
        body: {
          en: `The next follow-up is ${days} days overdue.`,
          ar: `المتابعة التالية متأخرة ${days} يوم.`
        },
        link,
        time: now.toISOString()
      });
    });

  input.tasks
    .filter((task) => task.status !== 'done' && new Date(plannedFinishOf(task)) < now)
    .forEach((task) => {
      const late = Math.floor((now.getTime() - new Date(plannedFinishOf(task)).getTime()) / DAY);
      const project = input.projects.find((item) => item.id === task.projectId);
      const record = project?.delayRecords?.find((r) => r.taskId === task.id);
      alert(input.notifications, `task-${task.id}-assignee`, {
        type: 'overdue',
        dept: 'technical',
        recipientId: task.assigneeId,
        title: { en: `Task ${task.code} is delayed`, ar: `المهمة ${task.code} متأخرة` },
        body: { en: 'Update the task plan and corrective action.', ar: 'حدّث خطة المهمة والإجراء التصحيحي.' },
        link: taskLink(task.code),
        time: now.toISOString()
      });
      // The project's PM records the delay and the corrective action.
      if (project?.pmId)
        alert(input.notifications, `task-${task.id}-pm`, {
          type: 'overdue',
          dept: 'projects',
          recipientId: project.pmId,
          title: {
            en: `Task ${task.code} on ${project.code} is delayed`,
            ar: `المهمة ${task.code} في ${project.code} متأخرة`
          },
          body: {
            en: `${late} days past the planned finish. Record the delay.`,
            ar: `متأخرة ${late} يوم عن موعد الانتهاء المخطط. سجّل التأخير.`
          },
          link: taskLink(task.code),
          time: now.toISOString()
        });
      if (late < timing.taskEscalationDays) return;

      alert(input.notifications, `task-${task.id}-manager`, {
        type: 'overdue',
        dept: 'technical',
        recipientId: holder('technicalManager'),
        title: { en: `Task ${task.code} escalated`, ar: `تم تصعيد المهمة ${task.code}` },
        body: {
          en: `Escalated to the Technical Manager after ${timing.taskEscalationDays} days.`,
          ar: `تم التصعيد للمدير الفني بعد ${timing.taskEscalationDays} أيام.`
        },
        link: taskLink(task.code),
        time: now.toISOString()
      });
      // The open delay record moves up one level: Project Manager → Technical Manager.
      if (record && record.status !== 'resolved' && record.escalation === 'projectManager') {
        record.escalation = 'technicalManager';
        record.history.push({ action: 'escalated', by: 'system', at: now.toISOString(), level: 'technicalManager' });
      }
      const row = upsertDelayRow(task, task.projectId, record, now);
      row.escalation = 'technicalManager';
      row.escalatedAt ??= now.toISOString();
      if (
        project &&
        !project.events.some((event) => event.target === task.code && event.action.en.includes('escalated'))
      ) {
        project.events.unshift({
          id: `auto-${task.id}`,
          actorId: 'system',
          action: { en: 'escalated delayed task', ar: 'صعّد المهمة المتأخرة' },
          target: task.code,
          time: now.toISOString(),
          dept: 'technical'
        });
      }
    });

  // Every filed delay record is on the report, also before escalation and after the task finished late.
  input.projects.forEach((project) =>
    (project.delayRecords ?? []).forEach((record) =>
      upsertDelayRow(
        input.tasks.find((task) => task.id === record.taskId),
        project.id,
        record,
        now
      )
    )
  );

  input.invoices
    .filter(
      (invoice) =>
        !['paid', 'pendingApproval', 'rejected', 'void'].includes(invoice.status) &&
        invoice.total - invoice.paid > 0.004
    )
    .forEach((invoice) => {
      const days = daysUntil(invoice.dueDate, now);
      const before = timing.installmentReminderDaysBefore;
      const every = Math.max(1, timing.installmentRepeatEveryDays);
      if (days !== before && days !== 0 && !(days < 0 && Math.abs(days) % every === 0)) return;
      let logged = false;
      (
        [
          { dept: 'finance', recipientId: holder('accountant') },
          { dept: 'management', recipientId: holder('gm') }
        ] as const
      ).forEach((target) => {
        logged =
          alert(input.notifications, `invoice-${invoice.id}-${days}-${target.dept}`, {
            type: 'payment',
            ...target,
            title: { en: `Installment reminder ${invoice.code}`, ar: `تذكير بالقسط ${invoice.code}` },
            body: {
              en: days > 0 ? `Due in ${days} days` : days === 0 ? 'Due today' : `${Math.abs(days)} days overdue`,
              ar: days > 0 ? `يستحق خلال ${days} أيام` : days === 0 ? 'يستحق اليوم' : `متأخر ${Math.abs(days)} أيام`
            },
            link: `/finance/invoices?open=${enc(invoice.id)}`,
            time: now.toISOString()
          }) || logged;
      });
      if (logged)
        reminderLogs.push({
          kind: 'installment',
          recordId: invoice.id,
          code: invoice.code,
          at: now.toISOString(),
          days,
          message: installmentReminderMessage(invoice, days, now)
        });
    });

  // SRV-01: a preventive visit whose day passed reaches the Maintenance Manager, and the GM after three days.
  const day = dayOf(now.toISOString());
  (input.visits ?? [])
    .filter((v) => isMissed(v, day))
    .forEach((v) => {
      const planned = dayOf(v.date);
      const late = Math.round((new Date(day).getTime() - new Date(planned).getTime()) / DAY);
      const targets: { dept: 'maintenance' | 'management'; recipientId: string }[] = [
        { dept: 'maintenance', recipientId: holder('maintenanceManager') },
        ...(late >= MISSED_ESCALATE_DAYS ? [{ dept: 'management' as const, recipientId: holder('gm') }] : [])
      ];
      targets.forEach((target) =>
        alert(input.notifications, `visit-missed-${v.id}-${planned}-${target.dept}`, {
          type: 'sla',
          ...target,
          title: { en: `Visit ${v.code} was missed`, ar: `زيارة فائتة ${v.code}` },
          body: {
            en: `Planned for ${planned}. Move it or record its report.`,
            ar: `كانت بتاريخ ${planned}. حدّد موعدًا جديدًا أو سجّل تقريرها.`
          },
          link: `/service/preventive?open=${enc(v.id)}`,
          time: now.toISOString()
        })
      );
    });

  // AMC and warranty expiry: 30, 15 and 7 days or fewer left by default and on expiry, once per term and threshold.
  expiryReminders({
    amcs: input.amcs,
    projects: input.projects,
    devices: input.devices,
    today: dayOf(now.toISOString()),
    maintenanceManagerId: holder('maintenanceManager'),
    stages: timing.contractExpiryDays
  }).forEach(({ key, kind, recordId, code, days, threshold, recipients, title, body, link }) => {
    let logged = false;
    recipients.forEach(
      (target) =>
        (logged =
          alert(input.notifications, `${key}-${target.dept}`, {
            type: 'sla',
            ...target,
            title,
            body,
            link: target.link ?? link,
            time: now.toISOString()
          }) || logged)
    );
    if (logged) reminderLogs.push({ kind, recordId, code, at: now.toISOString(), days, threshold });
  });

  // ROL-05: requests waiting for their decision, and tickets past their SLA.
  const waiting: WaitingRequest[] = [
    ...(input.invoices ?? [])
      .filter((i) => i.status === 'pendingApproval')
      .map((i) => ({
        kind: 'invoice' as const,
        id: i.id,
        code: i.code,
        makerId: i.createdBy,
        since: i.issueDate,
        link: `/finance/invoices?open=${enc(i.code)}`
      })),
    ...(input.payments ?? [])
      .filter((p) => p.direction === 'out' && p.status === 'pendingApproval')
      .map((p) => ({
        kind: 'payment' as const,
        id: p.id,
        code: p.code,
        makerId: p.by,
        since: p.date,
        link: `/finance/payments?open=${enc(p.code)}`
      })),
    ...(input.petty ?? [])
      .filter((p) => p.status === 'pending')
      .map((p) => ({
        kind: 'petty' as const,
        id: p.id,
        code: p.code,
        makerId: p.employeeId,
        since: p.date,
        link: `/finance/petty-cash?open=${enc(p.code)}`
      }))
  ];
  const calendar = { hours: appSettings.businessHours, holidays: holidayDates() };
  [
    ...approvalEscalations(waiting, now, timing.approvalEscalationHours, holder, calendar).map((e) => ({
      ...e,
      type: 'approval' as const,
      dept: 'management' as const
    })),
    ...ticketEscalations(input.tickets ?? [], now, timing.ticketEscalationHours, holder, calendar).map((e) => ({
      ...e,
      type: 'sla' as const,
      dept: 'maintenance' as const
    }))
  ].forEach(({ key, ...item }) => alert(input.notifications, key, { ...item, time: now.toISOString() }));

  return input.notifications;
}

export function resetAutomaticAlertsForTests() {
  sent.clear();
  delayReports.length = 0;
  reminderLogs.length = 0;
}
