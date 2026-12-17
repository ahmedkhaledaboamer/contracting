import { describe, expect, it } from 'vitest';
import type { ListItem, MessageTemplate, TargetValues } from '../../types/settings';
import { defaultFixedLists, fixedListDefs } from '../../config/fixedLists';
import { addItem, itemIdFor, moveItem, pickable, removeItem, reorderItems, updateItem } from './listsEngine';
import { renderBoth, renderTemplate, smsLength, templateFor, upsertTemplate } from './templateEngine';
import {
  niceRound,
  recommendTarget,
  resetOwnTargets,
  resolveTargets,
  setOwnTargets,
  shiftMonth
} from './targetsEngine';

const item = (id: string, extra: Partial<ListItem> = {}): ListItem => ({
  id,
  label: { en: id, ar: id },
  active: true,
  ...extra
});

describe('fixed lists', () => {
  const list = [item('a'), item('b', { builtIn: true }), item('c'), item('d', { builtIn: true, required: true })];

  it('moves an item and keeps every other item in order', () => {
    expect(moveItem(list, 0, 2).map((i) => i.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(list, 3, 0).map((i) => i.id)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(list, 1, 1)).toBe(list);
  });

  it('reorders by ids, and refuses an order that drops or repeats an item', () => {
    expect(reorderItems(list, ['d', 'c', 'b', 'a']).map((i) => i.id)).toEqual(['d', 'c', 'b', 'a']);
    expect(() => reorderItems(list, ['a', 'b', 'c'])).toThrow('settings.lists.err.order');
    expect(() => reorderItems(list, ['a', 'a', 'b', 'c'])).toThrow('settings.lists.err.order');
    expect(() => reorderItems(list, ['a', 'b', 'c', 'x'])).toThrow('settings.lists.err.order');
  });

  it('never deletes a built-in item, but deletes an added one', () => {
    expect(() => removeItem(list, 'b')).toThrow('settings.lists.err.builtInDelete');
    expect(removeItem(list, 'a').map((i) => i.id)).toEqual(['b', 'c', 'd']);
  });

  it('lets a built-in item be renamed and deactivated, unless the workflow needs it', () => {
    const renamed = updateItem(list, 'b', { label: { en: 'Bee', ar: '' }, active: false });
    expect(renamed.find((i) => i.id === 'b')).toMatchObject({ label: { en: 'Bee', ar: 'Bee' }, active: false });
    expect(() => updateItem(list, 'd', { active: false })).toThrow('settings.lists.err.required');
  });

  it('keeps the kind of a built-in stage and checks the probability range', () => {
    const stages = defaultFixedLists().pipelineStages;
    expect(() => updateItem(stages, 'won', { kind: 'open' })).toThrow('settings.lists.err.builtInKind');
    expect(() => updateItem(stages, 'meeting', { probability: 120 })).toThrow('settings.lists.err.probability');
    expect(updateItem(stages, 'meeting', { probability: 35 }).find((s) => s.id === 'meeting')?.probability).toBe(35);
  });

  it('adds items only to open lists, with unique names and ids', () => {
    expect(() => addItem(list, { label: { en: 'New', ar: '' } }, { extensible: false })).toThrow(
      'settings.lists.err.fixed'
    );
    expect(() => addItem(list, { label: { en: ' A ', ar: '' } }, { extensible: true })).toThrow(
      'settings.lists.err.duplicate'
    );
    const next = addItem(list, { label: { en: 'Walk-in visit', ar: 'زيارة' } }, { extensible: true });
    expect(next[next.length - 1]).toMatchObject({ id: 'walkInVisit', active: true, label: { en: 'Walk-in visit' } });
    expect(itemIdFor({ en: 'a', ar: '' }, list)).toBe('a2');
  });

  it('offers active items, plus the inactive value an old record already has', () => {
    const withOff = updateItem(list, 'c', { active: false });
    expect(pickable(withOff).map((i) => i.id)).toEqual(['a', 'b', 'd']);
    expect(pickable(withOff, 'c').map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('ships every list with built-in items where the system stores fixed ids', () => {
    const lists = defaultFixedLists();
    fixedListDefs.filter((d) => !d.extensible).forEach((d) => expect(lists[d.id].every((i) => i.builtIn)).toBe(true));
    expect(lists.pipelineStages.map((s) => s.id)).toContain('handover');
  });
});

describe('templates', () => {
  const values = { 'client.firstName': 'Ahmed', 'contract.number': 'CTR-001', link: '/sign/x', 'client.phone': '' };

  it('fills variables and flags the ones without a value', () => {
    const r = renderTemplate(
      'Hi {{client.firstName}}, sign {{ contract.number }}: {{link}}. Call {{client.phone}}',
      values
    );
    expect(r.text).toBe('Hi Ahmed, sign CTR-001: /sign/x. Call {{client.phone}}');
    expect(r.missing).toEqual(['client.phone']);
    expect(r.parts.filter((p) => p.variable).map((p) => [p.variable, Boolean(p.missing)])).toEqual([
      ['client.firstName', false],
      ['contract.number', false],
      ['link', false],
      ['client.phone', true]
    ]);
  });

  it('reports names that are not variables', () => {
    expect(renderTemplate('{{client.nmae}} {{client.firstName}}', values).unknown).toEqual(['client.nmae']);
  });

  it('gives nothing to send when a value is missing, so the caller keeps its own text', () => {
    const t = { body: { en: 'Hi {{client.firstName}}', ar: 'مرحباً {{client.phone}}' } } as MessageTemplate;
    expect(renderBoth(t, { en: values, ar: values })).toBeNull();
    const ok = { body: { en: 'Hi {{client.firstName}}', ar: 'مرحباً {{client.firstName}}' } } as MessageTemplate;
    expect(renderBoth(ok, { en: values, ar: { 'client.firstName': 'أحمد' } })).toEqual({
      en: 'Hi Ahmed',
      ar: 'مرحباً أحمد'
    });
  });

  it('counts SMS segments: 160 / 153 for GSM-7, 70 / 67 for Arabic', () => {
    expect(smsLength('')).toMatchObject({ segments: 0 });
    expect(smsLength('a'.repeat(160))).toMatchObject({ encoding: 'gsm', segments: 1, remaining: 0 });
    expect(smsLength('a'.repeat(161))).toMatchObject({ segments: 2, remaining: 306 - 161 });
    expect(smsLength('€'.repeat(80))).toMatchObject({ units: 160, segments: 1 });
    expect(smsLength('م'.repeat(70))).toMatchObject({ encoding: 'unicode', segments: 1 });
    expect(smsLength('م'.repeat(71))).toMatchObject({ segments: 2, perSegment: 67 });
    expect(smsLength('م'.repeat(135))).toMatchObject({ segments: 3 });
  });

  const tpl = (id: string, extra: Partial<MessageTemplate> = {}): MessageTemplate => ({
    id,
    channel: 'sms',
    usedFor: 'paymentLink',
    name: id,
    body: { en: 'x', ar: 'x' },
    isDefault: false,
    active: true,
    updatedAt: '2026-01-01T00:00:00Z',
    ...extra
  });

  it('uses the active default, and keeps one default per channel and use', () => {
    const list = [
      tpl('a', { isDefault: true }),
      tpl('b'),
      tpl('c', { channel: 'email', subject: { en: 's', ar: 's' } })
    ];
    expect(templateFor(list, 'sms', 'paymentLink')?.id).toBe('a');
    const next = upsertTemplate(list, { ...list[1], isDefault: true });
    expect(next.filter((x) => x.channel === 'sms' && x.isDefault).map((x) => x.id)).toEqual(['b']);
    expect(next.find((x) => x.id === 'c')?.isDefault).toBe(false);
    expect(() => upsertTemplate(list, tpl('d', { channel: 'email' }))).toThrow('settings.templates.err.subject');
    expect(() => upsertTemplate(list, tpl('e', { active: false, isDefault: true }))).toThrow(
      'settings.templates.err.inactiveDefault'
    );
  });
});

describe('targets', () => {
  const defaults: TargetValues = {
    newLeads: 20,
    followUps: 50,
    surveys: 6,
    quotationsSent: 5,
    dealsWon: 2,
    wonValue: 150_000,
    collections: 100_000
  };
  const own = setOwnTargets([], { engineerId: 'e1', month: '2026-11', values: { ...defaults, wonValue: 300_000 } });

  it('uses own targets for that month only, and the defaults otherwise', () => {
    expect(resolveTargets({ defaults, own }, 'e1', '2026-11')).toMatchObject({
      source: 'own',
      values: { wonValue: 300_000 }
    });
    expect(resolveTargets({ defaults, own }, 'e1', '2026-12')).toMatchObject({
      source: 'defaults',
      values: { wonValue: 150_000 }
    });
    expect(resolveTargets({ defaults, own }, 'e2', '2026-11').source).toBe('defaults');
  });

  it('follows a change of the defaults straight away for months that use them', () => {
    const changed = { ...defaults, wonValue: 175_000 };
    expect(resolveTargets({ defaults: changed, own }, 'e2', '2026-11').values.wonValue).toBe(175_000);
    expect(resolveTargets({ defaults: changed, own }, 'e1', '2026-11').values.wonValue).toBe(300_000);
  });

  it('replaces and resets own targets, and refuses bad input', () => {
    const replaced = setOwnTargets(own, { engineerId: 'e1', month: '2026-11', values: defaults });
    expect(replaced).toHaveLength(1);
    expect(resetOwnTargets(replaced, 'e1', '2026-11')).toEqual([]);
    expect(() => setOwnTargets(own, { engineerId: 'e1', month: '2026-13', values: defaults })).toThrow(
      'settings.targets.err.month'
    );
    expect(() =>
      setOwnTargets(own, { engineerId: 'e1', month: '2026-10', values: { ...defaults, surveys: -1 } })
    ).toThrow('settings.targets.err.negative');
  });

  it('moves between months across the year', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('recommends the average plus 10%, rounded up to a figure people type', () => {
    expect(niceRound(0)).toBe(0);
    expect(niceRound(7.2)).toBe(8);
    expect(niceRound(123_456)).toBe(130_000);
    expect(recommendTarget([10, 20, 30])).toBe(22);
    expect(recommendTarget([])).toBe(0);
  });
});
