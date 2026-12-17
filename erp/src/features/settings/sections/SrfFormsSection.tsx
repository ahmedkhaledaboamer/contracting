import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import { srfFieldTypes, type SrfField, type SrfFieldType, type SrfForm } from '../../../types/operations';
import { systems } from '../../../config/systems';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useSrfForms } from '../../operations/api';
import { technicalRepository } from '../../technical/repository';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';

type Draft = Pick<SrfForm, 'system' | 'fields'> & { version?: number };

const blankField = (n: number): SrfField => ({
  key: `field${n}`,
  label: { en: '', ar: '' },
  type: 'text',
  required: false
});

/**
 * SRF-03, Settings › Request forms: per system, the questions a material request asks (label in English and Arabic,
 * type, required, the choices of a select, and an optional condition). Saving gives a changed form the next version;
 * requests already raised keep the form they were raised with.
 */
export default function SrfFormsSection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const reads = mayCall(role, 'technical', 'listSrfForms', true);
  const query = useSrfForms({ enabled: reads });
  if (!reads) return <ReadOnlyNotice reason={t('common.noPermission')} />;
  if (query.isLoading) return <Skeleton className="h-96 w-full rounded-2xl" />;
  const forms = query.data ?? [];
  return <Editor key={JSON.stringify(forms)} forms={forms} />;
}

function Editor({ forms }: { forms: SrfForm[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'technical', 'saveSrfForms', false);
  const save = useCommand(technicalRepository.saveSrfForms);
  const [drafts, setDrafts] = useState<Draft[]>(forms);
  const [system, setSystem] = useState<SystemId>(forms[0]?.system ?? 'concrete');
  const draft = drafts.find((d) => d.system === system) ?? { system, fields: [] };
  const setFields = (fields: SrfField[]) =>
    setDrafts((all) =>
      all.some((d) => d.system === system)
        ? all.map((d) => (d.system === system ? { ...d, fields } : d))
        : [...all, { system, fields }]
    );
  const patch = (i: number, change: Partial<SrfField>) =>
    setFields(draft.fields.map((x, k) => (k === i ? { ...x, ...change } : x)));
  const submit = () =>
    save.mutate(
      { forms: drafts.map(({ system: s, fields }) => ({ system: s, fields })) },
      { onSuccess: () => toast.success(t('common.updated')), onError: (e) => toast.error(errorText(t, e)) }
    );

  return (
    <div className="space-y-6">
      {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
      <SettingsCard
        title={t('srf.settings.title')}
        description={t('srf.settings.hint')}
        actions={
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={submit}
          >
            {t('common.save')}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('srf.settings.system')} htmlFor="srf-system">
              <Select id="srf-system" value={system} onChange={(e) => setSystem(e.target.value as SystemId)}>
                {systems.map((s) => (
                  <option key={s.id} value={s.id}>
                    {f.l(s.label)} ({f.number(drafts.find((d) => d.system === s.id)?.fields.length ?? 0)})
                  </option>
                ))}
              </Select>
            </Field>
            {draft.version !== undefined && (
              <Badge tone="neutral">{t('srf.settings.version', { n: f.number(draft.version) })}</Badge>
            )}
          </div>
          {draft.fields.length === 0 && <p className="text-sm text-fg-subtle">{t('srf.settings.empty')}</p>}
          {draft.fields.map((field, i) => {
            const earlier = draft.fields.slice(0, i);
            const id = `srf-${system}-${i}`;
            return (
              <fieldset key={i} className="space-y-3 rounded-xl border border-line p-4" disabled={!canEdit}>
                <div className="grid gap-3 sm:grid-cols-4">
                  <Field label={t('srf.settings.key')} htmlFor={`${id}-key`} required>
                    <Input id={`${id}-key`} value={field.key} onChange={(e) => patch(i, { key: e.target.value })} />
                  </Field>
                  <Field label={t('srf.settings.labelEn')} htmlFor={`${id}-en`} required>
                    <Input
                      id={`${id}-en`}
                      value={field.label.en}
                      onChange={(e) => patch(i, { label: { ...field.label, en: e.target.value } })}
                    />
                  </Field>
                  <Field label={t('srf.settings.labelAr')} htmlFor={`${id}-ar`}>
                    <Input
                      id={`${id}-ar`}
                      dir="rtl"
                      value={field.label.ar}
                      onChange={(e) => patch(i, { label: { ...field.label, ar: e.target.value } })}
                    />
                  </Field>
                  <Field label={t('srf.settings.type')} htmlFor={`${id}-type`}>
                    <Select
                      id={`${id}-type`}
                      value={field.type}
                      onChange={(e) => {
                        const type = e.target.value as SrfFieldType;
                        patch(i, {
                          type,
                          options:
                            type === 'select'
                              ? (field.options ?? [
                                  { value: 'a', label: { en: '', ar: '' } },
                                  { value: 'b', label: { en: '', ar: '' } }
                                ])
                              : undefined
                        });
                      }}
                    >
                      {srfFieldTypes.map((v) => (
                        <option key={v} value={v}>
                          {t(`srf.type.${v}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                {field.type === 'select' && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-fg-muted">{t('srf.settings.options')}</p>
                    {(field.options ?? []).map((o, k) => (
                      <div key={k} className="flex items-center gap-2">
                        <Input
                          className="w-28"
                          aria-label={t('srf.settings.optionValue')}
                          value={o.value}
                          onChange={(e) =>
                            patch(i, {
                              options: field.options?.map((x, j) => (j === k ? { ...x, value: e.target.value } : x))
                            })
                          }
                        />
                        <Input
                          aria-label={t('srf.settings.labelEn')}
                          value={o.label.en}
                          onChange={(e) =>
                            patch(i, {
                              options: field.options?.map((x, j) =>
                                j === k ? { ...x, label: { ...x.label, en: e.target.value } } : x
                              )
                            })
                          }
                        />
                        <Input
                          aria-label={t('srf.settings.labelAr')}
                          dir="rtl"
                          value={o.label.ar}
                          onChange={(e) =>
                            patch(i, {
                              options: field.options?.map((x, j) =>
                                j === k ? { ...x, label: { ...x.label, ar: e.target.value } } : x
                              )
                            })
                          }
                        />
                        <Button
                          size="iconSm"
                          variant="ghost"
                          aria-label={t('common.remove')}
                          onClick={() => patch(i, { options: field.options?.filter((_, j) => j !== k) })}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    ))}
                    <Button
                      size="xs"
                      icon={<PlusIcon />}
                      onClick={() =>
                        patch(i, {
                          options: [
                            ...(field.options ?? []),
                            { value: `o${(field.options?.length ?? 0) + 1}`, label: { en: '', ar: '' } }
                          ]
                        })
                      }
                    >
                      {t('srf.settings.addOption')}
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-[var(--color-accent)]"
                      checked={field.required}
                      onChange={(e) => patch(i, { required: e.target.checked })}
                    />
                    {t('srf.settings.required')}
                  </label>
                  <Field label={t('srf.settings.showIf')} htmlFor={`${id}-if`}>
                    <Select
                      id={`${id}-if`}
                      value={field.showIf?.field ?? ''}
                      onChange={(e) =>
                        patch(i, {
                          showIf: e.target.value
                            ? { field: e.target.value, equals: field.showIf?.equals ?? '' }
                            : undefined
                        })
                      }
                    >
                      <option value="">{t('srf.settings.always')}</option>
                      {earlier.map((x) => (
                        <option key={x.key} value={x.key}>
                          {f.l(x.label) || x.key}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {field.showIf && (
                    <Field label={t('srf.settings.equals')} htmlFor={`${id}-eq`} hint={t('srf.settings.equalsHint')}>
                      <Input
                        id={`${id}-eq`}
                        value={field.showIf.equals}
                        onChange={(e) =>
                          patch(i, { showIf: { field: field.showIf?.field ?? '', equals: e.target.value } })
                        }
                      />
                    </Field>
                  )}
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={<Trash2Icon />}
                    className="ms-auto"
                    onClick={() => setFields(draft.fields.filter((_, k) => k !== i))}
                  >
                    {t('srf.settings.removeField')}
                  </Button>
                </div>
              </fieldset>
            );
          })}
          {canEdit && (
            <Button
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setFields([...draft.fields, blankField(draft.fields.length + 1)])}
            >
              {t('srf.settings.addField')}
            </Button>
          )}
        </div>
      </SettingsCard>
    </div>
  );
}
