import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { en } from '../../lib/locales/en';
import { ar } from '../../lib/locales/ar';
import { mayCall } from '../../lib/accessPolicy';
import { roles } from '../../lib/permissions';
import type { AssistantAnswer, AssistantMessage } from './types';
import { answerQuestion, type AssistantData } from './engine';
import { liveAssistantData } from '../../mocks/aiMock';
import { parseQuestion } from './assistant/intents';

let data: AssistantData;
beforeAll(() => {
  seedCaseStudy();
  data = liveAssistantData();
});

const keys = (messages: AssistantMessage[]) => messages.map((m) => m.key);
const lookup = (dict: object, key: string): unknown =>
  key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);
/** Every number that appears in the answer's parameters (money, counts, days). */
const numbersIn = (answer: AssistantAnswer) =>
  [answer.summary, ...answer.facts].flatMap((m) =>
    Object.values(m.params ?? {}).flatMap((v) =>
      typeof v === 'number' ? [v] : typeof v === 'object' && 'money' in v ? [v.money] : []
    )
  );

describe('assistant question parsing', () => {
  it.each([
    ['Why is PRJ-2026-001 delayed?', 'projectDelay', 'PRJ-2026-001'],
    ['ليه مشروع أحمد متأخر؟', 'projectDelay', undefined],
    ['لماذا تأخر المشروع PRJ-2026-001؟', 'projectDelay', 'PRJ-2026-001'],
    ['What is the status of prj-2026-001?', 'projectStatus', 'PRJ-2026-001'],
    ['ما حالة المشروع PRJ-2026-001؟', 'projectStatus', 'PRJ-2026-001'],
    ['Which payments are overdue?', 'overduePayments', undefined],
    ['ما الدفعات المتأخرة؟', 'overduePayments', undefined],
    ['Is there a material shortage on PRJ-2026-001?', 'materialShortage', 'PRJ-2026-001'],
    ['هل يوجد نقص مواد في المشروع؟', 'materialShortage', undefined],
    ['How profitable is PRJ-2026-001?', 'projectProfitability', 'PRJ-2026-001'],
    ['كم استهلكنا من ميزانية المشروع؟', 'projectProfitability', undefined],
    ['Which maintenance tickets are breached?', 'maintenanceTickets', undefined],
    ['كم تذكرة صيانة مفتوحة؟', 'maintenanceTickets', undefined],
    ['Summarize the sales pipeline', 'salesPipeline', undefined],
    ['لخّص لي خط المبيعات', 'salesPipeline', undefined],
    ['What will the weather be tomorrow?', 'unknown', undefined]
  ])('%s → %s', (question, intent, code) => {
    const parsed = parseQuestion(question);
    expect(parsed.intent).toBe(intent);
    expect(parsed.projectCode).toBe(code);
  });

  it('understands "this project" from the page context', () => {
    expect(parseQuestion('Why is this project late?').thisProject).toBe(true);
    expect(parseQuestion('ليه المشروع ده متأخر؟').thisProject).toBe(true);
  });
});

describe('assistant answers (case study PRJ-2026-001)', () => {
  it('explains the historical PRJ-2026-001 delay from the resolved delay record, with its sources', () => {
    const answer = answerQuestion('Why is PRJ-2026-001 delayed?', { role: 'ceo' }, data);
    expect(answer.status).toBe('answered');
    expect(answer.intent).toBe('projectDelay');
    // The project is completed: the 3-day delay is history, told from the resolved record.
    expect(answer.summary.key).toBe('ai.assistant.a.delay.summaryRecordResolved');
    expect(answer.summary.params).toMatchObject({ project: 'PRJ-2026-001', days: 3 });
    expect(keys(answer.facts)).toEqual(
      expect.arrayContaining([
        'ai.assistant.a.delay.factCause',
        'ai.assistant.a.delay.factMaterial',
        'ai.assistant.a.delay.factPoRecord',
        'ai.assistant.a.delay.factAction',
        'ai.assistant.a.delay.factEscalation'
      ])
    );
    const material = answer.facts.find((f) => f.key === 'ai.assistant.a.delay.factMaterial');
    expect(material?.params).toMatchObject({ mr: 'MR-005', required: 8, inStock: 5, short: 3 });
    const po = answer.facts.find((f) => f.key === 'ai.assistant.a.delay.factPoRecord');
    expect(po?.params).toMatchObject({ po: 'PO-018', qty: 3 });
    const cause = answer.facts.find((f) => f.key === 'ai.assistant.a.delay.factCause');
    expect(cause?.params?.cause).toEqual({ label: 'ai.assistant.a.cause.supplierDelay' });
    const action = answer.facts.find((f) => f.key === 'ai.assistant.a.delay.factAction');
    expect(JSON.stringify(action?.params?.action)).toMatch(/Expedite.*reschedule/);
    const escalation = answer.facts.find((f) => f.key === 'ai.assistant.a.delay.factEscalation');
    expect(escalation?.params).toMatchObject({ pm: { text: { en: expect.any(String) } } });

    const sources = answer.sources.map((s) => s.id);
    expect(sources).toEqual(expect.arrayContaining(['PRJ-2026-001', 'MR-005', 'PO-018']));
    expect(answer.sources.find((s) => s.id === 'PRJ-2026-001')?.href).toMatch(/^\/projects\//);
    expect(answer.sources.find((s) => s.id === 'MR-005')?.href).toMatch(/^\/technical\/material-requests\?project=/);
    expect(answer.sources.find((s) => s.id === 'PO-018')?.href).toBe('/procurement/orders?po=PO-018');
    expect(answer.sources.some((s) => s.kind === 'task')).toBe(true);
    expect(answer.confidence).toBeGreaterThan(0.8);
  });

  it('finds the same project from the Arabic question by client name', () => {
    const answer = answerQuestion('ليه مشروع أحمد متأخر؟', { role: 'gm', locale: 'ar' }, data);
    expect(answer.status).toBe('answered');
    expect(answer.summary.params?.project).toBe('PRJ-2026-001');
    expect(answer.sources.map((s) => s.id)).toEqual(expect.arrayContaining(['MR-005', 'PO-018']));
  });

  it('resolves "this project" from the page the question was asked on', () => {
    const project = data.projects.find((p) => p.code === 'PRJ-2026-001')!;
    const answer = answerQuestion('Why is this project late?', { role: 'ceo', projectId: project.id }, data);
    expect(answer.summary.params?.project).toBe('PRJ-2026-001');
  });

  it('answers the other intents from the records', () => {
    const status = answerQuestion('What is the status of PRJ-2026-001?', { role: 'ceo' }, data);
    expect(status.status).toBe('answered');
    expect(status.summary.key).toBe('ai.assistant.a.status.summary');
    expect(status.summary.params?.status).toEqual({ label: 'status.completed' });

    const payments = answerQuestion('Which payments are overdue?', { role: 'ceo' }, data);
    expect(payments.status).toBe('answered');
    expect(payments.sources.every((s) => s.kind === 'invoice')).toBe(true);

    const tickets = answerQuestion('Which maintenance tickets are open?', { role: 'gm' }, data);
    expect(tickets.status).toBe('answered');

    const pipeline = answerQuestion('Summarize the sales pipeline', { role: 'gm' }, data);
    expect(pipeline.summary.params?.active).toBeGreaterThan(0);

    const profit = answerQuestion('How profitable is PRJ-2026-001?', { role: 'ceo' }, data);
    expect(profit.facts.length).toBeGreaterThan(0);
  });
});

describe('assistant permissions and honesty', () => {
  it('hides financial facts from a role that may not receive them', () => {
    const exec = answerQuestion('Why is PRJ-2026-001 delayed?', { role: 'ceo' }, data);
    const tech = answerQuestion('Why is PRJ-2026-001 delayed?', { role: 'technicalManager' }, data);
    expect(keys(exec.facts)).toContain('ai.assistant.a.delay.factPoValue');
    expect(keys(tech.facts)).not.toContain('ai.assistant.a.delay.factPoValue');
    expect(tech.financialHidden).toBe(true);
    expect(
      tech.facts.some((f) => Object.values(f.params ?? {}).some((v) => typeof v === 'object' && 'money' in v))
    ).toBe(false);

    const profit = answerQuestion('How profitable is PRJ-2026-001?', { role: 'procurementOfficer' }, data);
    expect(profit.status).toBe('restricted');
    expect(profit.facts).toEqual([]);
    expect(numbersIn(profit)).toEqual([]);
  });

  it('never invents numbers for an unknown question or a missing project', () => {
    const unknown = answerQuestion('What will happen in five years?', { role: 'ceo' }, data);
    expect(unknown.status).toBe('unknown');
    expect(unknown.facts).toEqual([]);
    expect(unknown.sources).toEqual([]);
    expect(numbersIn(unknown)).toEqual([]);
    expect(unknown.suggestions.length).toBeGreaterThan(0);
    expect(unknown.confidence).toBeLessThan(0.5);

    const missing = answerQuestion('Why is PRJ-2099-999 delayed?', { role: 'ceo' }, data);
    expect(missing.status).toBe('noData');
    expect(missing.sources).toEqual([]);
    expect(numbersIn(missing)).toEqual([]);
  });

  it('uses only translation keys that exist in both languages', () => {
    const questions = [
      'Why is PRJ-2026-001 delayed?',
      'What is the status of PRJ-2026-001?',
      'Which payments are overdue?',
      'Is there a material shortage on PRJ-2026-001?',
      'Any material shortage?',
      'How profitable is PRJ-2026-001?',
      'Which maintenance tickets are open?',
      'Summarize the sales pipeline',
      'Hello there',
      'Why is the project late?'
    ];
    const used = questions.flatMap((q) => {
      const a = answerQuestion(q, { role: 'ceo' }, data);
      const labels = [a.summary, ...a.facts].flatMap((m) =>
        Object.values(m.params ?? {}).flatMap((v) => (typeof v === 'object' && 'label' in v ? [v.label] : []))
      );
      return [a.summary.key, a.basedOn.key, ...keys(a.facts), ...a.suggestions, ...labels];
    });
    const missing = used.filter((key) => typeof lookup(en, key) !== 'string' || typeof lookup(ar, key) !== 'string');
    expect(missing).toEqual([]);
  });
});

describe('assistant endpoint access', () => {
  it('is open to the CEO and GM only (403 for every other role)', () => {
    const allowed = roles.map((r) => r.id).filter((role) => mayCall(role, 'ai', 'askAssistant', false));
    expect(allowed.sort()).toEqual(['ceo', 'gm']);
    expect(mayCall('accountant', 'ai', 'askAssistant', false)).toBe(false);
    expect(mayCall('projectManager', 'ai', 'askAssistant', false)).toBe(false);
  });
});
