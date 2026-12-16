import { issued, openBalance } from '../utils/finance';
import type { Client, Deal, DeptId, L, WorkflowCase } from '../types/domain';
import type {
  AmcRow,
  DocumentRow,
  InvoiceRow,
  ProjectRow,
  QuotationRow,
  TicketRow,
  TimelineEvent
} from '../types/records';
import { deals } from './deals';
import {
  amcContracts,
  invoices as liveInvoices,
  payments as livePayments,
  preventiveVisits,
  tickets as liveTickets
} from './finance';
import { projects as liveProjects } from './projects';
import { projectProgress } from '../utils/projects';
import { boqs as liveBoqs, quotations as liveQuotations, surveys as liveSurveys } from './chain';
import { clients } from './clients';
import { nextCode } from './settings';
import { submittals as liveSubmittals } from './salesRecords';
import { workflowCases } from './workflows';
import { between, rand } from './seed';
import { daysAgo, hoursAgo } from '../lib/dates';
import { amcStatusOf } from '../features/service/amcTerms';

export interface ClientRecords {
  deals: Deal[];
  workflow?: WorkflowCase;
  quotations: QuotationRow[];
  projects: ProjectRow[];
  invoices: InvoiceRow[];
  tickets: TicketRow[];
  amc: AmcRow | null;
  documents: DocumentRow[];
  timeline: TimelineEvent[];
}

const timelineActions: { action: L; dept: DeptId; actor: string }[] = [
  { action: { en: 'captured the lead from', ar: 'استقبل العميل من' }, dept: 'marketing', actor: 'emp-9' },
  { action: { en: 'completed the site survey', ar: 'أكمل معاينة الموقع' }, dept: 'presales', actor: 'emp-10' },
  { action: { en: 'submitted BOQ revision', ar: 'قدّم مراجعة جدول الكميات' }, dept: 'presales', actor: 'emp-10' },
  { action: { en: 'sent quotation', ar: 'أرسل عرض السعر' }, dept: 'sales', actor: 'owner' },
  { action: { en: 'approved quotation', ar: 'اعتمد عرض السعر' }, dept: 'management', actor: 'emp-1' },
  { action: { en: 'recorded payment', ar: 'سجّل الدفعة' }, dept: 'finance', actor: 'emp-13' },
  { action: { en: 'uploaded daily site report for', ar: 'رفع التقرير اليومي لـ' }, dept: 'technical', actor: 'emp-17' },
  {
    action: { en: 'logged a call with the client about', ar: 'سجّل مكالمة مع العميل بخصوص' },
    dept: 'sales',
    actor: 'owner'
  }
];

/** An earlier, already approved quotation of each active client, from before the system went live. */
const pastQuotationCodes = new Map(
  clients.filter((c) => c.status !== 'prospect').map((c) => [c.id, nextCode('quotation')])
);

/** What the client owes on issued invoices. */
export const clientBalance = (clientId: string) =>
  liveInvoices.filter((i) => i.clientId === clientId && issued(i)).reduce((sum, i) => sum + openBalance(i), 0);

export function buildClientRecords(client: Client): ClientRecords {
  const seed = Number(client.id.split('-')[1]);
  const clientDeals = deals.filter((d) => d.clientId === client.id);
  const workflow = workflowCases.find((w) => w.clientId === client.id);
  const isProspect = client.status === 'prospect';

  const quotations: QuotationRow[] = liveQuotations
    .filter((q) => q.clientId === client.id)
    .map((q) => ({
      code: q.code,
      version: q.version,
      title: q.title,
      value: q.net,
      discount: q.discount,
      status: q.status,
      validUntil: q.validUntil
    }));
  const pastQuotation = pastQuotationCodes.get(client.id);
  if (!isProspect && pastQuotation) {
    quotations.push({
      code: pastQuotation,
      version: 1,
      title: { en: 'Boundary Wall & External Works – Phase 1', ar: 'السور والأعمال الخارجية – المرحلة الأولى' },
      value: Math.round(client.lifetimeValue * 0.35),
      discount: 6,
      status: 'approved',
      validUntil: daysAgo(between(seed, 120, 300))
    });
  }

  const projects: ProjectRow[] = liveProjects
    .filter((p) => p.clientId === client.id)
    .map((p) => ({
      code: p.code,
      title: p.title,
      progress: projectProgress(p),
      health: p.health,
      pmId: p.pmId,
      value: p.value,
      startDate: p.startDate
    }));

  const invoices: InvoiceRow[] = liveInvoices
    .filter((i) => i.clientId === client.id && issued(i))
    .map((i) => ({
      code: i.code,
      milestone: i.label,
      amount: i.net,
      vat: i.vat,
      paid: i.paid,
      balance: openBalance(i),
      status: i.status as InvoiceRow['status'],
      dueDate: i.dueDate
    }));

  const tickets: TicketRow[] = liveTickets
    .filter((x) => x.clientId === client.id)
    .map((x) => ({
      code: x.code,
      subject: x.subject,
      priority: x.priority,
      status:
        x.status === 'resolved' || x.status === 'closed' ? 'resolved' : x.status === 'open' ? 'open' : 'inProgress',
      slaHours: Math.round(
        (new Date(x.slaDue).getTime() - new Date(x.firstResponseAt ?? Date.now()).getTime()) / 3_600_000
      ),
      techId: x.techId,
      openedAt: x.openedAt
    }));

  const contracts = amcContracts.filter((a) => a.clientId === client.id);
  const contract = contracts.find((a) => !a.cancellation) ?? contracts[0];
  const visits = preventiveVisits.filter((v) => v.amcId === contract?.id);
  const amc: AmcRow | null = contract
    ? {
        code: contract.code,
        status: amcStatusOf(contract, new Date().toISOString()),
        coverage: contract.coverage,
        visitsPerYear: contract.visitsPerYear,
        visitsDone: visits.filter((v) => v.status === 'done' && v.date.slice(0, 10) >= contract.startDate.slice(0, 10))
          .length,
        nextVisit: visits.find((v) => v.status === 'scheduled')?.date ?? contract.endDate,
        endDate: contract.endDate,
        value: contract.value
      }
    : null;

  const docKinds: [string, L][] = [
    ['Site_Survey_Report.pdf', { en: 'Survey report', ar: 'تقرير معاينة' }],
    ['BOQ_Rev3.xlsx', { en: 'BOQ', ar: 'جدول كميات' }],
    ['Signed_Contract.pdf', { en: 'Contract', ar: 'عقد' }],
    ['Shop_Drawings_GF.dwg', { en: 'Shop drawing', ar: 'مخطط تنفيذي' }],
    ['Material_Submittal_Waterproofing.pdf', { en: 'Submittal', ar: 'تقديم فني' }],
    ['Concrete_Cube_Test_Report.pdf', { en: 'Test report', ar: 'تقرير اختبار' }]
  ];

  const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  // Files actually uploaded for this client: site survey photos / documents and submittal drawings.
  const uploaded: DocumentRow[] = [
    ...liveSurveys
      .filter((s) => s.clientId === client.id)
      .flatMap((s) =>
        (s.attachments ?? []).map((a) => ({
          id: a.id,
          name: a.name,
          kind: { en: 'Survey file', ar: 'ملف معاينة' },
          version: 1,
          size: megabytes(a.size),
          uploadedBy: a.uploadedBy,
          date: a.uploadedAt,
          url: a.url
        }))
      ),
    ...liveSubmittals
      .filter((x) => x.clientId === client.id)
      .flatMap((x) =>
        (x.files ?? []).map((a) => ({
          id: a.id,
          name: a.name,
          kind: { en: 'Submittal', ar: 'تقديم فني' },
          version: x.revision,
          size: megabytes(a.size),
          uploadedBy: a.uploadedBy,
          date: a.uploadedAt,
          url: a.url
        }))
      )
  ];

  const seeded: DocumentRow[] = docKinds.slice(0, isProspect ? 1 : 6).map(([name, kind], i) => ({
    id: `doc-${seed}-${i}`,
    name,
    kind,
    version: 1 + ((seed + i) % 3),
    size: `${(0.4 + rand(seed + i) * 8).toFixed(1)} MB`,
    uploadedBy: ['emp-10', 'emp-10', client.ownerId, 'emp-18', 'emp-10', 'emp-17'][i],
    date: daysAgo(between(seed * 2 + i, 2, 160))
  }));

  const clientInvoices = new Set(liveInvoices.filter((i) => i.clientId === client.id).map((i) => i.id));
  const targets = [
    client.code,
    liveSurveys.find((x) => x.clientId === client.id)?.code,
    liveBoqs.find((x) => x.clientId === client.id)?.code,
    quotations[0]?.code,
    quotations[0]?.code,
    livePayments.find((x) => x.invoiceId && clientInvoices.has(x.invoiceId))?.code,
    projects[0]?.code,
    projects[0]?.code
  ];
  const timeline: TimelineEvent[] = timelineActions
    .slice(0, isProspect ? 2 : 8)
    .flatMap((a, i) => {
      const target = targets[i];
      if (!target) return [];
      return [
        {
          id: `ev-${seed}-${i}`,
          actorId: a.actor === 'owner' ? client.ownerId : a.actor,
          action: a.action,
          target,
          time: hoursAgo((8 - i) * between(seed + i, 18, 60)),
          dept: a.dept
        }
      ];
    })
    .reverse();

  const documents = [...uploaded, ...seeded];

  return { deals: clientDeals, workflow, quotations, projects, invoices, tickets, amc, documents, timeline };
}
