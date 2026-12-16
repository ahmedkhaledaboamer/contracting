import { afterEach, describe, expect, it } from 'vitest';
import { srfForms } from '../../data/procurement';
import { projects } from '../../data/projects';
import type { SrfField, SrfForm } from '../../types/operations';
import { createMaterialRequest } from '../operations/engine';
import { answerSrfForms, saveSrfForms, SrfFormError } from './srfForms';
import { checkSrfAnswers, fieldShown } from './srfFormRules';

/** SRF-03, as the API's SrfFormsTest: a request form per system; a request keeps the form it was raised with. */
const starter = structuredClone(srfForms);
afterEach(() => void srfForms.splice(0, srfForms.length, ...structuredClone(starter)));

const fields: SrfField[] = [
  { key: 'walls', label: { en: 'Walls', ar: 'الجدران' }, type: 'number', required: true },
  {
    key: 'block',
    label: { en: 'Block', ar: 'البلوك' },
    type: 'select',
    required: true,
    options: [
      { value: 'hollow', label: { en: 'Hollow', ar: 'مفرغ' } },
      { value: 'solid', label: { en: 'Solid', ar: 'مصمت' } }
    ]
  },
  {
    key: 'lintels',
    label: { en: 'Lintels', ar: 'الأعتاب' },
    type: 'yesNo',
    required: true,
    showIf: { field: 'block', equals: 'solid' }
  },
  { key: 'photo', label: { en: 'Photo', ar: 'صورة' }, type: 'photo', required: false }
];
const form = (list: SrfField[]): Pick<SrfForm, 'system' | 'fields'>[] => [{ system: 'masonry', fields: list }];

const fieldErrors = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof SrfFormError) return error.fieldErrors;
    throw error;
  }
  return {};
};

describe('request forms per system', () => {
  it('starts with forms for the concrete, joinery, HVAC, plumbing and external works trades, all optional', () => {
    expect(srfForms.map((f) => f.system)).toEqual(['concrete', 'joinery', 'hvac', 'plumbing', 'external']);
    expect(srfForms.flatMap((f) => f.fields).every((f) => !f.required)).toBe(true);
  });

  it('versions a form only when its fields change', () => {
    expect(saveSrfForms(form(fields))[0].version).toBe(1);
    expect(saveSrfForms(form(fields))[0].version).toBe(1);
    expect(saveSrfForms(form(fields.slice(0, 2)))[0].version).toBe(2);
  });

  it('refuses a select without choices, a key used twice and a condition on a later field', () => {
    expect(() => saveSrfForms(form([{ ...fields[1], options: [] }]))).toThrow('proc.srf.err.options');
    expect(() => saveSrfForms(form([fields[0], fields[0]]))).toThrow('proc.srf.err.duplicateKey');
    expect(() => saveSrfForms(form([fields[2]]))).toThrow('proc.srf.err.condition');
  });

  it('shows a conditional field only when the earlier answer matches (yes / no as text)', () => {
    expect(fieldShown(fields[2], { block: 'solid' })).toBe(true);
    expect(fieldShown(fields[2], { block: 'hollow' })).toBe(false);
    expect(fieldShown({ showIf: { field: 'pump', equals: 'yes' } }, { pump: true })).toBe(true);
  });

  it('checks the answers: required, valid, and hidden ones dropped', () => {
    saveSrfForms(form(fields));
    expect(fieldErrors(() => answerSrfForms(['masonry'], {}))).toEqual({
      'forms.masonry.walls': 'proc.srf.err.required',
      'forms.masonry.block': 'proc.srf.err.required'
    });
    expect(fieldErrors(() => answerSrfForms(['masonry'], { masonry: { walls: 'many', block: 'clay' } }))).toEqual({
      'forms.masonry.walls': 'proc.srf.err.invalid',
      'forms.masonry.block': 'proc.srf.err.invalid'
    });
    expect(fieldErrors(() => answerSrfForms(['masonry'], { masonry: { walls: 6, block: 'solid' } }))).toEqual({
      'forms.masonry.lintels': 'proc.srf.err.required'
    });
    const [kept] = answerSrfForms(['masonry'], { masonry: { walls: 6, block: 'hollow', lintels: true } });
    expect(kept.answers).toEqual({ walls: 6, block: 'hollow' });
    // The save replaced every form: a system without one asks nothing.
    expect(answerSrfForms(['concrete'], {})).toEqual([]);
    expect(checkSrfAnswers(srfForms, ['fireSafety'], {}).kept).toEqual([]);
  });

  it('keeps the form on the request as it was, whatever changes later', () => {
    const project = projects.find((p) => p.status === 'execution')!;
    const line = { ...project.boqItems[0], system: 'masonry' as const, qty: 1, unitCost: 0, id: 'ml-srf' };
    saveSrfForms(form(fields));
    const ask = (answers?: Record<string, string | number | boolean>) =>
      createMaterialRequest({
        projectId: project.id,
        requestedBy: 'emp-19',
        neededBy: new Date().toISOString(),
        note: 'SRF test',
        lines: [line],
        ...(answers ? { forms: { masonry: answers } } : {})
      });
    expect(() => ask()).toThrow('proc.srf.err.required');
    const { mr } = ask({ walls: 4, block: 'hollow' });
    expect(mr.forms?.[0]).toMatchObject({ system: 'masonry', version: 1, answers: { walls: 4, block: 'hollow' } });
    saveSrfForms(form([{ ...fields[0], label: { en: 'Partition walls', ar: 'الجدران الداخلية' } }]));
    expect(mr.forms?.[0].fields[0].label.en).toBe('Walls');
  });
});
