import { issued, openBalance } from '../../utils/finance';
import type { Client, Deal, Employee, RoleId } from '../../types/domain';
import type { Invoice, Ticket } from '../../types/backoffice';
import type {
  CostPosting,
  DelayRecord,
  MaterialLine,
  MaterialRequest,
  Project,
  PurchaseOrder,
  Supplier,
  TechTask
} from '../../types/operations';
import { shortageOf } from '../../types/operations';
import { stageById } from '../../config/pipelineStages';
import { seesStockBalances } from '../../lib/accessPolicy';
import { financials, projectProgress } from '../../utils/projects';
import { canReceiveFinancialAiAnswers } from './permissions';
import type {
  AiSource,
  AssistantAnswer,
  AssistantContext,
  AssistantIntent,
  AssistantMessage,
  AssistantParam
} from './types';
import { exampleQuestions } from './assistant/examples';
import { normalize, parseQuestion, type ParsedQuestion } from './assistant/intents';

/** The records the assistant reads: the same lists the mock API serves to the screens. */
export interface AssistantData {
  now: Date;
  projects: Project[];
  tasks: TechTask[];
  materialRequests: MaterialRequest[];
  purchaseOrders: PurchaseOrder[];
  suppliers: Supplier[];
  invoices: Invoice[];
  tickets: Ticket[];
  deals: Deal[];
  clients: Client[];
  employees: Employee[];
  costPostings: CostPosting[];
  /** Who holds the Technical Manager role: delayed tasks escalate to them. */
  technicalManagerId?: string;
  /** Forecast weight of a deal stage (0–100) from Settings › Fixed lists; the shipped stages when absent. */
  stageProbability?: (stage: Deal['stage']) => number;
}

/** Tasks this many days late are escalated from the Project Manager to the Technical Manager (alerts engine). */
const ESCALATION_DAYS = 3;
const DAY = 86_400_000;
const K = 'ai.assistant.a';

interface Fact extends AssistantMessage {
  financial?: boolean;
}

const msg = (key: string, params?: Record<string, AssistantParam>): Fact => ({ key: `${K}.${key}`, params });
const money = (amount: number, currency: Project['currency']): AssistantParam => ({
  money: Math.round(amount),
  currency
});
const date = (iso: string): AssistantParam => ({ date: iso });
const daysBetween = (from: string, now: Date) => Math.floor((now.getTime() - new Date(from).getTime()) / DAY);

const href = {
  project: (p: Project) => `/projects/${p.id}`,
  client: (c: Client) => `/clients/${c.id}`,
  task: (code: string) => `/technical/tasks?task=${encodeURIComponent(code)}`,
  materialRequest: (projectId: string) => `/technical/material-requests?project=${projectId}`,
  purchaseOrder: (code: string) => `/procurement/orders?po=${encodeURIComponent(code)}`,
  invoice: (id: string) => `/finance/invoices?open=${encodeURIComponent(id)}`,
  ticket: (id: string) => `/service/tickets?open=${encodeURIComponent(id)}`,
  deal: (id: string) => `/sales/pipeline?open=${encodeURIComponent(id)}`
};
const projectSource = (p: Project): AiSource => ({ kind: 'project', id: p.code, label: p.code, href: href.project(p) });

interface Result {
  status: AssistantAnswer['status'];
  summary: Fact;
  facts?: Fact[];
  sources?: AiSource[];
  confidence: number;
  basedOn: Fact;
}

/* ---------- Subjects: project code, client name, or the page's project ---------- */

/** Words that say nothing about which client is meant. */
const GENERIC = new Set(
  [
    'villa',
    'dr',
    'mr',
    'mrs',
    'eng',
    'company',
    'group',
    'tower',
    'towers',
    'hotel',
    'residence',
    'residences',
    'project',
    'the',
    'and',
    'of',
    'for',
    'llc',
    'فيلا',
    'د',
    'م',
    'شركه',
    'مجموعه',
    'برج',
    'ابراج',
    'فندق',
    'مشروع',
    'مشاريع'
  ].map(normalize)
);

/** Name tokens of a client in both languages, normalized. */
const nameTokens = (c: Client) =>
  new Set(
    [c.name.en, c.name.ar]
      .flatMap((n) => normalize(n).split(/[^a-z0-9ء-ي]+/))
      .filter((w) => w.length >= 3 && !GENERIC.has(w))
  );

/** A question word that is the token itself or the token with an Arabic prefix (لـ / بـ / و / ال). */
const mentions = (word: string, token: string) =>
  word === token || (/^[ء-ي]/.test(token) && ['ل', 'ب', 'و', 'لل', 'ال'].some((p) => word === p + token));

/** Clients the question names, best match first (all clients with the best score). */
function matchClients(words: string[], clients: Client[]): Client[] {
  const scored = clients
    .map((c) => {
      const tokens = [...nameTokens(c)];
      return { c, score: tokens.filter((t) => words.some((w) => mentions(w, t))).length };
    })
    .filter((x) => x.score > 0);
  const best = Math.max(0, ...scored.map((x) => x.score));
  return scored.filter((x) => x.score === best).map((x) => x.c);
}

const openTasks = (data: AssistantData, projectId: string) =>
  data.tasks.filter((t) => t.projectId === projectId && t.status !== 'done');
const overdueTasks = (data: AssistantData, projectId: string) =>
  openTasks(data, projectId)
    .filter((t) => new Date(t.due) < data.now)
    .sort((a, b) => a.due.localeCompare(b.due));

/** Purchase orders for a project that are approved but not delivered, with the units still to arrive. */
function pendingDeliveries(data: AssistantData, projectId: string) {
  return data.purchaseOrders
    .filter((po) => po.projectId === projectId && po.status !== 'rejected' && po.delivery !== 'delivered')
    .map((po) => ({
      po,
      missing: po.lines.reduce((sum, l) => sum + Math.max(0, l.qty - l.received), 0),
      late: new Date(po.eta) < data.now ? daysBetween(po.eta, data.now) : 0
    }))
    .filter((x) => x.missing > 0);
}

const isDelayed = (data: AssistantData, p: Project) =>
  (p.delayRecords?.length ?? 0) > 0 ||
  (p.status !== 'completed' &&
    (overdueTasks(data, p.id).length > 0 ||
      pendingDeliveries(data, p.id).some((d) => d.late > 0) ||
      p.health === 'delayed'));

type Subject =
  | { kind: 'project'; project: Project }
  | { kind: 'client'; client: Client; projects: Project[] }
  | { kind: 'ambiguous'; projects: Project[]; clients: Client[] }
  | { kind: 'notFound'; code?: string }
  | { kind: 'none' };

function resolveSubject(parsed: ParsedQuestion, context: AssistantContext, data: AssistantData): Subject {
  if (parsed.projectCode) {
    const project = data.projects.find((p) => p.code.toUpperCase() === parsed.projectCode);
    return project ? { kind: 'project', project } : { kind: 'notFound', code: parsed.projectCode };
  }
  const clients = matchClients(parsed.words, data.clients);
  if (clients.length > 0) {
    const projectsOf = (c: Client) => data.projects.filter((p) => p.clientId === c.id);
    let candidates = clients.flatMap(projectsOf);
    // "Why is Ahmed's project late?": among the matching clients' projects, the delayed ones are meant.
    // A documented delay (the PM's delay record) ranks before one only computed from dates.
    if (parsed.intent === 'projectDelay') {
      const recorded = candidates.filter((p) => (p.delayRecords?.length ?? 0) > 0);
      const delayed = candidates.filter((p) => isDelayed(data, p));
      if (recorded.length > 0) candidates = recorded;
      else if (delayed.length > 0) candidates = delayed;
    }
    if (candidates.length === 1) return { kind: 'project', project: candidates[0] };
    if (clients.length === 1) return { kind: 'client', client: clients[0], projects: candidates };
    return { kind: 'ambiguous', projects: candidates, clients };
  }
  const contextual = context.projectId ? data.projects.find((p) => p.id === context.projectId) : undefined;
  if (contextual) return { kind: 'project', project: contextual };
  return { kind: 'none' };
}

/* ---------- Helpers shared by the answers ---------- */

const personName = (data: AssistantData, id: string | undefined): AssistantParam => {
  const person = data.employees.find((e) => e.id === id);
  return person ? { text: person.name } : '—';
};
const projectParam = (p: Project): AssistantParam => p.code;
const clientOf = (data: AssistantData, p: Project) => data.clients.find((c) => c.id === p.clientId);

function needProject(intent: AssistantIntent, subject: Subject): Result | undefined {
  if (subject.kind === 'notFound')
    return {
      status: 'noData',
      summary: msg('projectNotFound', { code: subject.code ?? '' }),
      confidence: 0.3,
      basedOn: msg('basedOn.projects')
    };
  if (subject.kind === 'ambiguous' || subject.kind === 'client') {
    const projects = subject.projects;
    if (projects.length === 0)
      return {
        status: 'noData',
        summary: msg('clientHasNoProject', {
          client: subject.kind === 'client' ? { text: subject.client.name } : '—'
        }),
        sources:
          subject.kind === 'client'
            ? [
                {
                  kind: 'client',
                  id: subject.client.code,
                  label: subject.client.code,
                  href: href.client(subject.client)
                }
              ]
            : [],
        confidence: 0.4,
        basedOn: msg('basedOn.projects')
      };
    return {
      status: 'needsSubject',
      summary: msg('whichProject', { count: projects.length }),
      facts: projects.slice(0, 6).map((p) => msg('candidate', { project: p.code, title: { text: p.title } })),
      sources: projects.slice(0, 6).map(projectSource),
      confidence: 0.4,
      basedOn: msg('basedOn.projects')
    };
  }
  if (subject.kind === 'none')
    return {
      status: 'needsSubject',
      summary: msg(intent === 'materialShortage' ? 'nameProjectShortage' : 'nameProject'),
      confidence: 0.3,
      basedOn: msg('basedOn.projects')
    };
  return undefined;
}

/* ---------- Project delay ---------- */

const supplierName = (data: AssistantData, po: PurchaseOrder): AssistantParam => {
  const s = data.suppliers.find((x) => x.id === po.supplierId);
  return s ? { text: s.name } : '—';
};

/** Required / in stock / short for a material line; stock balances only for roles that may see them. */
function materialFact(mr: MaterialRequest, line: MaterialLine, role: RoleId): Fact {
  return seesStockBalances(role)
    ? msg('delay.factMaterial', {
        mr: mr.code,
        item: { text: line.name },
        required: line.qty,
        inStock: line.inStock ?? 0,
        short: shortageOf(line)
      })
    : msg('delay.factMaterialNoStock', {
        mr: mr.code,
        item: { text: line.name },
        required: line.qty,
        short: shortageOf(line)
      });
}

/** Days a task finished (or is still running) past its planned finish. */
const taskLateDays = (t: TechTask, now: Date) => {
  const planned = new Date(t.plannedFinish ?? t.due).getTime();
  const end = t.actualFinish ? new Date(t.actualFinish).getTime() : t.status === 'done' ? planned : now.getTime();
  return Math.max(0, Math.round((end - planned) / DAY));
};

/** The answer from the Project Manager's delay record: cause, owner, corrective action and escalation. */
function answerFromDelayRecord(data: AssistantData, p: Project, record: DelayRecord, role: RoleId): Result {
  const task = data.tasks.find((t) => t.id === record.taskId);
  const mr = data.materialRequests.find((m) => m.id === (record.materialRequestId ?? task?.materialRequestId));
  const po = data.purchaseOrders.find((x) => x.id === (record.purchaseOrderId ?? task?.purchaseOrderId));
  const days = task ? taskLateDays(task, data.now) : 0;
  const sources: AiSource[] = [projectSource(p)];
  const facts: Fact[] = [
    msg('delay.factCause', { cause: { label: `${K}.cause.${record.cause}` }, detail: { text: record.detail } })
  ];
  if (mr) {
    const line =
      mr.lines.find((l) => po?.lines.some((x) => x.model === l.model)) ?? mr.lines.find((l) => shortageOf(l) > 0);
    if (line) facts.push(materialFact(mr, line, role));
    sources.push({ kind: 'materialRequest', id: mr.code, label: mr.code, href: href.materialRequest(p.id) });
  }
  if (po) {
    const line = po.lines[0];
    facts.push(
      msg('delay.factPoRecord', {
        po: po.code,
        qty: po.lines.reduce((s, l) => s + l.qty, 0),
        item: line ? { text: line.name } : '—',
        supplier: supplierName(data, po),
        eta: date(po.eta),
        delivery: { label: `${K}.delivery.${po.delivery}` }
      })
    );
    facts.push({ ...msg('delay.factPoValue', { po: po.code, amount: money(po.total, po.currency) }), financial: true });
    sources.push({ kind: 'purchaseOrder', id: po.code, label: po.code, href: href.purchaseOrder(po.code) });
  }
  if (task) {
    facts.push(
      msg(task.actualFinish ? 'delay.factTaskFinished' : 'delay.factTaskOpen', {
        task: task.code,
        title: { text: task.title },
        planned: date(task.plannedFinish ?? task.due),
        actual: date(task.actualFinish ?? task.due),
        days
      })
    );
    sources.push({ kind: 'task', id: task.code, label: task.code, href: href.task(task.code) });
  }
  facts.push(
    msg('delay.factAction', {
      action: { text: record.correctiveAction },
      owner: personName(data, record.ownerId),
      target: date(record.targetDate)
    })
  );
  if (record.escalation === 'technicalManager')
    facts.push(
      msg('delay.factEscalation', { pm: personName(data, p.pmId), tm: personName(data, data.technicalManagerId) })
    );
  facts.push(msg('delay.factRecordStatus', { status: { label: `${K}.delayStatus.${record.status}` } }));
  return {
    status: 'answered',
    summary: msg(record.status === 'resolved' ? 'delay.summaryRecordResolved' : 'delay.summaryRecord', {
      project: projectParam(p),
      days,
      task: task ? { text: task.title } : '—',
      detail: { text: record.detail }
    }),
    facts,
    sources,
    confidence: 0.92,
    basedOn: msg('basedOn.delayRecord')
  };
}

function answerDelay(data: AssistantData, p: Project, role: RoleId): Result {
  const records = [...(p.delayRecords ?? [])].sort(
    (a, b) =>
      Number(a.status === 'resolved') - Number(b.status === 'resolved') || b.createdAt.localeCompare(a.createdAt)
  );
  if (records[0]) return answerFromDelayRecord(data, p, records[0], role);

  // No delay record yet: work it out from overdue tasks and late deliveries.
  const late = overdueTasks(data, p.id);
  const deliveries = pendingDeliveries(data, p.id).filter((d) => d.late > 0);
  const sources: AiSource[] = [projectSource(p)];
  const facts: Fact[] = [];
  const basedOn = msg('basedOn.delay');

  if (late.length === 0 && deliveries.length === 0) {
    const progress = projectProgress(p);
    return {
      status: 'answered',
      summary: msg(p.health === 'onTrack' ? 'delay.none' : 'delay.behindPlan', {
        project: projectParam(p),
        progress,
        health: { label: `status.${p.health}` }
      }),
      facts: [msg('fact.progress', { progress }), msg('fact.endDate', { date: date(p.endDate) })],
      sources,
      confidence: 0.75,
      basedOn
    };
  }

  const oldest = late[0];
  const taskDays = oldest ? daysBetween(oldest.due, data.now) : 0;
  const main = [...deliveries].sort((a, b) => b.late - a.late)[0];
  const days = Math.max(taskDays, main?.late ?? 0);
  const poLine = main?.po.lines.find((l) => l.qty - l.received > 0);

  if (main) {
    const mr = data.materialRequests.find((m) => m.id === main.po.mrId);
    if (mr) {
      const mrLine = mr.lines.find((l) => l.model === poLine?.model) ?? mr.lines[0];
      facts.push(materialFact(mr, mrLine, role));
      sources.push({ kind: 'materialRequest', id: mr.code, label: mr.code, href: href.materialRequest(p.id) });
    }
    facts.push(
      msg('delay.factPo', {
        po: main.po.code,
        qty: main.missing,
        item: poLine ? { text: poLine.name } : '—',
        supplier: supplierName(data, main.po),
        eta: date(main.po.eta),
        late: main.late
      })
    );
    facts.push({
      ...msg('delay.factPoValue', { po: main.po.code, amount: money(main.po.total, main.po.currency) }),
      financial: true
    });
    sources.push({
      kind: 'purchaseOrder',
      id: main.po.code,
      label: main.po.code,
      href: href.purchaseOrder(main.po.code)
    });
  }
  if (oldest) {
    facts.push(
      msg('delay.factTaskOpen', {
        task: oldest.code,
        title: { text: oldest.title },
        planned: date(oldest.plannedFinish ?? oldest.due),
        actual: date(oldest.due),
        days: taskDays
      })
    );
    if (late.length > 1) facts.push(msg('delay.factMoreTasks', { count: late.length - 1 }));
    late.slice(0, 3).forEach((t) => sources.push({ kind: 'task', id: t.code, label: t.code, href: href.task(t.code) }));
  }
  facts.push(
    main
      ? msg('delay.factActionMaterial', {
          po: main.po.code,
          supplier: supplierName(data, main.po),
          task: oldest?.code ?? p.code
        })
      : msg('delay.factActionTasks')
  );
  if (taskDays >= ESCALATION_DAYS)
    facts.push(
      msg('delay.factEscalation', { pm: personName(data, p.pmId), tm: personName(data, data.technicalManagerId) })
    );
  facts.push(msg('delay.factNoRecord'));

  return {
    status: 'answered',
    summary: main
      ? msg('delay.summaryMaterial', {
          project: projectParam(p),
          days,
          qty: main.missing,
          item: poLine ? { text: poLine.name } : '—',
          po: main.po.code,
          supplier: supplierName(data, main.po)
        })
      : msg('delay.summaryTasks', { project: projectParam(p), days, count: late.length, task: oldest.code }),
    facts,
    sources,
    confidence: main ? 0.8 : 0.7,
    basedOn
  };
}

/* ---------- Project status ---------- */

function answerStatus(data: AssistantData, p: Project): Result {
  const progress = projectProgress(p);
  const late = overdueTasks(data, p.id);
  const open = openTasks(data, p.id);
  const fin = financials(p, data.costPostings);
  const client = clientOf(data, p);
  const facts: Fact[] = [
    msg('status.factTasks', { open: open.length, overdue: late.length }),
    msg('fact.endDate', { date: date(p.endDate) }),
    msg('status.factTeam', { pm: personName(data, p.pmId), engineer: personName(data, p.engineerId) }),
    {
      ...msg('status.factValue', {
        value: money(fin.contractValue, p.currency),
        received: money(fin.received, p.currency)
      }),
      financial: true
    }
  ];
  const sources: AiSource[] = [projectSource(p)];
  if (client) sources.push({ kind: 'client', id: client.code, label: client.code, href: href.client(client) });
  if (late.length) sources.push({ kind: 'task', id: late[0].code, label: late[0].code, href: href.task(late[0].code) });
  return {
    status: 'answered',
    summary: msg('status.summary', {
      project: projectParam(p),
      title: { text: p.title },
      status: { label: `status.${p.status}` },
      progress,
      health: { label: `status.${p.health}` }
    }),
    facts,
    sources,
    confidence: 0.85,
    basedOn: msg('basedOn.status')
  };
}

/* ---------- Material shortage ---------- */

function shortageLines(data: AssistantData, projectId: string) {
  return data.materialRequests
    .filter((mr) => mr.projectId === projectId && mr.status !== 'received' && mr.status !== 'allocated')
    .flatMap((mr) => mr.lines.filter((l) => shortageOf(l) > 0).map((line) => ({ mr, line })));
}

function answerShortage(data: AssistantData, p: Project, role: RoleId): Result {
  const rows = shortageLines(data, p.id);
  const basedOn = msg('basedOn.shortage');
  if (rows.length === 0)
    return {
      status: 'answered',
      summary: msg('shortage.none', { project: projectParam(p) }),
      sources: [projectSource(p)],
      confidence: 0.8,
      basedOn
    };
  const deliveries = pendingDeliveries(data, p.id);
  const facts: Fact[] = rows.map(({ mr, line }) => materialFact(mr, line, role));
  deliveries.forEach(({ po, missing, late }) =>
    facts.push(
      msg(late > 0 ? 'shortage.factPoLate' : 'shortage.factPoOnTime', {
        po: po.code,
        qty: missing,
        eta: date(po.eta),
        late
      })
    )
  );
  const mrCodes = [...new Set(rows.map((r) => r.mr.code))];
  return {
    status: 'answered',
    summary: msg('shortage.summary', {
      project: projectParam(p),
      lines: rows.length,
      units: rows.reduce((s, r) => s + shortageOf(r.line), 0),
      orders: deliveries.length
    }),
    facts,
    sources: [
      projectSource(p),
      ...mrCodes.map<AiSource>((code) => ({
        kind: 'materialRequest',
        id: code,
        label: code,
        href: href.materialRequest(p.id)
      })),
      ...deliveries.map<AiSource>(({ po }) => ({
        kind: 'purchaseOrder',
        id: po.code,
        label: po.code,
        href: href.purchaseOrder(po.code)
      }))
    ],
    confidence: 0.85,
    basedOn
  };
}

/** No project named: list the projects with open shortages. */
function answerShortageCompany(data: AssistantData): Result {
  const affected = data.projects.filter((p) => shortageLines(data, p.id).length > 0);
  return {
    status: 'answered',
    summary: msg(affected.length ? 'shortage.companySummary' : 'shortage.companyNone', { count: affected.length }),
    facts: affected.slice(0, 6).map((p) =>
      msg('shortage.companyFact', {
        project: p.code,
        units: shortageLines(data, p.id).reduce((s, r) => s + shortageOf(r.line), 0)
      })
    ),
    sources: affected.slice(0, 6).map(projectSource),
    confidence: 0.75,
    basedOn: msg('basedOn.shortage')
  };
}

/* ---------- Profitability / budget ---------- */

function answerProfit(data: AssistantData, p: Project): Result {
  const fin = financials(p, data.costPostings);
  const used = fin.budget > 0 ? Math.round((fin.cost / fin.budget) * 100) : 0;
  return {
    status: 'answered',
    summary: msg('profit.summary', {
      project: projectParam(p),
      margin: Math.round(fin.margin),
      used,
      progress: fin.approvedProgress
    }),
    facts: [
      msg('profit.factValue', { value: money(fin.contractValue, p.currency) }),
      msg('profit.factBudget', { budget: money(fin.budget, p.currency), cost: money(fin.cost, p.currency) }),
      msg('profit.factBreakdown', {
        material: money(fin.material, p.currency),
        labor: money(fin.labor, p.currency),
        other: money(fin.other, p.currency)
      }),
      msg('profit.factCash', {
        received: money(fin.received, p.currency),
        outstanding: money(fin.outstanding, p.currency)
      })
    ].map((f) => ({ ...f, financial: true })),
    sources: [projectSource(p)],
    confidence: 0.8,
    basedOn: msg('basedOn.profit')
  };
}

/* ---------- Overdue / outstanding payments ---------- */

function answerPayments(data: AssistantData, subject: Subject): Result {
  const scope =
    subject.kind === 'project'
      ? { projectIds: [subject.project.id], clientIds: [] as string[] }
      : subject.kind === 'client'
        ? { projectIds: subject.projects.map((p) => p.id), clientIds: [subject.client.id] }
        : subject.kind === 'ambiguous'
          ? { projectIds: subject.projects.map((p) => p.id), clientIds: subject.clients.map((c) => c.id) }
          : undefined;
  const inScope = (i: Invoice) =>
    !scope ||
    (i.projectId && scope.projectIds.includes(i.projectId)) ||
    scope.clientIds.includes(i.clientId) ||
    (subject.kind === 'project' && i.clientId === subject.project.clientId && !i.projectId);
  const open = data.invoices.filter((i) => inScope(i) && i.status !== 'paid' && issued(i));
  const overdue = open.filter((i) => new Date(i.dueDate) < data.now).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const balance = (i: Invoice) => openBalance(i);
  const byCurrency = (list: Invoice[]) =>
    Object.entries(
      list.reduce<Record<string, number>>(
        (acc, i) => ({ ...acc, [i.currency]: (acc[i.currency] ?? 0) + balance(i) }),
        {}
      )
    );
  const subjectLabel: AssistantParam =
    subject.kind === 'project'
      ? subject.project.code
      : subject.kind === 'client'
        ? { text: subject.client.name }
        : { label: `${K}.payments.company` };
  const facts: Fact[] = [
    ...byCurrency(overdue).map(([currency, total]) =>
      msg('payments.factOverdueTotal', { amount: money(total, currency as Invoice['currency']) })
    ),
    ...byCurrency(open).map(([currency, total]) =>
      msg('payments.factOutstandingTotal', { amount: money(total, currency as Invoice['currency']) })
    ),
    ...overdue.slice(0, 5).map((i) =>
      msg('payments.factInvoice', {
        invoice: i.code,
        client: { text: data.clients.find((c) => c.id === i.clientId)?.name ?? { en: '—', ar: '—' } },
        amount: money(balance(i), i.currency),
        days: daysBetween(i.dueDate, data.now)
      })
    )
  ].map((f) => ({ ...f, financial: true }));
  return {
    status: 'answered',
    summary: msg(overdue.length ? 'payments.summary' : 'payments.none', {
      subject: subjectLabel,
      count: overdue.length,
      open: open.length
    }),
    facts,
    sources: overdue
      .slice(0, 5)
      .map<AiSource>((i) => ({ kind: 'invoice', id: i.code, label: i.code, href: href.invoice(i.id) })),
    confidence: 0.85,
    basedOn: msg('basedOn.payments')
  };
}

/* ---------- Maintenance tickets ---------- */

function answerTickets(data: AssistantData, subject: Subject): Result {
  const projectIds =
    subject.kind === 'project'
      ? [subject.project.id]
      : subject.kind === 'client' || subject.kind === 'ambiguous'
        ? subject.projects.map((p) => p.id)
        : undefined;
  const clientIds =
    subject.kind === 'client'
      ? [subject.client.id]
      : subject.kind === 'ambiguous'
        ? subject.clients.map((c) => c.id)
        : [];
  const open = data.tickets.filter(
    (t) =>
      t.status !== 'resolved' &&
      t.status !== 'closed' &&
      (!projectIds || (t.projectId && projectIds.includes(t.projectId)) || clientIds.includes(t.clientId))
  );
  const breached = open.filter((t) => !t.firstResponseAt && new Date(t.slaDue) < data.now);
  const shown = [...breached, ...open.filter((t) => !breached.includes(t))].slice(0, 6);
  return {
    status: 'answered',
    summary: msg(open.length ? 'tickets.summary' : 'tickets.none', {
      open: open.length,
      breached: breached.length,
      critical: open.filter((t) => t.priority === 'critical').length
    }),
    facts: shown.map((t) =>
      msg(breached.includes(t) ? 'tickets.factBreached' : 'tickets.factOpen', {
        ticket: t.code,
        subject: { text: t.subject },
        priority: { label: `${K}.priority.${t.priority}` },
        due: date(t.slaDue)
      })
    ),
    sources: shown.map<AiSource>((t) => ({ kind: 'ticket', id: t.code, label: t.code, href: href.ticket(t.id) })),
    confidence: 0.85,
    basedOn: msg('basedOn.tickets')
  };
}

/* ---------- Sales pipeline ---------- */

function answerPipeline(data: AssistantData): Result {
  const active = data.deals.filter((d) => !['won', 'lost', 'handover'].includes(d.stage));
  const won = data.deals.filter((d) => d.stage === 'won' || d.stage === 'handover');
  const stages = Object.entries(
    active.reduce<Record<string, number>>((acc, d) => ({ ...acc, [d.stage]: (acc[d.stage] ?? 0) + 1 }), {})
  ).sort((a, b) => b[1] - a[1]);
  const totals = Object.entries(
    active.reduce<Record<string, { value: number; weighted: number }>>((acc, d) => {
      const row = acc[d.currency] ?? { value: 0, weighted: 0 };
      row.value += d.value;
      const probability = data.stageProbability?.(d.stage) ?? stageById[d.stage]?.probability ?? 0;
      row.weighted += (d.value * probability) / 100;
      return { ...acc, [d.currency]: row };
    }, {})
  );
  const top = [...active].sort((a, b) => b.score - a.score).slice(0, 3);
  return {
    status: 'answered',
    summary: msg('pipeline.summary', { active: active.length, won: won.length }),
    facts: [
      ...stages.map(([stage, count]) =>
        msg('pipeline.factStage', { stage: { text: stageById[stage as Deal['stage']].label }, count })
      ),
      ...totals.map<Fact>(([currency, row]) => ({
        ...msg('pipeline.factValue', {
          value: money(row.value, currency as Deal['currency']),
          weighted: money(row.weighted, currency as Deal['currency'])
        }),
        financial: true
      })),
      ...top.map((d) =>
        msg('pipeline.factTopDeal', {
          deal: d.code,
          title: { text: d.title },
          stage: { text: stageById[d.stage].label }
        })
      )
    ],
    sources: top.map<AiSource>((d) => ({ kind: 'deal', id: d.code, label: d.code, href: href.deal(d.id) })),
    confidence: 0.8,
    basedOn: msg('basedOn.pipeline')
  };
}

/* ---------- Entry point ---------- */

const FINANCIAL_INTENTS: AssistantIntent[] = ['overduePayments', 'projectProfitability'];

/**
 * Answers a manager's question from the records, in the caller's permissions. Read-only: it only reads `data`.
 * Never invents a figure: an unknown question or a missing record gives a "cannot answer" with examples.
 */
export function answerQuestion(question: string, context: AssistantContext, data: AssistantData): AssistantAnswer {
  const parsed = parseQuestion(question);
  const financialAllowed = canReceiveFinancialAiAnswers(context.role);
  const finish = (intent: AssistantIntent, result: Result): AssistantAnswer => {
    const facts = result.facts ?? [];
    const visible = financialAllowed ? facts : facts.filter((f) => !f.financial);
    const answered = result.status === 'answered';
    return {
      intent,
      status: result.status,
      summary: { key: result.summary.key, params: result.summary.params },
      facts: visible.map(({ key, params }) => ({ key, params })),
      sources: result.sources ?? [],
      confidence: result.confidence,
      basedOn: { key: result.basedOn.key, params: result.basedOn.params },
      suggestions: answered ? [] : exampleQuestions.slice(0, 4),
      financialHidden: visible.length < facts.length
    };
  };

  if (parsed.intent === 'unknown')
    return finish('unknown', {
      status: 'unknown',
      summary: msg('unknown'),
      confidence: 0.1,
      basedOn: msg('basedOn.nothing')
    });
  if (FINANCIAL_INTENTS.includes(parsed.intent) && !financialAllowed)
    return finish(parsed.intent, {
      status: 'restricted',
      summary: msg('restricted'),
      confidence: 1,
      basedOn: msg('basedOn.permissions')
    });

  const subject = resolveSubject(parsed, context, data);
  switch (parsed.intent) {
    case 'overduePayments':
      if (subject.kind === 'notFound') return finish(parsed.intent, needProject(parsed.intent, subject)!);
      return finish(parsed.intent, answerPayments(data, subject));
    case 'maintenanceTickets':
      if (subject.kind === 'notFound') return finish(parsed.intent, needProject(parsed.intent, subject)!);
      return finish(parsed.intent, answerTickets(data, subject));
    case 'salesPipeline':
      return finish(parsed.intent, answerPipeline(data));
    case 'materialShortage':
      if (subject.kind === 'none') return finish(parsed.intent, answerShortageCompany(data));
      break;
    default:
      break;
  }
  const missing = needProject(parsed.intent, subject);
  if (missing || subject.kind !== 'project') return finish(parsed.intent, missing!);
  const p = subject.project;
  switch (parsed.intent) {
    case 'projectDelay':
      return finish(parsed.intent, answerDelay(data, p, context.role));
    case 'materialShortage':
      return finish(parsed.intent, answerShortage(data, p, context.role));
    case 'projectProfitability':
      return finish(parsed.intent, answerProfit(data, p));
    default:
      return finish(parsed.intent, answerStatus(data, p));
  }
}
