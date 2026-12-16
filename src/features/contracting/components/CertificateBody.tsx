import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon, SendIcon, Trash2Icon } from 'lucide-react';
import type { IpcFigures, IpcUpdateInput, IpcView } from '../../../types/contracting';
import { Button } from '../../../components/ui/Button';
import { Field, Input } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { round2 } from '../../../utils/money';
import { ipcFigures, ipcLineFigures, ipcLineProblem, ipcProblem, type IpcCalcInput } from '../ipc';
import { FigureList, HistoryList, type FigureRow } from './Sections';

/** What the project team types on a draft, as text until it is saved. */
interface Draft {
  periodFrom: string;
  periodTo: string;
  retentionPercent: string;
  advanceRecoveryPercent: string;
  qty: Record<string, string>;
  deductions: { label: string; amount: string }[];
}

const draftOf = (c: IpcView): Draft => ({
  periodFrom: c.periodFrom,
  periodTo: c.periodTo,
  retentionPercent: String(c.retentionPercent),
  advanceRecoveryPercent: String(c.advanceRecoveryPercent),
  qty: Object.fromEntries(c.lines.map((l) => [l.boqItemId, String(l.cumulativeQty)])),
  deductions: c.deductions.map((d) => ({ label: d.label, amount: String(d.amount) }))
});

const num = (v: string) => (v.trim() === '' ? NaN : Number(v));

/** The certificate as the draft would save it: the same calculation the API makes (../ipc.ts). */
const calcOf = (c: IpcView, d: Draft): IpcCalcInput => ({
  lines: c.lines.map((l) => ({ ...l, cumulativeQty: round2(num(d.qty[l.boqItemId] ?? '')) })),
  retentionPercent: num(d.retentionPercent),
  advanceRecoveryPercent: num(d.advanceRecoveryPercent),
  advanceAmount: c.advanceAmount,
  vatRate: c.vatRate,
  deductions: d.deductions.map((x) => ({ label: x.label, amount: round2(num(x.amount)) })),
  carry: c.carry
});

const cell =
  'h-8 w-28 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent';
const th = 'px-2 py-2 text-end font-medium';
const td = 'px-2 py-1.5 text-end tabular-nums';

interface BodyProps {
  ipc: IpcView;
  /** The draft may be changed and submitted by this user. */
  editable: boolean;
  saving: boolean;
  submitting: boolean;
  onSave: (input: IpcUpdateInput) => void;
  onSubmit: () => void;
}

/**
 * The body of a payment certificate: its BOQ lines (measured quantities editable while a draft), the deductions,
 * the summary from work to date down to the total with VAT, and its history.
 */
export function CertificateBody(props: BodyProps) {
  // A saved change comes back with a longer history: the editor then starts again from the saved record.
  return props.editable ? (
    <DraftEditor key={`${props.ipc.id}:${props.ipc.history.length}`} {...props} />
  ) : (
    <>
      <Lines ipc={props.ipc} calc={props.ipc} />
      {props.ipc.deductions.length > 0 && <DeductionList ipc={props.ipc} />}
      <Summary calc={props.ipc} figures={props.ipc.figures} />
      <History ipc={props.ipc} />
    </>
  );
}

function DraftEditor({ ipc, saving, submitting, onSave, onSubmit }: BodyProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => draftOf(ipc));
  const calc = useMemo(() => calcOf(ipc, draft), [ipc, draft]);
  const figures = useMemo(() => ipcFigures(calc), [calc]);
  const problem = ipcProblem({ ...calc, periodFrom: draft.periodFrom, periodTo: draft.periodTo });
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(ipc));
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setDeduction = (i: number, patch: Partial<Draft['deductions'][number]>) =>
    set({ deductions: draft.deductions.map((x, k) => (k === i ? { ...x, ...patch } : x)) });

  const save = () =>
    onSave({
      id: ipc.id,
      periodFrom: draft.periodFrom,
      periodTo: draft.periodTo,
      retentionPercent: num(draft.retentionPercent),
      advanceRecoveryPercent: num(draft.advanceRecoveryPercent),
      lines: calc.lines.map((l) => ({ boqItemId: l.boqItemId, cumulativeQty: l.cumulativeQty })),
      deductions: calc.deductions.map((d) => ({ label: d.label.trim(), amount: d.amount }))
    });

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={t('contracting.ipc.periodFrom')} htmlFor="ipc-from">
          <Input
            id="ipc-from"
            type="date"
            value={draft.periodFrom}
            onChange={(e) => set({ periodFrom: e.target.value })}
          />
        </Field>
        <Field label={t('contracting.ipc.periodTo')} htmlFor="ipc-to">
          <Input id="ipc-to" type="date" value={draft.periodTo} onChange={(e) => set({ periodTo: e.target.value })} />
        </Field>
        <Field label={t('contracting.ipc.retentionPercent')} htmlFor="ipc-retention">
          <NumberInput
            id="ipc-retention"
            decimals={2}
            min={0}
            max={100}
            value={draft.retentionPercent}
            onChange={(retentionPercent) => set({ retentionPercent })}
          />
        </Field>
        <Field
          label={t('contracting.ipc.advanceRecoveryPercent')}
          htmlFor="ipc-recovery"
          hint={ipc.advanceAmount > 0 ? undefined : t('contracting.ipc.noAdvance')}
        >
          <NumberInput
            id="ipc-recovery"
            decimals={2}
            min={0}
            max={100}
            value={draft.advanceRecoveryPercent}
            onChange={(advanceRecoveryPercent) => set({ advanceRecoveryPercent })}
          />
        </Field>
      </div>

      <Lines
        ipc={ipc}
        calc={calc}
        edit={(boqItemId, value) => set({ qty: { ...draft.qty, [boqItemId]: value } })}
        values={draft.qty}
      />

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-medium text-fg-subtle">{t('contracting.ipc.deductions.title')}</h3>
          <Button
            size="xs"
            variant="ghost"
            icon={<PlusIcon />}
            onClick={() => set({ deductions: [...draft.deductions, { label: '', amount: '' }] })}
          >
            {t('contracting.ipc.deductions.add')}
          </Button>
        </div>
        {draft.deductions.length === 0 ? (
          <p className="text-xs text-fg-subtle">{t('contracting.ipc.deductions.none')}</p>
        ) : (
          <ul className="space-y-2">
            {draft.deductions.map((d, i) => (
              <li key={i} className="flex items-center gap-2">
                <Input
                  aria-label={t('contracting.ipc.deductions.label')}
                  placeholder={t('contracting.ipc.deductions.label')}
                  value={d.label}
                  onChange={(e) => setDeduction(i, { label: e.target.value })}
                />
                <NumberInput
                  bare
                  decimals={2}
                  min={0}
                  aria-label={t('contracting.ipc.deductions.amount')}
                  placeholder={t('contracting.ipc.deductions.amount')}
                  value={d.amount}
                  onChange={(amount) => setDeduction(i, { amount })}
                  className={cell}
                />
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('common.remove')}
                  title={t('common.remove')}
                  icon={<Trash2Icon />}
                  onClick={() => set({ deductions: draft.deductions.filter((_, k) => k !== i) })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Summary calc={calc} figures={figures} />

      {problem && (
        <p role="alert" className="text-xs text-danger">
          {t(problem)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={() => setDraft(draftOf(ipc))} disabled={!dirty || saving}>
          {t('contracting.ipc.undo')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          loading={saving}
          disabledReason={!dirty ? t('contracting.ipc.noChanges') : problem ? t(problem) : undefined}
          onClick={save}
        >
          {t('common.save')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={<SendIcon />}
          loading={submitting}
          disabledReason={
            dirty
              ? t('contracting.ipc.saveFirst')
              : problem
                ? t(problem)
                : figures.due <= 0
                  ? t('contracting.ipc.err.nothingDue')
                  : undefined
          }
          onClick={onSubmit}
        >
          {t('contracting.ipc.submit')}
        </Button>
      </div>
      <History ipc={ipc} />
    </>
  );
}

/** The BOQ lines, valued to date and for the period; `edit` makes the cumulative quantity an input. */
function Lines({
  ipc,
  calc,
  edit,
  values
}: {
  ipc: IpcView;
  calc: IpcCalcInput;
  edit?: (boqItemId: string, value: string) => void;
  values?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const qty = (n: number) => f.number(n, { maximumFractionDigits: 2 });
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-[13px]">
        <thead className="bg-surface-2 text-xs text-fg-subtle">
          <tr>
            <th className="min-w-44 px-3 py-2 text-start font-medium">{t('contracting.ipc.lines.item')}</th>
            <th className={th}>{t('contracting.ipc.lines.rate')}</th>
            <th className={th}>{t('contracting.ipc.lines.approved')}</th>
            <th className={th}>{t('contracting.ipc.lines.previous')}</th>
            <th className={th}>{t('contracting.ipc.lines.cumulative')}</th>
            <th className={th}>{t('contracting.ipc.lines.thisQty')}</th>
            <th className={th}>{t('contracting.ipc.lines.toDate')}</th>
            <th className={th}>{t('contracting.ipc.lines.thisAmount')}</th>
          </tr>
        </thead>
        <tbody>
          {calc.lines.map((line, i) => {
            const figures = ipcLineFigures(line);
            const problem = edit ? ipcLineProblem(line) : undefined;
            const name = f.l(ipc.lines[i]?.name);
            return (
              <tr key={line.boqItemId} className="border-t border-line align-middle">
                <td className="px-3 py-1.5">
                  <p className="font-medium text-fg">{name}</p>
                  <p className="text-[11px] text-fg-subtle">{f.l(systemById[line.system]?.label)}</p>
                </td>
                <td className={td}>{f.money(line.unitRate, { decimals: 2 })}</td>
                <td className={td}>{qty(line.approvedQty)}</td>
                <td className={td}>{qty(line.previousQty)}</td>
                <td className={cn(td, 'text-fg')}>
                  {edit && values ? (
                    <NumberInput
                      bare
                      decimals={2}
                      min={0}
                      aria-label={`${t('contracting.ipc.lines.cumulative')} · ${name}`}
                      title={problem ? t(problem) : undefined}
                      invalid={Boolean(problem)}
                      value={values[line.boqItemId] ?? ''}
                      onChange={(v) => edit(line.boqItemId, v)}
                      className={cn(cell, problem && 'border-danger')}
                    />
                  ) : (
                    qty(line.cumulativeQty)
                  )}
                </td>
                <td className={td}>{Number.isFinite(figures.thisQty) ? qty(figures.thisQty) : '—'}</td>
                <td className={td}>
                  {Number.isFinite(figures.cumulativeAmount) ? f.money(figures.cumulativeAmount) : '—'}
                </td>
                <td className={cn(td, 'font-medium text-fg')}>
                  {Number.isFinite(figures.thisAmount) ? f.money(figures.thisAmount) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DeductionList({ ipc }: { ipc: IpcView }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('contracting.ipc.deductions.title')}</h3>
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {ipc.deductions.map((d, i) => (
          <li key={i} className="flex justify-between gap-3 px-3 py-2">
            <span>{d.label}</span>
            <span className="tabular-nums">{f.money(d.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** From the work done to date down to the total with VAT, as the consultant reads it. */
function Summary({ calc, figures }: { calc: IpcCalcInput; figures: IpcFigures }) {
  const { t } = useTranslation();
  const f = useFormat();
  const pct = (n: number) => (Number.isFinite(n) ? f.percent(n, 2) : '—');
  const rows: FigureRow[] = [
    { label: t('contracting.ipc.summary.grossCumulative'), value: figures.grossCumulative },
    { label: t('contracting.ipc.summary.grossPrevious'), value: -figures.grossPrevious },
    { label: t('contracting.ipc.summary.grossThis'), value: figures.grossThis, strong: true },
    { label: t('contracting.ipc.summary.retention', { p: pct(calc.retentionPercent) }), value: -figures.retentionThis },
    {
      label: t('contracting.ipc.summary.advance', { p: pct(calc.advanceRecoveryPercent) }),
      value: -figures.advanceThis
    },
    { label: t('contracting.ipc.summary.deductions'), value: -figures.deductions },
    { label: t('contracting.ipc.summary.net'), value: figures.net, strong: true },
    ...(figures.carried ? [{ label: t('contracting.ipc.summary.carried'), value: figures.carried }] : []),
    { label: t('contracting.ipc.summary.due'), value: figures.due, strong: true },
    { label: t('contracting.ipc.summary.vat', { p: pct(calc.vatRate) }), value: figures.vat },
    { label: t('contracting.ipc.summary.total'), value: figures.total, strong: true }
  ];
  return <FigureList title={t('contracting.ipc.summary.title')} rows={rows} />;
}

function History({ ipc }: { ipc: IpcView }) {
  const { t } = useTranslation();
  return (
    <HistoryList
      title={t('contracting.ipc.history.title')}
      events={ipc.history}
      label={(action) => t(`contracting.ipc.history.${action}`)}
    />
  );
}
