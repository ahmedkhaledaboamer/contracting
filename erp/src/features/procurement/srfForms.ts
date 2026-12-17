import type { SystemId } from '../../types/domain';
import type { SrfForm, SrfFormAnswers } from '../../types/operations';
import { srfForms } from '../../data/procurement';
import { checkSrfAnswers, cleanFields, SrfFormError, type SrfAnswers } from './srfFormRules';

export { SrfFormError } from './srfFormRules';

/**
 * SRF-03: the questions a material request (SRF) asks for each system, as the API keeps them (SrfForms). Each
 * system has its own versioned form; a request keeps the form as it was with its answers, so changing a form never
 * changes a request already raised. A field may show only when an earlier field has a given value.
 */

export const listSrfForms = (): SrfForm[] => srfForms;

/** Replaces the forms. A form whose fields changed gets the next version; an unchanged one keeps its own. */
export function saveSrfForms(forms: Pick<SrfForm, 'system' | 'fields'>[]): SrfForm[] {
  const systems = forms.map((f) => f.system);
  if (new Set(systems).size !== systems.length) throw new Error('validation.invalid');
  const next = forms.map((form) => {
    const fields = cleanFields(form.system, form.fields);
    const before = srfForms.find((f) => f.system === form.system);
    const same = before && JSON.stringify(before.fields) === JSON.stringify(fields);
    return { system: form.system, version: same ? before.version : (before?.version ?? 0) + 1, fields };
  });
  srfForms.splice(0, srfForms.length, ...next);
  return srfForms;
}

/** Checks a request's answers against the forms of the systems its lines are for; returns what the request keeps. */
export function answerSrfForms(systems: SystemId[], answers: SrfAnswers = {}): SrfFormAnswers[] {
  const { kept, errors } = checkSrfAnswers(srfForms, systems, answers);
  const first = Object.values(errors)[0];
  if (first) throw new SrfFormError(first, errors);
  return kept;
}
