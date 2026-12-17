import { useTranslation } from 'react-i18next';
import { CameraIcon } from 'lucide-react';
import type { SrfAnswer, SrfField, SrfForm, SrfFormAnswers } from '../../../types/operations';
import type { SrfAnswers } from '../../procurement/srfFormRules';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Field, Input, Select } from '../../../components/ui/Input';
import { readPhotos } from '../../../utils/readPhotos';
import { fieldShown } from '../../procurement/srfFormRules';

export type { SrfAnswers } from '../../procurement/srfFormRules';

function Answer({
  id,
  field,
  value,
  onChange
}: {
  id: string;
  field: SrfField;
  value: SrfAnswer | undefined;
  onChange: (v: SrfAnswer | undefined) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  switch (field.type) {
    case 'select':
      return (
        <Select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">{t('common.choose')}</option>
          {(field.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {f.l(o.label)}
            </option>
          ))}
        </Select>
      );
    case 'yesNo':
      return (
        <Select
          id={id}
          value={value === undefined ? '' : value ? 'yes' : 'no'}
          onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'yes')}
        >
          <option value="">{t('common.choose')}</option>
          <option value="yes">{t('srf.yes')}</option>
          <option value="no">{t('srf.no')}</option>
        </Select>
      );
    case 'photo':
      return (
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line px-3 text-[13px] hover:bg-surface-2">
          <CameraIcon className="size-4" />
          {value ? t('srf.photoAdded') : t('srf.addPhoto')}
          <input
            id={id}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => void readPhotos(e.target.files).then((urls) => onChange(urls[0]))}
          />
        </label>
      );
    default:
      return (
        <Input
          id={id}
          type={field.type === 'number' ? 'number' : 'text'}
          value={value === undefined ? '' : String(value)}
          onChange={(e) =>
            onChange(
              e.target.value === '' ? undefined : field.type === 'number' ? Number(e.target.value) : e.target.value
            )
          }
        />
      );
  }
}

/** SRF-03: the questions of each chosen system's form, required ones marked; hidden ones follow their condition. */
export function SrfFormFields({
  forms,
  value,
  onChange,
  errors = {}
}: {
  forms: SrfForm[];
  value: SrfAnswers;
  onChange: (next: SrfAnswers) => void;
  errors?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  if (forms.length === 0) return null;
  return (
    <div className="space-y-3">
      {forms.map((form) => {
        const given = value[form.system] ?? {};
        const shown: Record<string, SrfAnswer | undefined> = {};
        return (
          <fieldset key={form.system} className="rounded-lg border border-line p-3">
            <legend className="px-1 text-xs font-medium text-fg-muted">
              {t('srf.formOf', { system: f.l(systemById[form.system].label), version: f.number(form.version) })}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {form.fields.map((field) => {
                if (!fieldShown(field, shown)) return null;
                shown[field.key] = given[field.key];
                const id = `srf-${form.system}-${field.key}`;
                // An empty required field is marked by its asterisk (and keeps the request from being sent).
                const error = errors[`forms.${form.system}.${field.key}`];
                const shownError = error && (error !== 'proc.srf.err.required' || given[field.key] !== undefined);
                return (
                  <Field
                    key={field.key}
                    label={f.l(field.label)}
                    htmlFor={id}
                    required={field.required}
                    error={shownError ? t(error) : undefined}
                  >
                    <Answer
                      id={id}
                      field={field}
                      value={given[field.key]}
                      onChange={(v) => onChange({ ...value, [form.system]: { ...given, [field.key]: v } })}
                    />
                  </Field>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

/** SRF-03: a request's kept forms and answers, as they were when it was raised. */
export function SrfAnswersView({ forms }: { forms: SrfFormAnswers[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const text = (field: SrfField, v: SrfAnswer) =>
    field.type === 'yesNo'
      ? t(v ? 'srf.yes' : 'srf.no')
      : field.type === 'select'
        ? f.l(field.options?.find((o) => o.value === v)?.label ?? { en: String(v), ar: String(v) })
        : field.type === 'number'
          ? f.number(Number(v))
          : String(v);
  return (
    <div className="space-y-3">
      {forms.map((form) => (
        <section key={form.system}>
          <h4 className="mb-1 text-xs font-medium text-fg-muted">
            {t('srf.formOf', { system: f.l(systemById[form.system].label), version: f.number(form.version) })}
          </h4>
          <dl className="grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-2">
            {form.fields
              .filter((field) => form.answers[field.key] !== undefined)
              .map((field) => (
                <div key={field.key} className="flex justify-between gap-3">
                  <dt className="text-fg-subtle">{f.l(field.label)}</dt>
                  <dd className="text-end">
                    {field.type === 'photo' ? (
                      <a
                        href={String(form.answers[field.key])}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent"
                      >
                        {t('srf.viewPhoto')}
                      </a>
                    ) : (
                      text(field, form.answers[field.key])
                    )}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
