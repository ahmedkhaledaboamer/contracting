import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field, Input } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { UAE_WORKING_DAYS, type Holiday } from '../../../config/settingsDefaults';
import type { AppSettings } from '../../../data/settings';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { insightsRepository } from '../../insights/repository';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { holidaysError, serviceError } from '../opsRules';

const priorities = ['critical', 'high', 'medium', 'low'] as const;
/** Monday first, as the UAE week is shown. */
const weekOrder = [1, 2, 3, 4, 5, 6, 0];
/** Translation keys by JavaScript day number (Sunday = 0). */
const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function useServiceEditor() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'insights', 'setAppSettings', false);
  const save = useCommand(insightsRepository.setAppSettings);
  const submit = (input: Partial<AppSettings>, done = t('common.updated')) =>
    save.mutate(input, { onSuccess: () => toast.success(done), onError: (e) => toast.error(errorText(t, e)) });
  return { canEdit, save, submit };
}

/** Settings › Service & SLA: business hours, UAE working days, SLA per priority, public holidays and AMC visits. */
export default function ServiceSection() {
  const { t } = useTranslation();
  const { appSettings } = useSettings();
  const { canEdit } = useServiceEditor();
  return (
    <div className="space-y-6">
      {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
      <HoursCard key={`h-${JSON.stringify(appSettings.businessHours)}`} settings={appSettings} />
      <SlaCard key={`s-${JSON.stringify(appSettings.slaHours)}`} settings={appSettings} />
      <HolidaysCard key={`d-${JSON.stringify(appSettings.holidays)}`} settings={appSettings} />
      <AmcCard key={`a-${appSettings.amcVisitsPerYear}-${appSettings.allowMixedProjects}`} settings={appSettings} />
    </div>
  );
}

function SaveButton({
  disabledReason,
  onClick,
  loading
}: {
  disabledReason?: string;
  onClick: () => void;
  loading: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<SaveIcon />}
      loading={loading}
      disabledReason={disabledReason}
      onClick={onClick}
    >
      {t('common.save')}
    </Button>
  );
}

function HoursCard({ settings }: { settings: AppSettings }) {
  const { t } = useTranslation();
  const { canEdit, save, submit } = useServiceEditor();
  const [start, setStart] = useState(String(settings.businessHours.start));
  const [end, setEnd] = useState(String(settings.businessHours.end));
  const [weekdays, setWeekdays] = useState<number[]>(settings.businessHours.weekdays);
  // ROL-05: working days with hours of their own (Friday 08:00–13:00); the rest keep the hours above.
  const [own, setOwn] = useState<Record<number, { start: string; end: string }>>(() =>
    Object.fromEntries(
      Object.entries(settings.businessHours.days ?? {}).flatMap(([d, h]) =>
        h ? [[Number(d), { start: String(h.start), end: String(h.end) }]] : []
      )
    )
  );
  const ownDays = weekOrder.filter((d) => weekdays.includes(d) && own[d]);
  const days = Object.fromEntries(ownDays.map((d) => [d, { start: Number(own[d].start), end: Number(own[d].end) }]));
  const businessHours = { start: Number(start), end: Number(end), weekdays: [...weekdays].sort(), days };
  const error =
    start === '' || end === ''
      ? 'settings.service.err.hours'
      : ownDays.some((d) => own[d].start === '' || own[d].end === '')
        ? 'settings.service.err.dayHours'
        : serviceError({ businessHours });
  const saved = settings.businessHours;
  const changed =
    businessHours.start !== saved.start ||
    businessHours.end !== saved.end ||
    businessHours.weekdays.join() !== [...saved.weekdays].sort().join() ||
    JSON.stringify(days) !== JSON.stringify(Object.fromEntries(Object.entries(saved.days ?? {})));
  const setDay = (day: number, field: 'start' | 'end', value: string) =>
    setOwn((o) => ({ ...o, [day]: { ...o[day], [field]: value } }));
  const isUae = businessHours.weekdays.join() === UAE_WORKING_DAYS.join();

  return (
    <SettingsCard
      title={t('settings.service.hours.title')}
      description={t('settings.service.hours.description')}
      actions={
        canEdit && (
          <SaveButton
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() => submit({ businessHours })}
          />
        )
      }
    >
      <div className="space-y-4">
        <div className="grid max-w-md grid-cols-2 gap-3">
          <Field label={t('settings.service.hours.start')} htmlFor="sla-start">
            <QuantityInput id="sla-start" min={0} max={23} disabled={!canEdit} value={start} onChange={setStart} />
          </Field>
          <Field label={t('settings.service.hours.end')} htmlFor="sla-end">
            <QuantityInput id="sla-end" min={1} max={24} disabled={!canEdit} value={end} onChange={setEnd} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-fg">{t('settings.service.hours.workingDays')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {weekOrder.map((day) => {
              const on = weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  disabled={!canEdit}
                  onClick={() => setWeekdays((w) => (on ? w.filter((d) => d !== day) : [...w, day]))}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-60',
                    on ? 'border-accent/40 bg-primary-soft text-accent' : 'border-line text-fg-muted hover:bg-surface-2'
                  )}
                >
                  {t(`settings.service.weekday.${dayKeys[day]}`)}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-fg-subtle">
            {isUae ? t('settings.service.hours.uaeWeek') : t('settings.service.hours.notUaeWeek')}{' '}
            {!isUae && canEdit && (
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={() => setWeekdays(UAE_WORKING_DAYS)}
              >
                {t('settings.service.hours.useUae')}
              </button>
            )}
          </p>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-[13px] font-medium text-fg">{t('settings.service.hours.ownTitle')}</legend>
          <p className="mb-2 text-xs text-fg-subtle">{t('settings.service.hours.ownHint')}</p>
          <ul className="max-w-xl space-y-2">
            {weekOrder
              .filter((day) => weekdays.includes(day))
              .map((day) => {
                const name = t(`settings.service.weekday.${dayKeys[day]}`);
                return (
                  <li key={day} className="grid grid-cols-[8rem_auto_1fr] items-center gap-3">
                    <label className="flex items-center gap-2 text-xs text-fg">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={Boolean(own[day])}
                        onChange={(e) =>
                          setOwn((o) => {
                            const next = { ...o };
                            if (e.target.checked) next[day] = { start, end };
                            else delete next[day];
                            return next;
                          })
                        }
                      />
                      {name}
                    </label>
                    {own[day] ? (
                      <div className="flex items-center gap-2">
                        <QuantityInput
                          id={`sla-start-${day}`}
                          aria-label={t('settings.service.hours.ownStart', { day: name })}
                          min={0}
                          max={23}
                          disabled={!canEdit}
                          value={own[day].start}
                          onChange={(v) => setDay(day, 'start', v)}
                          className="h-8 w-20"
                        />
                        <span className="text-xs text-fg-subtle">–</span>
                        <QuantityInput
                          id={`sla-end-${day}`}
                          aria-label={t('settings.service.hours.ownEnd', { day: name })}
                          min={1}
                          max={24}
                          disabled={!canEdit}
                          value={own[day].end}
                          onChange={(v) => setDay(day, 'end', v)}
                          className="h-8 w-20"
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-fg-subtle">
                        {t('settings.service.hours.sameHours', { start, end })}
                      </span>
                    )}
                  </li>
                );
              })}
          </ul>
        </fieldset>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {t(error)}
          </p>
        )}
      </div>
    </SettingsCard>
  );
}

function SlaCard({ settings }: { settings: AppSettings }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { canEdit, save, submit } = useServiceEditor();
  const [draft, setDraft] = useState<Record<(typeof priorities)[number], string>>(() => ({
    critical: String(settings.slaHours.critical),
    high: String(settings.slaHours.high),
    medium: String(settings.slaHours.medium),
    low: String(settings.slaHours.low)
  }));
  const slaHours = {
    critical: Number(draft.critical),
    high: Number(draft.high),
    medium: Number(draft.medium),
    low: Number(draft.low)
  };
  const error = Object.values(draft).some((v) => v === '') ? 'settings.service.err.sla' : serviceError({ slaHours });
  const changed = priorities.some((p) => slaHours[p] !== settings.slaHours[p]);
  const day = settings.businessHours.end - settings.businessHours.start;

  return (
    <SettingsCard
      title={t('settings.service.sla.title')}
      description={t('settings.service.sla.description')}
      actions={
        canEdit && (
          <SaveButton
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() => submit({ slaHours })}
          />
        )
      }
    >
      <ul className="divide-y divide-line">
        {priorities.map((p) => (
          <li
            key={p}
            className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
          >
            <div className="min-w-0">
              <label htmlFor={`sla-${p}`} className="text-sm font-medium text-fg">
                {t(`status.${p}`)}
              </label>
              <p className="text-xs text-fg-muted">{t(`settings.service.priority.${p}`)}</p>
              <p className="text-xs text-fg-subtle">
                {t(`settings.service.sla.default.${p}`)}
                {slaHours[p] === day && ` · ${t('settings.service.sla.oneDay', { n: f.number(day) })}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <QuantityInput
                id={`sla-${p}`}
                min={1}
                max={72}
                disabled={!canEdit}
                value={draft[p]}
                onChange={(value) => setDraft((d) => ({ ...d, [p]: value }))}
                className="h-8 w-20"
              />
              <span className="text-xs text-fg-subtle">{t('settings.service.sla.hours')}</span>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-xs text-danger">
          {t(error)}
        </p>
      )}
    </SettingsCard>
  );
}

function HolidaysCard({ settings }: { settings: AppSettings }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { canEdit, save, submit } = useServiceEditor();
  const [rows, setRows] = useState<Holiday[]>(() => structuredClone(settings.holidays));
  const year = new Date().getFullYear();
  const error = holidaysError(rows);
  const changed = JSON.stringify(rows) !== JSON.stringify(settings.holidays);
  const update = (i: number, next: Partial<Holiday>) =>
    setRows((r) => r.map((row, k) => (k === i ? { ...row, ...next } : row)));
  const upcoming = rows.filter((x) => x.date >= `${year}-01-01`);

  return (
    <SettingsCard
      title={t('settings.service.holidays.title')}
      description={t('settings.service.holidays.description')}
      actions={
        canEdit && (
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={<PlusIcon />}
              onClick={() => setRows((r) => [...r, { date: '', name: { en: '', ar: '' } }])}
            >
              {t('settings.service.holidays.add')}
            </Button>
            <SaveButton
              loading={save.isPending}
              disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
              onClick={() => submit({ holidays: rows }, t('settings.service.holidays.saved'))}
            />
          </>
        )
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-fg-subtle">
          {t('settings.service.holidays.count', { n: f.number(upcoming.length), year })}{' '}
          {t('settings.service.holidays.moon')}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-fg-subtle">
                <th scope="col" className="pb-2 text-start font-medium">
                  {t('settings.service.holidays.date')}
                </th>
                <th scope="col" className="pb-2 text-start font-medium">
                  {t('settings.service.holidays.nameEn')}
                </th>
                <th scope="col" className="pb-2 text-start font-medium">
                  {t('settings.service.holidays.nameAr')}
                </th>
                <th scope="col" className="pb-2">
                  <span className="sr-only">{t('common.remove')}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, i) => (
                <tr key={i}>
                  <td className="py-1.5 pe-2">
                    <Input
                      type="date"
                      aria-label={t('settings.service.holidays.date')}
                      disabled={!canEdit}
                      value={row.date}
                      onChange={(e) => update(i, { date: e.target.value })}
                      className="h-8 w-40"
                    />
                  </td>
                  <td className="py-1.5 pe-2">
                    <Input
                      aria-label={t('settings.service.holidays.nameEn')}
                      dir="ltr"
                      disabled={!canEdit}
                      value={row.name.en}
                      onChange={(e) => update(i, { name: { ...row.name, en: e.target.value } })}
                      className="h-8 min-w-40"
                    />
                  </td>
                  <td className="py-1.5 pe-2">
                    <Input
                      aria-label={t('settings.service.holidays.nameAr')}
                      dir="rtl"
                      disabled={!canEdit}
                      value={row.name.ar}
                      onChange={(e) => update(i, { name: { ...row.name, ar: e.target.value } })}
                      className="h-8 min-w-40"
                    />
                  </td>
                  <td className="py-1.5 text-end">
                    <Button
                      size="iconSm"
                      variant="ghost"
                      aria-label={t('settings.service.holidays.remove', { date: row.date || '—' })}
                      disabledReason={canEdit ? undefined : t('settings.readOnly.editors')}
                      onClick={() => setRows((r) => r.filter((_, k) => k !== i))}
                    >
                      <Trash2Icon />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {t(error)}
          </p>
        )}
      </div>
    </SettingsCard>
  );
}

function AmcCard({ settings }: { settings: AppSettings }) {
  const { t } = useTranslation();
  const { canEdit, save, submit } = useServiceEditor();
  const [visits, setVisits] = useState(String(settings.amcVisitsPerYear));
  const [mixed, setMixed] = useState(settings.allowMixedProjects);
  const amcVisitsPerYear = Number(visits);
  const error = visits === '' ? 'settings.service.err.visits' : serviceError({ amcVisitsPerYear });
  const changed = amcVisitsPerYear !== settings.amcVisitsPerYear || mixed !== settings.allowMixedProjects;

  return (
    <SettingsCard
      title={t('settings.service.amc.title')}
      description={t('settings.service.amc.description')}
      actions={
        canEdit && (
          <SaveButton
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() => submit({ amcVisitsPerYear, allowMixedProjects: mixed })}
          />
        )
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={t('settings.service.amc.visits')}
          htmlFor="amc-visits"
          hint={t('settings.service.amc.visitsHint')}
          error={error ? t(error) : undefined}
        >
          <QuantityInput
            id="amc-visits"
            min={1}
            max={52}
            disabled={!canEdit}
            value={visits}
            onChange={setVisits}
            className="w-24"
          />
        </Field>
        <div className="space-y-1.5">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4"
              checked={mixed}
              disabled={!canEdit}
              onChange={(e) => setMixed(e.target.checked)}
            />
            {t('settings.service.amc.mixed')}
          </label>
          <p className="text-xs text-fg-subtle">{t('settings.service.amc.mixedHint')}</p>
        </div>
      </div>
    </SettingsCard>
  );
}
