import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { defaultProjectTemplates, type ProjectTemplate, type TemplatePhase } from '../../../config/settingsDefaults';
import { useSettings } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { insightsRepository } from '../../insights/repository';
import { projectTemplatesError } from '../../settings/opsRules';

/** PRJ-01: the phases new projects start from. Projects already registered keep their own. */
export function ProjectTemplatesForm({ canEdit }: { canEdit: boolean }) {
  const saved = useSettings().projectTemplates ?? defaultProjectTemplates;
  return <TemplateFields key={JSON.stringify(saved)} saved={saved} canEdit={canEdit} />;
}

function TemplateFields({ saved, canEdit }: { saved: ProjectTemplate[]; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const save = useCommand(insightsRepository.setProjectTemplates);
  const [draft, setDraft] = useState(saved);
  const [id, setId] = useState(saved[0]?.id ?? '');
  const current = draft.find((x) => x.id === id) ?? draft[0];
  const error = projectTemplatesError(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const total = current?.phases.reduce((sum, ph) => sum + ph.share, 0) ?? 0;
  // A name typed in one language fills the other until it has its own.
  const named = (old: { en: string; ar: string }, value: string) => {
    const lang = i18n.language.startsWith('ar') ? 'ar' : 'en';
    const other = lang === 'ar' ? 'en' : 'ar';
    return { [lang]: value, [other]: old[other] === old[lang] ? value : old[other] } as { en: string; ar: string };
  };

  const edit = (patch: Partial<ProjectTemplate>) =>
    setDraft((list) => list.map((x) => (x.id === current?.id ? { ...x, ...patch } : x)));
  const editPhase = (at: number, patch: Partial<TemplatePhase>) =>
    current && edit({ phases: current.phases.map((ph, i) => (i === at ? { ...ph, ...patch } : ph)) });
  /** Later phases point at positions, so they shift down, and what waited for the removed one waits no more. */
  const removePhase = (at: number) =>
    current &&
    edit({
      phases: current.phases
        .filter((_, i) => i !== at)
        .map((ph) => ({ ...ph, after: ph.after.filter((k) => k !== at).map((k) => (k > at ? k - 1 : k)) }))
    });
  const addTemplate = () => {
    const copy = structuredClone(current ?? defaultProjectTemplates[0]);
    copy.id = `tpl-${Date.now()}`;
    copy.name = { en: '', ar: '' };
    setDraft((list) => [...list, copy]);
    setId(copy.id);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-subtle">{t('settings.phases.description')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('settings.phases.template')} htmlFor="tpl-pick">
          <Select id="tpl-pick" value={current?.id ?? ''} onChange={(e) => setId(e.target.value)}>
            {draft.map((x) => (
              <option key={x.id} value={x.id}>
                {f.l(x.name) || t('settings.phases.unnamed')}
              </option>
            ))}
          </Select>
        </Field>
        {canEdit && (
          <>
            <Button size="sm" icon={<PlusIcon />} onClick={addTemplate}>
              {t('settings.phases.addTemplate')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2Icon />}
              disabledReason={draft.length > 1 ? undefined : t('settings.phases.err.rows')}
              onClick={() => setDraft((list) => list.filter((x) => x.id !== current?.id))}
            >
              {t('common.remove')}
            </Button>
          </>
        )}
      </div>
      {current && (
        <fieldset disabled={!canEdit} className="space-y-3">
          <Field label={t('settings.phases.name')} htmlFor="tpl-name" required>
            <Input
              id="tpl-name"
              value={f.l(current.name)}
              onChange={(e) => edit({ name: named(current.name, e.target.value) })}
            />
          </Field>
          <ol className="space-y-2">
            {current.phases.map((ph, i) => (
              <li key={i} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs tabular-nums text-fg-subtle">{f.number(i + 1)}</span>
                  <Input
                    className="min-w-40 flex-1"
                    aria-label={t('settings.phases.phase')}
                    placeholder={t('settings.phases.phase')}
                    value={f.l(ph.name)}
                    onChange={(e) => editPhase(i, { name: named(ph.name, e.target.value) })}
                  />
                  <QuantityInput
                    className="w-20"
                    aria-label={t('settings.phases.share')}
                    min={1}
                    max={100}
                    value={String(ph.share)}
                    onChange={(v) => editPhase(i, { share: Number(v) || 0 })}
                  />
                  <span className="text-xs text-fg-subtle">%</span>
                  {canEdit && current.phases.length > 1 && (
                    <Button
                      size="iconSm"
                      variant="ghost"
                      aria-label={`${t('common.remove')}: ${f.l(ph.name)}`}
                      onClick={() => removePhase(i)}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
                <Input
                  aria-label={t('settings.phases.milestone')}
                  placeholder={t('settings.phases.milestone')}
                  value={ph.milestone ? f.l(ph.milestone) : ''}
                  onChange={(e) =>
                    editPhase(i, {
                      milestone: e.target.value ? named(ph.milestone ?? { en: '', ar: '' }, e.target.value) : undefined
                    })
                  }
                />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {i > 0 && <span className="text-fg-subtle">{t('settings.phases.after')}</span>}
                  {current.phases.slice(0, i).map((prev, k) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={ph.after.includes(k)}
                        onChange={(e) =>
                          editPhase(i, {
                            after: e.target.checked
                              ? [...ph.after, k].sort((a, b) => a - b)
                              : ph.after.filter((x) => x !== k)
                          })
                        }
                      />
                      {f.l(prev.name) || f.number(k + 1)}
                    </label>
                  ))}
                  <label className="ms-auto flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(ph.materials)}
                      onChange={(e) => editPhase(i, { materials: e.target.checked })}
                    />
                    {t('settings.phases.materials')}
                  </label>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex items-center justify-between gap-3">
            <p className={`text-xs ${total === 100 ? 'text-fg-subtle' : 'text-danger'}`}>
              {t('settings.phases.total', { n: f.number(total) })}
            </p>
            {canEdit && (
              <Button
                size="sm"
                icon={<PlusIcon />}
                onClick={() =>
                  edit({
                    phases: [
                      ...current.phases,
                      { name: { en: '', ar: '' }, share: Math.max(100 - total, 1), after: [current.phases.length - 1] }
                    ]
                  })
                }
              >
                {t('settings.phases.addPhase')}
              </Button>
            )}
          </div>
        </fieldset>
      )}
      {error && changed && (
        <p role="alert" className="text-xs text-danger">
          {t(error)}
        </p>
      )}
      {canEdit && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() =>
              save.mutate(
                { templates: draft },
                {
                  onSuccess: () => toast.success(t('settings.phases.saved')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </div>
  );
}
