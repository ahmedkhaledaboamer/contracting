import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ChevronLeftIcon, ChevronRightIcon, PencilIcon, SaveIcon, Undo2Icon, XIcon } from 'lucide-react';
import type { Employee } from '../../../types/domain';
import type { TargetMeasure, TargetValues } from '../../../types/settings';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { cn } from '../../../lib/cn';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { AmountInput } from '../../../components/ui/AmountInput';
import { NumberInput } from '../../../components/ui/NumberInput';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Avatar } from '../../../components/ui/Avatar';
import { SettingsCard } from '../components/SettingsCard';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { useSalesTeam } from '../../sales/recordsApi';
import { moneyMeasures, monthOf, resolveTargets, shiftMonth, targetMeasures } from '../targetsEngine';
import {
  useCanEditSettings,
  useResetEngineerTargets,
  useSalesTargets,
  useSetDefaultTargets,
  useSetEngineerTargets
} from '../useSettingsApi';

type Draft = Record<TargetMeasure, string>;
const toDraft = (v: TargetValues): Draft => Object.fromEntries(targetMeasures.map((m) => [m, String(v[m])])) as Draft;
const fromDraft = (d: Draft): TargetValues =>
  Object.fromEntries(targetMeasures.map((m) => [m, Number(d[m]) || 0])) as TargetValues;

function MeasureInput({
  measure,
  value,
  onChange,
  label,
  disabled
}: {
  measure: TargetMeasure;
  value: string;
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
}) {
  return moneyMeasures.has(measure) ? (
    <AmountInput value={value} onChange={onChange} aria-label={label} disabled={disabled} className="h-8" />
  ) : (
    <NumberInput value={value} onChange={onChange} aria-label={label} disabled={disabled} className="h-8" />
  );
}

/** Settings › Targets: the default monthly targets, and the engineers and months that have their own. */
export default function TargetsSection() {
  const { t } = useTranslation();
  const canEdit = useCanEditSettings('setEngineerTargets');
  const { data: settings, isLoading } = useSalesTargets();
  const team = useSalesTeam();

  if (isLoading || !settings) return <Skeleton className="h-96 w-full rounded-2xl" />;
  return (
    <div className="space-y-4">
      {!canEdit && <ReadOnlyNotice reason={t('settings.targets.readOnly')} />}
      <DefaultsCard
        key={JSON.stringify(settings.defaults)}
        defaults={settings.defaults}
        recommended={settings.recommended}
        canEdit={canEdit}
      />
      <EngineersCard settings={settings} engineers={team.data ?? []} canEdit={canEdit} loading={team.isLoading} />
    </div>
  );
}

function DefaultsCard({
  defaults,
  recommended,
  canEdit
}: {
  defaults: TargetValues;
  recommended: TargetValues;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useSetDefaultTargets();
  const [draft, setDraft] = useState<Draft>(() => toDraft(defaults));
  const dirty = JSON.stringify(fromDraft(draft)) !== JSON.stringify(defaults);
  const show = (m: TargetMeasure, v: number) => (moneyMeasures.has(m) ? f.money(v) : f.number(v));

  return (
    <SettingsCard
      title={t('settings.targets.defaultsTitle')}
      description={t('settings.targets.defaultsHint')}
      actions={
        <Button
          size="sm"
          variant="primary"
          icon={<SaveIcon />}
          loading={save.isPending}
          disabledReason={
            !canEdit ? t('settings.targets.readOnly') : !dirty ? t('settings.targets.noChanges') : undefined
          }
          onClick={() =>
            save.mutate(fromDraft(draft), {
              onSuccess: () => toast.success(t('settings.targets.defaultsSaved')),
              onError: (error) => toast.error(errorText(t, error))
            })
          }
        >
          {t('settings.targets.save')}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {targetMeasures.map((m) => (
          <div key={m} className="space-y-1.5">
            <label className="block text-[13px] font-medium text-fg">{t(`settings.targets.measure.${m}`)}</label>
            <div className="flex items-center gap-2">
              <MeasureInput
                measure={m}
                value={draft[m]}
                label={t(`settings.targets.measure.${m}`)}
                disabled={!canEdit}
                onChange={(v) => setDraft((d) => ({ ...d, [m]: v }))}
              />
              <span className="shrink-0 text-xs text-fg-subtle">{t('settings.targets.perMonth')}</span>
            </div>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setDraft((d) => ({ ...d, [m]: String(recommended[m]) }))}
              className="text-xs text-fg-subtle hover:text-accent disabled:hover:text-fg-subtle"
              title={t('settings.targets.recommendedHint')}
            >
              {t('settings.targets.recommended', { value: show(m, recommended[m]) })}
            </button>
          </div>
        ))}
      </div>
    </SettingsCard>
  );
}

function EngineersCard({
  settings,
  engineers,
  canEdit,
  loading
}: {
  settings: { defaults: TargetValues; own: { engineerId: string; month: string; values: TargetValues }[] };
  engineers: Employee[];
  canEdit: boolean;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const [month, setMonth] = useState(() => monthOf(new Date()));
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const setOwn = useSetEngineerTargets();
  const reset = useResetEngineerTargets();
  const readOnly = canEdit ? undefined : t('settings.targets.readOnly');

  const rows = useMemo(
    () => engineers.map((e) => ({ engineer: e, ...resolveTargets(settings, e.id, month) })),
    [engineers, settings, month]
  );
  const ownCount = rows.filter((r) => r.source === 'own').length;
  const [y, m] = month.split('-').map(Number);
  const monthLabel = f.dateWith(new Date(y, m - 1, 1), { month: 'long', year: 'numeric' });
  const show = (measure: TargetMeasure, v: number) =>
    moneyMeasures.has(measure) ? f.money(v, { compact: true }) : f.number(v);

  return (
    <SettingsCard
      title={t('settings.targets.perEngineerTitle')}
      description={t('settings.targets.perEngineerHint')}
      actions={
        <div className="flex items-center gap-1" role="group" aria-label={t('settings.targets.month')}>
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('settings.targets.prevMonth')}
            icon={<ChevronLeftIcon className="rtl:rotate-180" />}
            onClick={() => setMonth((v) => shiftMonth(v, -1))}
          />
          <span className="min-w-[130px] text-center text-sm font-medium" data-testid="targets-month">
            {monthLabel}
          </span>
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('settings.targets.nextMonth')}
            icon={<ChevronRightIcon className="rtl:rotate-180" />}
            onClick={() => setMonth((v) => shiftMonth(v, 1))}
          />
        </div>
      }
    >
      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead className="bg-surface-2 text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('settings.targets.engineer')}</th>
                {targetMeasures.map((measure) => (
                  <th key={measure} className="px-1.5 py-2 text-end font-medium">
                    {t(`settings.targets.short.${measure}`)}
                  </th>
                ))}
                <th className="px-3 py-2 text-start font-medium">{t('settings.targets.uses')}</th>
                <th className="w-20" aria-label={t('settings.targets.actions')} />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ engineer, values, source }) => {
                const isEditing = editing === engineer.id && draft;
                const name = f.l(engineer.name);
                return (
                  <tr key={engineer.id} data-testid={`targets-row-${engineer.id}`} className="border-t border-line">
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2">
                        <Avatar name={name} size="sm" />
                        <span className="font-medium">{name}</span>
                      </span>
                    </td>
                    {targetMeasures.map((measure) => (
                      <td
                        key={measure}
                        className={cn('px-1.5 py-2 text-end tabular-nums', source === 'defaults' && 'text-fg-muted')}
                      >
                        {isEditing ? (
                          <div className="ms-auto w-28">
                            <MeasureInput
                              measure={measure}
                              value={draft[measure]}
                              label={`${name} · ${t(`settings.targets.measure.${measure}`)}`}
                              onChange={(v) => setDraft((d) => d && { ...d, [measure]: v })}
                            />
                          </div>
                        ) : (
                          show(measure, values[measure])
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      <Badge tone={source === 'own' ? 'primary' : 'neutral'}>
                        {t(`settings.targets.source.${source}`)}
                      </Badge>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex justify-end gap-1">
                        {isEditing ? (
                          <>
                            <Button
                              size="iconSm"
                              variant="primary"
                              aria-label={t('settings.targets.saveFor', { name })}
                              icon={<SaveIcon />}
                              loading={setOwn.isPending}
                              onClick={() =>
                                setOwn.mutate(
                                  { engineerId: engineer.id, month, values: fromDraft(draft) },
                                  {
                                    onSuccess: () => {
                                      toast.success(t('settings.targets.savedFor', { name, month: monthLabel }));
                                      setEditing(null);
                                    },
                                    onError: (error) => toast.error(errorText(t, error))
                                  }
                                )
                              }
                            />
                            <Button
                              size="iconSm"
                              variant="ghost"
                              aria-label={t('common.cancel')}
                              icon={<XIcon />}
                              onClick={() => setEditing(null)}
                            />
                          </>
                        ) : (
                          <>
                            <Button
                              size="iconSm"
                              variant="ghost"
                              aria-label={t('settings.targets.editFor', { name })}
                              icon={<PencilIcon />}
                              disabledReason={readOnly}
                              onClick={() => {
                                setEditing(engineer.id);
                                setDraft(toDraft(values));
                              }}
                            />
                            <Button
                              size="iconSm"
                              variant="ghost"
                              aria-label={t('settings.targets.resetFor', { name })}
                              icon={<Undo2Icon />}
                              disabledReason={
                                readOnly ?? (source === 'defaults' ? t('settings.targets.alreadyDefaults') : undefined)
                              }
                              onClick={() =>
                                reset.mutate(
                                  { engineerId: engineer.id, month },
                                  {
                                    onSuccess: () => toast.success(t('settings.targets.resetDone', { name })),
                                    onError: (error) => toast.error(errorText(t, error))
                                  }
                                )
                              }
                            />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-sm text-fg-muted" data-testid="targets-summary">
        {t('settings.targets.summary', { own: ownCount, total: rows.length })}
      </p>
    </SettingsCard>
  );
}
