import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CameraIcon, PlusIcon, SendIcon, Trash2Icon, XIcon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { DailyReport, DailyReportContent, Weather } from '../../../types/site';
import { weatherKinds } from '../../../types/site';
import { systems } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { readPhotos } from '../../../utils/readPhotos';
import { siteToday, useEquipment, useSiteProjects } from '../api';
import { contentProblem, manpowerTotals, MAX_PHOTOS, submitProblem } from '../dailyReportRules';
import { projectOn } from '../equipmentRules';
import { isDay } from '../siteDates';

const TRADES = systems.map((s) => s.id);
/** The plant picker's choice for plant that is not in the register (a supplier's pump, say). */
const OTHER = 'other';

interface WorkersRow {
  trade: string;
  own: string;
  subcontractor: string;
  subcontractorName: string;
}
interface PlantRow {
  pick: string;
  name: string;
  hours: string;
}
interface ActivityRow {
  trade: string;
  location: string;
  description: string;
}
/** The form as typed: numbers stay text until saved. */
interface Draft {
  projectId: string;
  date: string;
  weather: string;
  temperature: string;
  workingHours: string;
  stoppageHours: string;
  stoppageReason: string;
  manpower: WorkersRow[];
  equipment: PlantRow[];
  activities: ActivityRow[];
  materialsReceived: string;
  visitors: string;
  issues: string;
  hseNotes: string;
  photos: string[];
}

const NO_WORKERS: WorkersRow = { trade: '', own: '', subcontractor: '', subcontractorName: '' };
const NO_PLANT: PlantRow = { pick: '', name: '', hours: '' };
const NO_ACTIVITY: ActivityRow = { trade: '', location: '', description: '' };

const asText = (n: number | undefined) => (n === undefined ? '' : String(n));

function draftOf(report: DailyReport | undefined, today: string): Draft {
  if (!report)
    return {
      projectId: '',
      date: today,
      weather: 'sunny',
      temperature: '',
      workingHours: '10',
      stoppageHours: '0',
      stoppageReason: '',
      manpower: [NO_WORKERS],
      equipment: [],
      activities: [NO_ACTIVITY],
      materialsReceived: '',
      visitors: '',
      issues: '',
      hseNotes: '',
      photos: []
    };
  return {
    projectId: report.projectId,
    date: report.date,
    weather: report.weather,
    temperature: asText(report.temperature),
    workingHours: asText(report.workingHours),
    stoppageHours: asText(report.stoppageHours),
    stoppageReason: report.stoppageReason ?? '',
    manpower: report.manpower.map((l) => ({
      trade: l.trade,
      own: asText(l.own),
      subcontractor: asText(l.subcontractor),
      subcontractorName: l.subcontractorName ?? ''
    })),
    equipment: report.equipment.map((l) => ({
      pick: l.equipmentId ?? OTHER,
      name: l.name ?? '',
      hours: asText(l.hours)
    })),
    activities: report.activities.map((a) => ({ ...a })),
    materialsReceived: report.materialsReceived ?? '',
    visitors: report.visitors ?? '',
    issues: report.issues ?? '',
    hseNotes: report.hseNotes ?? '',
    photos: [...report.photos]
  };
}

/** A typed number; blank counts as `blank` (a required figure stays NaN, which the rules refuse). */
const numberOf = (value: string, blank = 0) => (value.trim() === '' ? blank : Number(value));
const words = (value: string) => value.trim() || undefined;
const filled = (row: object) => Object.values(row).some((v) => String(v).trim() !== '');

/** The content to save: rows left completely blank are dropped, numbers read from their text. */
function contentOf(d: Draft): DailyReportContent {
  const stoppageHours = numberOf(d.stoppageHours);
  return {
    weather: d.weather as Weather,
    temperature: numberOf(d.temperature, NaN),
    workingHours: numberOf(d.workingHours, NaN),
    stoppageHours,
    stoppageReason: stoppageHours > 0 ? words(d.stoppageReason) : undefined,
    manpower: d.manpower.filter(filled).map((l) => ({
      trade: l.trade as SystemId,
      own: numberOf(l.own),
      subcontractor: numberOf(l.subcontractor),
      subcontractorName: numberOf(l.subcontractor) > 0 ? words(l.subcontractorName) : undefined
    })),
    equipment: d.equipment
      .filter(filled)
      .map((l) =>
        l.pick === OTHER
          ? { name: words(l.name), hours: numberOf(l.hours, NaN) }
          : { equipmentId: l.pick || undefined, hours: numberOf(l.hours, NaN) }
      ),
    activities: d.activities
      .filter(filled)
      .map((a) => ({ trade: a.trade as SystemId, location: a.location.trim(), description: a.description.trim() })),
    materialsReceived: words(d.materialsReceived),
    visitors: words(d.visitors),
    issues: words(d.issues),
    hseNotes: words(d.hseNotes),
    photos: d.photos
  };
}

export interface DailyReportSave {
  projectId: string;
  date: string;
  content: DailyReportContent;
  /** Submit for approval with the save. */
  submit: boolean;
}

interface DailyReportFormProps {
  /** The report being rewritten; a new report when undefined. */
  report?: DailyReport;
  busy: boolean;
  /** The last error from saving. */
  serverError?: unknown;
  onClose: () => void;
  onSave: (save: DailyReportSave) => void;
}

/** A group of repeated lines (workers, plant, activities) with its column headings and an add button. */
function Lines({
  legend,
  headings,
  columns,
  addLabel,
  onAdd,
  children,
  footer
}: {
  legend: string;
  headings: string[];
  columns: string;
  addLabel: string;
  onAdd: () => void;
  children: ReactNode[];
  footer?: ReactNode;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[13px] font-medium text-fg">{legend}</legend>
      {children.length > 0 && (
        <div className={`hidden gap-2 text-xs text-fg-subtle sm:grid ${columns}`} aria-hidden>
          {headings.map((h, i) => (
            <span key={i}>{h}</span>
          ))}
        </div>
      )}
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="xs" icon={<PlusIcon />} onClick={onAdd}>
          {addLabel}
        </Button>
        {footer}
      </div>
    </fieldset>
  );
}

/**
 * The daily site report form: weather and hours, the workers by trade, the plant that worked, what was done, the
 * notes and the photos. It is saved as a draft or submitted for approval; the rules are checked here as the engine
 * will check them, so the message comes before the request.
 */
export function DailyReportForm({ report, busy, serverError, onClose, onSave }: DailyReportFormProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const today = siteToday();
  const projects = useSiteProjects();
  const register = useEquipment();
  const [draft, setDraft] = useState<Draft>(() => draftOf(report, today));
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [showServerError, setShowServerError] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setProblem(null);
    setShowServerError(false);
  };
  const setWorkers = (at: number, patch: Partial<WorkersRow>) =>
    change({ manpower: draft.manpower.map((r, i) => (i === at ? { ...r, ...patch } : r)) });
  const setPlant = (at: number, patch: Partial<PlantRow>) =>
    change({ equipment: draft.equipment.map((r, i) => (i === at ? { ...r, ...patch } : r)) });
  const setActivity = (at: number, patch: Partial<ActivityRow>) =>
    change({ activities: draft.activities.map((r, i) => (i === at ? { ...r, ...patch } : r)) });
  /** Photos are read after the pick, so they are added to the form as it is by then. */
  const addPhotos = (list: string[]) => {
    setDraft((d) => ({ ...d, photos: [...d.photos, ...list].slice(0, MAX_PHOTOS) }));
    setDirty(true);
    setProblem(null);
  };

  /** Register plant on the chosen project that day: the only register plant the report may list. */
  const plantHere = (register.data ?? []).filter(
    (e) => draft.projectId && isDay(draft.date) && projectOn(e, draft.date) === draft.projectId
  );
  const plantLabel = (id: string) => {
    const e = register.data?.find((x) => x.id === id);
    return e ? `${e.code} · ${f.l(e.name)}` : id;
  };
  const content = contentOf(draft);
  const workers = manpowerTotals(content.manpower);
  const stopped = numberOf(draft.stoppageHours) > 0;

  const save = (submit: boolean) => {
    const notHere =
      register.data !== undefined &&
      content.equipment.some((l) => l.equipmentId && !plantHere.some((e) => e.id === l.equipmentId));
    const found =
      (!report && !draft.projectId && 'siteOps.err.project') ||
      (!report && !isDay(draft.date) && 'siteOps.err.date') ||
      (!report && draft.date > today && 'siteOps.err.futureDate') ||
      contentProblem(content, TRADES) ||
      (notHere && 'siteOps.daily.err.equipmentNotOnProject') ||
      (submit && submitProblem(content)) ||
      null;
    setProblem(found);
    if (found) return;
    setShowServerError(true);
    onSave({ projectId: draft.projectId, date: draft.date, content, submit });
  };
  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());
  const message = problem ? t(problem) : showServerError && serverError ? errorText(t, serverError) : '';
  const tradeOptions = [
    <option key="" value="">
      {t('common.choose')}
    </option>,
    ...systems.map((s) => (
      <option key={s.id} value={s.id}>
        {f.l(s.label)}
      </option>
    ))
  ];
  const removeButton = (onClick: () => void) => (
    <Button size="iconSm" variant="ghost" aria-label={t('common.remove')} onClick={onClick}>
      <Trash2Icon />
    </Button>
  );
  const textSections = [
    ['materialsReceived', 'siteOps.daily.fields.materialsReceived'],
    ['visitors', 'siteOps.daily.fields.visitors'],
    ['issues', 'siteOps.daily.fields.issues'],
    ['hseNotes', 'siteOps.daily.fields.hseNotes']
  ] as const;

  return (
    <>
      <Dialog
        open
        onClose={requestClose}
        size="xl"
        title={report ? t('siteOps.daily.editTitle', { code: report.code }) : t('siteOps.daily.new')}
        description={
          report ? `${projects.codeOf(report.projectId)} · ${f.date(report.date)}` : t('siteOps.daily.formHint')
        }
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={requestClose}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" loading={busy} onClick={() => save(false)}>
              {t('siteOps.daily.saveDraft')}
            </Button>
            <Button variant="primary" size="sm" icon={<SendIcon />} loading={busy} onClick={() => save(true)}>
              {t('siteOps.daily.saveSubmit')}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {report?.status === 'returned' && report.returnReason && (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">
              {t('siteOps.daily.returnedBecause', { reason: report.returnReason })}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {!report && (
              <>
                <Field label={t('siteOps.common.project')} htmlFor="dsr-project" required className="sm:col-span-2">
                  <Select
                    id="dsr-project"
                    value={draft.projectId}
                    onChange={(e) => change({ projectId: e.target.value })}
                  >
                    <option value="">{t('common.choose')}</option>
                    {projects.open.map((p) => (
                      <option key={p.id} value={p.id}>
                        {`${p.code} · ${f.l(p.title)}`}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('siteOps.common.date')} htmlFor="dsr-date" required>
                  <Input
                    id="dsr-date"
                    type="date"
                    max={today}
                    value={draft.date}
                    onChange={(e) => change({ date: e.target.value })}
                  />
                </Field>
              </>
            )}
            <Field label={t('siteOps.daily.fields.weather')} htmlFor="dsr-weather" required>
              <Select id="dsr-weather" value={draft.weather} onChange={(e) => change({ weather: e.target.value })}>
                {weatherKinds.map((w) => (
                  <option key={w} value={w}>
                    {t(`siteOps.daily.weather.${w}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('siteOps.daily.fields.temperature')} htmlFor="dsr-temperature" required>
              <NumberInput
                id="dsr-temperature"
                max={60}
                value={draft.temperature}
                onChange={(v) => change({ temperature: v })}
              />
            </Field>
            <Field label={t('siteOps.daily.fields.workingHours')} htmlFor="dsr-hours" required>
              <NumberInput
                id="dsr-hours"
                decimals={1}
                max={24}
                value={draft.workingHours}
                onChange={(v) => change({ workingHours: v })}
              />
            </Field>
            <Field
              label={t('siteOps.daily.fields.stoppageHours')}
              htmlFor="dsr-stoppage"
              hint={t('siteOps.daily.fields.stoppageHint')}
            >
              <NumberInput
                id="dsr-stoppage"
                decimals={1}
                max={24}
                value={draft.stoppageHours}
                onChange={(v) => change({ stoppageHours: v })}
              />
            </Field>
            {stopped && (
              <Field
                label={t('siteOps.daily.fields.stoppageReason')}
                htmlFor="dsr-stoppage-reason"
                required
                className="sm:col-span-2"
              >
                <Input
                  id="dsr-stoppage-reason"
                  value={draft.stoppageReason}
                  onChange={(e) => change({ stoppageReason: e.target.value })}
                />
              </Field>
            )}
          </div>

          <Lines
            legend={t('siteOps.daily.fields.manpower')}
            columns="sm:grid-cols-[minmax(0,2fr)_5rem_5rem_minmax(0,2fr)_2rem]"
            headings={[
              t('siteOps.daily.fields.trade'),
              t('siteOps.daily.fields.own'),
              t('siteOps.daily.fields.subcontractor'),
              t('siteOps.daily.fields.subcontractorName'),
              ''
            ]}
            addLabel={t('siteOps.daily.addManpower')}
            onAdd={() => change({ manpower: [...draft.manpower, NO_WORKERS] })}
            footer={
              <span className="text-xs text-fg-subtle">
                {t('siteOps.daily.workersTotal', {
                  n: f.number(workers.total),
                  own: f.number(workers.own),
                  sub: f.number(workers.subcontractor)
                })}
              </span>
            }
          >
            {draft.manpower.map((l, i) => (
              <div
                key={i}
                className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_5rem_5rem_minmax(0,2fr)_2rem] sm:items-center"
              >
                <Select
                  wrapperClassName="col-span-2 sm:col-span-1"
                  aria-label={t('siteOps.daily.fields.trade')}
                  value={l.trade}
                  onChange={(e) => setWorkers(i, { trade: e.target.value })}
                >
                  {tradeOptions}
                </Select>
                <NumberInput
                  aria-label={t('siteOps.daily.fields.own')}
                  placeholder={t('siteOps.daily.fields.own')}
                  value={l.own}
                  onChange={(v) => setWorkers(i, { own: v })}
                />
                <NumberInput
                  aria-label={t('siteOps.daily.fields.subcontractor')}
                  placeholder={t('siteOps.daily.fields.subcontractor')}
                  value={l.subcontractor}
                  onChange={(v) => setWorkers(i, { subcontractor: v })}
                />
                <Input
                  aria-label={t('siteOps.daily.fields.subcontractorName')}
                  placeholder={t('siteOps.daily.fields.subcontractorName')}
                  value={l.subcontractorName}
                  onChange={(e) => setWorkers(i, { subcontractorName: e.target.value })}
                />
                {removeButton(() => change({ manpower: draft.manpower.filter((_, k) => k !== i) }))}
              </div>
            ))}
          </Lines>

          <Lines
            legend={t('siteOps.daily.fields.plant')}
            columns="sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_5rem_2rem]"
            headings={[
              t('siteOps.daily.fields.plantPick'),
              t('siteOps.daily.fields.plantName'),
              t('siteOps.daily.fields.hours'),
              ''
            ]}
            addLabel={t('siteOps.daily.addPlant')}
            onAdd={() => change({ equipment: [...draft.equipment, NO_PLANT] })}
            footer={
              draft.projectId && plantHere.length === 0 ? (
                <span className="text-xs text-fg-subtle">{t('siteOps.daily.noPlantHere')}</span>
              ) : undefined
            }
          >
            {draft.equipment.map((l, i) => (
              <div
                key={i}
                className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_5rem_2rem] sm:items-center"
              >
                <Select
                  wrapperClassName="col-span-2 sm:col-span-1"
                  aria-label={t('siteOps.daily.fields.plantPick')}
                  value={l.pick}
                  onChange={(e) => setPlant(i, { pick: e.target.value })}
                >
                  <option value="">{t('common.choose')}</option>
                  {plantHere.map((e) => (
                    <option key={e.id} value={e.id}>
                      {plantLabel(e.id)}
                    </option>
                  ))}
                  {l.pick && l.pick !== OTHER && !plantHere.some((e) => e.id === l.pick) && (
                    <option value={l.pick}>{plantLabel(l.pick)}</option>
                  )}
                  <option value={OTHER}>{t('siteOps.daily.otherPlant')}</option>
                </Select>
                <Input
                  aria-label={t('siteOps.daily.fields.plantName')}
                  placeholder={l.pick === OTHER ? t('siteOps.daily.fields.plantName') : undefined}
                  value={l.pick === OTHER ? l.name : ''}
                  disabled={l.pick !== OTHER}
                  onChange={(e) => setPlant(i, { name: e.target.value })}
                />
                <NumberInput
                  aria-label={t('siteOps.daily.fields.hours')}
                  decimals={1}
                  max={24}
                  value={l.hours}
                  onChange={(v) => setPlant(i, { hours: v })}
                />
                {removeButton(() => change({ equipment: draft.equipment.filter((_, k) => k !== i) }))}
              </div>
            ))}
          </Lines>

          <Lines
            legend={t('siteOps.daily.fields.activities')}
            columns="sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,4fr)_2rem]"
            headings={[
              t('siteOps.daily.fields.trade'),
              t('siteOps.daily.fields.location'),
              t('siteOps.daily.fields.description'),
              ''
            ]}
            addLabel={t('siteOps.daily.addActivity')}
            onAdd={() => change({ activities: [...draft.activities, NO_ACTIVITY] })}
          >
            {draft.activities.map((a, i) => (
              <div
                key={i}
                className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,4fr)_2rem] sm:items-center"
              >
                <Select
                  aria-label={t('siteOps.daily.fields.trade')}
                  value={a.trade}
                  onChange={(e) => setActivity(i, { trade: e.target.value })}
                >
                  {tradeOptions}
                </Select>
                <Input
                  aria-label={t('siteOps.daily.fields.location')}
                  placeholder={t('siteOps.daily.fields.locationHint')}
                  value={a.location}
                  onChange={(e) => setActivity(i, { location: e.target.value })}
                />
                <Input
                  aria-label={t('siteOps.daily.fields.description')}
                  placeholder={t('siteOps.daily.fields.description')}
                  value={a.description}
                  onChange={(e) => setActivity(i, { description: e.target.value })}
                />
                {removeButton(() => change({ activities: draft.activities.filter((_, k) => k !== i) }))}
              </div>
            ))}
          </Lines>

          <div className="grid gap-4 sm:grid-cols-2">
            {textSections.map(([name, label]) => (
              <Field key={name} label={t(label)} htmlFor={`dsr-${name}`}>
                <Textarea
                  id={`dsr-${name}`}
                  className="min-h-[64px]"
                  value={draft[name]}
                  onChange={(e) => change({ [name]: e.target.value } as Partial<Draft>)}
                />
              </Field>
            ))}
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-[13px] font-medium text-fg">
              {t('siteOps.daily.fields.photos', { n: f.number(draft.photos.length), max: f.number(MAX_PHOTOS) })}
            </legend>
            {draft.photos.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {draft.photos.map((src, i) => (
                  <li key={i} className="relative">
                    <img
                      src={src}
                      alt={t('siteOps.daily.photoAlt', { n: i + 1 })}
                      className="size-20 rounded-lg border border-line object-cover"
                    />
                    <button
                      type="button"
                      aria-label={t('common.remove')}
                      className="absolute -end-1.5 -top-1.5 rounded-full border border-line bg-surface p-0.5 shadow-card hover:bg-surface-2"
                      onClick={() => change({ photos: draft.photos.filter((_, k) => k !== i) })}
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {draft.photos.length < MAX_PHOTOS && (
              <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line text-[13px] hover:bg-surface-2">
                <CameraIcon className="size-4" />
                {t('siteOps.daily.addPhotos')}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  className="sr-only"
                  onChange={(e) => void readPhotos(e.target.files).then(addPhotos)}
                />
              </label>
            )}
          </fieldset>

          {message && (
            <p role="alert" className="text-[13px] text-danger">
              {message}
            </p>
          )}
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        title={t('common.discardTitle')}
        description={t('common.discardBody')}
        confirmLabel={t('common.discard')}
      />
    </>
  );
}
