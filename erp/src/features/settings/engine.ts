import type { L } from '../../types/domain';
import type {
  FixedListId,
  ListItem,
  ListItemChanges,
  MessageTemplate,
  SalesTargetSettings,
  TargetMeasure,
  TargetValues,
  TemplateChannel,
  TemplateInput,
  TemplateSample,
  TemplateUse
} from '../../types/settings';
import { fixedLists, messageTemplates, salesTargets, templateTestSends } from '../../data/settingsStore';
import { fixedListDefs } from '../../config/fixedLists';
import { contracts, leads, quotations, surveys } from '../../data/chain';
import { followUps } from '../../data/salesRecords';
import { clientById } from '../../data/clients';
import { employeeById, salesEngineers } from '../../data/employees';
import { amcContracts, invoices, payments, tickets } from '../../data/finance';
import { projects } from '../../data/projects';
import { publicLinks } from '../../data/portal';
import { featureOn } from '../../data/settings';
import type { Invoice } from '../../types/backoffice';
import { addItem, removeItem, reorderItems, updateItem } from './listsEngine';
import { renderBoth, templateFor, upsertTemplate } from './templateEngine';
import {
  monthOf,
  recommendTarget,
  resetOwnTargets,
  resolveTargets,
  setOwnTargets,
  shiftMonth,
  targetMeasures,
  validateTargets
} from './targetsEngine';

/**
 * Settings › Fixed lists, Templates and Targets on the in-memory records: what the mock API runs, and what the other
 * engines read (stage probabilities, message texts, monthly targets).
 */

/* ---------- Fixed lists ---------- */

const listDef = (list: string) => {
  const def = fixedListDefs.find((d) => d.id === list);
  if (!def) throw new Error('settings.lists.err.notFound');
  return def;
};

export function addListItem(list: FixedListId, input: { label: L; color?: string }): ListItem {
  const def = listDef(list);
  fixedLists[def.id] = addItem(fixedLists[def.id], input, def);
  return fixedLists[def.id][fixedLists[def.id].length - 1];
}

export function updateListItem(list: FixedListId, id: string, changes: ListItemChanges): ListItem {
  const def = listDef(list);
  if (changes.decimals !== undefined && !def.decimals) throw new Error('settings.lists.err.decimals');
  fixedLists[def.id] = updateItem(fixedLists[def.id], id, changes);
  return fixedLists[def.id].find((i) => i.id === id) as ListItem;
}

export function reorderList(list: FixedListId, ids: string[]): null {
  const def = listDef(list);
  fixedLists[def.id] = reorderItems(fixedLists[def.id], ids);
  return null;
}

export function removeListItem(list: FixedListId, id: string): null {
  const def = listDef(list);
  fixedLists[def.id] = removeItem(fixedLists[def.id], id);
  return null;
}

/** The forecast weight of a deal stage (0–100), as set in Settings › Fixed lists. */
export function stageProbability(stage: string): number {
  return fixedLists.pipelineStages.find((s) => s.id === stage)?.probability ?? 0;
}

/* ---------- Templates ---------- */

let templateSerial = messageTemplates.length;

export function createTemplate(input: TemplateInput, actorId: string): MessageTemplate {
  templateSerial += 1;
  const saved: MessageTemplate = {
    ...input,
    id: `tpl-${templateSerial}`,
    updatedAt: new Date().toISOString(),
    updatedBy: actorId
  };
  replaceTemplates(upsertTemplate(messageTemplates, saved));
  return messageTemplates.find((x) => x.id === saved.id) as MessageTemplate;
}

export function updateTemplate(id: string, input: TemplateInput, actorId: string): MessageTemplate {
  if (!messageTemplates.some((x) => x.id === id)) throw new Error('settings.templates.err.notFound');
  const saved: MessageTemplate = { ...input, id, updatedAt: new Date().toISOString(), updatedBy: actorId };
  replaceTemplates(upsertTemplate(messageTemplates, saved));
  return messageTemplates.find((x) => x.id === id) as MessageTemplate;
}

function replaceTemplates(next: MessageTemplate[]) {
  messageTemplates.splice(0, messageTemplates.length, ...next);
}

/** Records a test send to the signed-in person's own email or phone. Nothing is sent by the mock. */
export function sendTestTemplate(id: string, actorId: string): { to: string; channel: TemplateChannel } {
  const template = messageTemplates.find((x) => x.id === id);
  if (!template) throw new Error('settings.templates.err.notFound');
  if (template.channel === 'document') throw new Error('settings.templates.err.testDocument');
  const me = employeeById[actorId];
  const to = template.channel === 'sms' ? me?.phone : me?.email;
  if (!to) throw new Error('settings.templates.err.noContact');
  templateTestSends.unshift({
    templateId: id,
    channel: template.channel,
    to,
    at: new Date().toISOString(),
    by: actorId
  });
  return { to, channel: template.channel };
}

const COMPANY = 'Apexaora';

const moneyText = (n: number): L => {
  const v = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
  return { en: `AED ${v}`, ar: `${v} د.إ` };
};
const dateText = (iso: string): L => ({
  en: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)),
  ar: new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(iso)
  )
});
const firstWord = (s: string) => s.trim().split(/\s+/)[0] ?? '';

type Values = { en: Record<string, string>; ar: Record<string, string> };

/**
 * The template values of one contract and what hangs off it: client, owner, quotation, the next open installment,
 * project, latest ticket and AMC. `link` is given by the caller (the portal link being sent).
 */
export function templateValuesFor(contractId: string, link = ''): Values {
  const c = contracts.find((x) => x.id === contractId);
  const values: Values = { en: { 'company.name': COMPANY, link }, ar: { 'company.name': COMPANY, link } };
  if (!c) return values;
  const set = (key: string, v: L | string | undefined) => {
    if (v === undefined) return;
    values.en[key] = typeof v === 'string' ? v : v.en;
    values.ar[key] = typeof v === 'string' ? v : v.ar;
  };
  const client = clientById[c.clientId];
  if (client) {
    set('client.name', client.name);
    set('client.firstName', { en: firstWord(client.name.en), ar: firstWord(client.name.ar) });
    set('client.phone', client.contacts[0]?.phone);
    set('client.email', client.contacts[0]?.email);
  }
  const agent = employeeById[c.ownerId];
  if (agent) {
    set('agent.name', agent.name);
    set('agent.firstName', { en: firstWord(agent.name.en), ar: firstWord(agent.name.ar) });
  }
  const q = quotations.find((x) => x.id === c.quotationId);
  set('quotation.number', c.quotationCode);
  if (q) set('quotation.total', moneyText(q.total));
  set('contract.number', c.code);
  set('contract.total', moneyText(c.total));
  const open = invoices
    .filter((i) => i.contractId === c.id && i.status !== 'paid' && i.status !== 'rejected' && i.status !== 'void')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  if (open) {
    set('installment.amount', moneyText(open.total));
    set('installment.dueDate', dateText(open.dueDate));
  }
  const project = projects.find((p) => p.code === c.projectCode);
  if (project) {
    set('project.code', project.code);
    set('project.name', project.title);
    set('warranty.months', String(project.handover?.warrantyMonths ?? 12));
    const amc = amcContracts.find((a) => a.projectId === project.id);
    if (amc) {
      set('amc.code', amc.code);
      set('amc.endDate', dateText(amc.endDate));
    }
  } else set('warranty.months', '12');
  const ticket = tickets
    .filter((x) => x.clientId === c.clientId)
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0];
  if (ticket) {
    set('ticket.code', ticket.code);
    set('ticket.subject', ticket.subject);
  }
  return values;
}

/** Records to preview templates with: the case study contract first, then the newest contracts. */
export function templateSamples(): TemplateSample[] {
  const ordered = [...contracts].sort((a, b) =>
    a.code === 'CTR-001' ? -1 : b.code === 'CTR-001' ? 1 : b.createdAt.localeCompare(a.createdAt)
  );
  return ordered.slice(0, 12).map((c) => ({
    id: c.id,
    label: `${c.code} · ${clientById[c.clientId]?.name.en ?? ''}`,
    values: templateValuesFor(c.id, `/pay/demo-pay`)
  }));
}

/**
 * The text of a message the system sends, from the default template for the channel and use. `null` when there is
 * no active template or a value it needs is missing, so the caller keeps its built-in text.
 */
export function messageFromTemplate(
  channel: TemplateChannel,
  usedFor: TemplateUse,
  values: Values
): { body: L; subject?: L } | null {
  const template = templateFor(messageTemplates, channel, usedFor);
  if (!template) return null;
  const body = renderBoth(template, values);
  if (!body) return null;
  const subject = template.subject ? renderBoth({ ...template, body: template.subject }, values) : undefined;
  return { body, subject: subject ?? undefined };
}

/**
 * The customer message of an installment reminder (3 days before, on the due date, or overdue), from the default
 * template of the client's channel: SMS for individuals while SMS is on, email otherwise. It needs the contract's active payment
 * link; without one, or with a value missing, there is no message and only the staff alert goes out.
 */
export function installmentReminderMessage(
  invoice: Invoice,
  days: number,
  now = new Date()
): { channel: 'sms' | 'email'; body: L } | undefined {
  if (!invoice.contractId) return undefined;
  const client = clientById[invoice.clientId];
  if (!client) return undefined;
  // SMS off (Settings › Features, INT-01): an individual is reminded by email when they have one, and nothing is sent
  // automatically on WhatsApp (FIN-10: sharing there is always by hand).
  const sms = client.type === 'individual' && featureOn('sms');
  if (!sms && client.type === 'individual' && !client.contacts[0]?.email) return undefined;
  const channel = sms ? 'sms' : 'email';
  const pay = publicLinks.find(
    (l) =>
      l.kind === 'pay' &&
      l.contractId === invoice.contractId &&
      !l.revokedAt &&
      !l.usedAt &&
      l.expiresAt > now.toISOString()
  );
  const values = templateValuesFor(invoice.contractId, pay ? `/pay/${pay.token}` : '');
  const amount = moneyText(invoice.total);
  const due = dateText(invoice.dueDate);
  values.en['installment.amount'] = amount.en;
  values.ar['installment.amount'] = amount.ar;
  values.en['installment.dueDate'] = due.en;
  values.ar['installment.dueDate'] = due.ar;
  const use = days > 0 ? 'installmentBefore' : days === 0 ? 'installmentDue' : 'installmentOverdue';
  const message = messageFromTemplate(channel, use, values);
  return message ? { channel, body: message.body } : undefined;
}

/** A document text (terms, statements) as lines, from the default document template. */
export function documentLines(usedFor: TemplateUse, values: Values): L[] | undefined {
  const text = messageFromTemplate('document', usedFor, values)?.body;
  if (!text) return undefined;
  const en = text.en.split('\n').filter((s) => s.trim());
  const ar = text.ar.split('\n').filter((s) => s.trim());
  return en.map((line, i) => ({ en: line, ar: ar[i] ?? line }));
}

/* ---------- Sales targets ---------- */

const thisMonth = () => monthOf(new Date());

// The current month's won-value targets the senior engineers had before Settings › Targets: their own targets.
['emp-4', 'emp-6', 'emp-8'].forEach((id) => {
  const e = employeeById[id];
  if (e?.monthlyTarget)
    salesTargets.own.push({
      engineerId: id,
      month: thisMonth(),
      values: { ...salesTargets.defaults, wonValue: e.monthlyTarget }
    });
});

/** An engineer's targets for a month (YYYY-MM, default this month). */
const targetsFor = (engineerId: string, month = thisMonth()) => resolveTargets(salesTargets, engineerId, month);

/** The won-value target (AED) every page and dashboard shows for this month. */
export const wonTargetFor = (engineerId: string, month = thisMonth()) => targetsFor(engineerId, month).values.wonValue;

export function setDefaultTargets(values: TargetValues): null {
  validateTargets(values);
  salesTargets.defaults = { ...values };
  return null;
}

export function setEngineerTargets(engineerId: string, month: string, values: TargetValues): null {
  if (!salesEngineers.some((e) => e.id === engineerId)) throw new Error('settings.targets.err.engineer');
  salesTargets.own = setOwnTargets(salesTargets.own, { engineerId, month, values });
  return null;
}

/** The Sales Targets page edits the won value only; the other measures keep what the engineer had. */
export function setWonTarget(engineerId: string, wonValue: number, month = thisMonth()): null {
  const current = targetsFor(engineerId, month).values;
  return setEngineerTargets(engineerId, month, { ...current, wonValue });
}

export function resetEngineerTargets(engineerId: string, month: string): null {
  salesTargets.own = resetOwnTargets(salesTargets.own, engineerId, month);
  return null;
}

/** Per engineer per month over the last three full months, from the live records. */
function recommended(): TargetValues {
  const months = [1, 2, 3].map((n) => shiftMonth(thisMonth(), -n));
  const team = Math.max(1, salesEngineers.length);
  const inMonth = (iso: string | undefined, m: string) => Boolean(iso) && monthOf(iso as string) === m;
  const per = (count: (m: string) => number) => recommendTarget(months.map((m) => count(m) / team));
  // Records imported from an old system are history: they do not raise the targets.
  const live = <T extends { migrated?: boolean }>(rows: T[]) => rows.filter((r) => !r.migrated);
  const signed = (m: string) => live(contracts).filter((c) => inMonth(c.signedAt, m));
  const counts: Record<TargetMeasure, (m: string) => number> = {
    newLeads: (m) => live(leads).filter((l) => inMonth(l.createdAt, m)).length,
    followUps: (m) => live(followUps).filter((f) => f.status === 'done' && inMonth(f.closedAt ?? f.dueDate, m)).length,
    surveys: (m) => live(surveys).filter((s) => inMonth(s.completedAt, m)).length,
    quotationsSent: (m) =>
      live(quotations).filter((q) => !['draft', 'cancelled'].includes(q.status) && inMonth(q.createdAt, m)).length,
    dealsWon: (m) => signed(m).length,
    wonValue: (m) => signed(m).reduce((s, c) => s + c.total, 0),
    collections: (m) =>
      payments
        .filter((p) => p.direction === 'in' && p.status === 'verified' && inMonth(p.date, m))
        .reduce((s, p) => s + p.amount, 0)
  };
  return Object.fromEntries(targetMeasures.map((m) => [m, per(counts[m])])) as TargetValues;
}

export function salesTargetSettings(): SalesTargetSettings {
  return {
    defaults: { ...salesTargets.defaults },
    own: salesTargets.own.map((o) => ({ ...o, values: { ...o.values } })),
    recommended: recommended()
  };
}
