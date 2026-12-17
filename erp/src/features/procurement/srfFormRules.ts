import type { SystemId } from '../../types/domain';
import type { SrfAnswer, SrfField, SrfForm, SrfFormAnswers } from '../../types/operations';
import { srfFieldTypes } from '../../types/operations';

/**
 * SRF-03: the rules of the request forms, shared by the screens and the mock API (srfForms.ts) and kept as the API's
 * SrfForms: field keys, choices and conditions of a form, and the answers a request gives to it.
 */

/** A request's answers that do not pass: per `forms.<system>.<key>`, the message key. */
export class SrfFormError extends Error {
  constructor(
    message: string,
    readonly fieldErrors: Record<string, string>
  ) {
    super(message);
  }
}

const KEY = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;

/** A field with a condition shows only when the earlier field it names has that value. */
export function fieldShown(field: Pick<SrfField, 'showIf'>, values: Record<string, SrfAnswer | undefined>): boolean {
  if (!field.showIf) return true;
  const v = values[field.showIf.field];
  if (v === undefined || v === '') return false;
  return (typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v)) === field.showIf.equals;
}

export function cleanFields(system: SystemId, fields: SrfField[]): SrfField[] {
  const seen = new Set<string>();
  return fields.map((f, i) => {
    const at = `forms.${system}.fields.${i}`;
    const key = f.key.trim();
    if (!KEY.test(key) || !f.label.en.trim() || !srfFieldTypes.includes(f.type))
      throw new SrfFormError('validation.invalid', { [`${at}.key`]: 'validation.invalid' });
    if (seen.has(key))
      throw new SrfFormError('proc.srf.err.duplicateKey', { [`${at}.key`]: 'proc.srf.err.duplicateKey' });
    const options = (f.options ?? []).map((o) => ({
      value: o.value.trim(),
      label: { en: o.label.en.trim(), ar: o.label.ar.trim() || o.label.en.trim() }
    }));
    if (f.type === 'select' && options.length < 2)
      throw new SrfFormError('proc.srf.err.options', { [`${at}.options`]: 'proc.srf.err.options' });
    if (f.showIf && !seen.has(f.showIf.field))
      throw new SrfFormError('proc.srf.err.condition', { [`${at}.showIf`]: 'proc.srf.err.condition' });
    seen.add(key);
    return {
      key,
      label: { en: f.label.en.trim(), ar: f.label.ar.trim() || f.label.en.trim() },
      type: f.type,
      required: Boolean(f.required),
      ...(f.type === 'select' ? { options } : {}),
      ...(f.showIf ? { showIf: { field: f.showIf.field, equals: String(f.showIf.equals) } } : {})
    };
  });
}

function checked(field: SrfField, value: SrfAnswer): SrfAnswer | undefined {
  switch (field.type) {
    case 'text':
      return typeof value === 'string' && value.trim().length <= 2000 ? value.trim() : undefined;
    case 'number': {
      const n =
        typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
      return Number.isFinite(n) && Math.abs(n) < 1e9 ? n : undefined;
    }
    case 'select':
      return typeof value === 'string' && (field.options ?? []).some((o) => o.value === value) ? value : undefined;
    case 'yesNo':
      return typeof value === 'boolean' ? value : undefined;
    case 'photo':
      return typeof value === 'string' && value !== '' ? value : undefined;
  }
}

export type SrfAnswers = Partial<Record<SystemId, Record<string, SrfAnswer | undefined>>>;

/**
 * The answers checked against the given forms (the screen uses it with the forms it read): what a request keeps and
 * what does not pass, per `forms.<system>.<key>`. A field hidden by its condition is dropped.
 */
export function checkSrfAnswers(
  forms: SrfForm[],
  systems: SystemId[],
  answers: SrfAnswers = {}
): { kept: SrfFormAnswers[]; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const kept: SrfFormAnswers[] = [];
  for (const form of forms) {
    if (!systems.includes(form.system) || form.fields.length === 0) continue;
    const given = answers[form.system] ?? {};
    const values: Record<string, SrfAnswer> = {};
    for (const field of form.fields) {
      if (!fieldShown(field, values)) continue;
      const at = `forms.${form.system}.${field.key}`;
      const value = given[field.key];
      if (value === undefined || value === null || value === '') {
        if (field.required) errors[at] = 'proc.srf.err.required';
        continue;
      }
      const ok = checked(field, value);
      if (ok === undefined) errors[at] = 'proc.srf.err.invalid';
      else values[field.key] = ok;
    }
    kept.push({ ...form, answers: values });
  }
  return { kept, errors };
}
