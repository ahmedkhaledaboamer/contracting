import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, SendIcon, XIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Textarea } from '../../../components/ui/Input';
import { PercentInput, QuantityInput } from '../../../components/ui/NumberInput';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useEmployeeName } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useThresholdReview } from '../../ai/api';
import { aiRepository } from '../../ai/repository';
import {
  HISTORY_KEYS,
  sameThresholds,
  thresholdsError,
  type AiThresholds,
  type KindFeedback,
  type ThresholdChange
} from '../../ai/thresholds';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';

/**
 * Settings › AI alerts (AI-06): the thresholds of the predictive alerts, reviewed against the feedback on them and
 * changed through a controlled process — proposed with a reason, approved by a second executive, kept in a log.
 */
export default function AiSection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canRead = mayCall(role, 'ai', 'thresholds', true);
  const review = useThresholdReview();
  if (!canRead) return <ReadOnlyNotice reason={t('ai.thresholds.onlyExec')} />;
  if (review.isError) return <ErrorState onRetry={() => void review.refetch()} />;
  if (!review.data) return <Skeleton className="h-64 rounded-2xl" />;
  const data = review.data;
  return (
    <div className="space-y-6">
      <CurrentCard current={data.current} />
      <FeedbackCard review={data} />
      {data.pending ? (
        <PendingCard change={data.pending} />
      ) : (
        <ProposeCard key={JSON.stringify(data.current)} current={data.current} />
      )}
      <HistoryCard history={data.history} />
    </div>
  );
}

function rows(t: (k: string) => string, th: AiThresholds, f: ReturnType<typeof useFormat>) {
  return [
    { key: 'showFrom', label: t('ai.thresholds.showFrom'), value: f.percent(th.showFrom * 100) },
    { key: 'medium', label: t('ai.thresholds.medium'), value: f.percent(th.medium * 100) },
    { key: 'high', label: t('ai.thresholds.high'), value: f.percent(th.high * 100) },
    ...HISTORY_KEYS.map((k) => ({
      key: k,
      label: t(`ai.thresholds.history.${k}`),
      value: f.number(th.minHistory[k])
    }))
  ];
}

function CurrentCard({ current }: { current: AiThresholds }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <SettingsCard title={t('ai.thresholds.title')} description={t('ai.thresholds.description')}>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {rows(t, current, f).map((r) => (
          <div key={r.key} className="flex justify-between gap-3 border-b border-line py-1.5">
            <dt className="text-fg-muted">{r.label}</dt>
            <dd className="font-medium tabular-nums">{r.value}</dd>
          </div>
        ))}
      </dl>
    </SettingsCard>
  );
}

function FeedbackCard({ review }: { review: { feedback: KindFeedback[] } }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <SettingsCard title={t('ai.thresholds.review')} description={t('ai.thresholds.reviewHint')}>
      {review.feedback.length === 0 ? (
        <p className="text-sm text-fg-muted">{t('ai.thresholds.noFeedback')}</p>
      ) : (
        <div className="overflow-auto rounded-lg border border-line">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-2 text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('ai.thresholds.kind')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('ai.feedback.confirmed')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('ai.feedback.falseAlarm')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('ai.thresholds.dismissed')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('ai.thresholds.reasons')}</th>
              </tr>
            </thead>
            <tbody>
              {review.feedback.map((k) => (
                <tr key={k.kind} className="border-t border-line">
                  <td className="px-3 py-2">{t(`ai.risks.types.${k.kind}`)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(k.confirmed)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(k.falseAlarms)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(k.dismissed)}</td>
                  <td className="px-3 py-2 text-xs text-fg-muted">
                    {k.reasons.map((r) => `${r.reason} (${f.number(r.count)})`).join(' · ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  );
}

function Diff({ change }: { change: ThresholdChange }) {
  const { t } = useTranslation();
  const f = useFormat();
  const before = rows(t, change.previous, f);
  const after = rows(t, change.thresholds, f);
  return (
    <ul className="space-y-1 text-[13px]">
      {after
        .map((r, i) => ({ ...r, was: before[i].value }))
        .filter((r) => r.value !== r.was)
        .map((r) => (
          <li key={r.key}>
            {r.label}: <span className="text-fg-subtle line-through">{r.was}</span> →{' '}
            <span className="font-medium">{r.value}</span>
          </li>
        ))}
    </ul>
  );
}

function PendingCard({ change }: { change: ThresholdChange }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const { role, user } = usePermission();
  const canDecide = mayCall(role, 'ai', 'decideThresholds', false);
  const decide = useCommand(aiRepository.decideThresholds);
  const [note, setNote] = useState('');
  const reason = !canDecide
    ? t('ai.thresholds.onlyExec')
    : change.proposedBy === user.id
      ? t('ai.thresholds.ownChange')
      : undefined;
  const run = (approve: boolean) =>
    decide.mutate(
      { id: change.id, approve, ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: () => toast.success(t(approve ? 'ai.thresholds.approvedToast' : 'ai.thresholds.rejectedToast')),
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <SettingsCard
      title={t('ai.thresholds.pending')}
      description={t('ai.thresholds.proposedBy', {
        name: nameOf(change.proposedBy, f.l),
        date: f.date(change.proposedAt)
      })}
      actions={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={<XIcon />}
            disabledReason={reason}
            loading={decide.isPending}
            onClick={() => run(false)}
          >
            {t('approvals.reject')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<CheckIcon />}
            disabledReason={reason}
            loading={decide.isPending}
            onClick={() => run(true)}
          >
            {t('approvals.approve')}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Diff change={change} />
        <p className="text-sm">
          <span className="text-fg-muted">{t('ai.thresholds.reason')}: </span>
          {change.reason}
        </p>
        {!reason && (
          <Field label={t('ai.thresholds.note')} htmlFor="ai-threshold-note">
            <Textarea id="ai-threshold-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
      </div>
    </SettingsCard>
  );
}

const pct = (v: number) => String(Math.round(v * 1000) / 10);

function ProposeCard({ current }: { current: AiThresholds }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canPropose = mayCall(role, 'ai', 'proposeThresholds', false);
  const propose = useCommand(aiRepository.proposeThresholds);
  const [shares, setShares] = useState({
    showFrom: pct(current.showFrom),
    medium: pct(current.medium),
    high: pct(current.high)
  });
  const [history, setHistory] = useState(
    Object.fromEntries(HISTORY_KEYS.map((k) => [k, String(current.minHistory[k])])) as Record<
      (typeof HISTORY_KEYS)[number],
      string
    >
  );
  const [reason, setReason] = useState('');
  const proposed: AiThresholds = {
    showFrom: Number(shares.showFrom) / 100,
    medium: Number(shares.medium) / 100,
    high: Number(shares.high) / 100,
    minHistory: Object.fromEntries(HISTORY_KEYS.map((k) => [k, Number(history[k])])) as AiThresholds['minHistory']
  };
  const error = thresholdsError(proposed);
  const blocked = !canPropose
    ? t('ai.thresholds.onlyExec')
    : error
      ? t(error)
      : sameThresholds(proposed, current)
        ? t('settings.noChanges')
        : !reason.trim()
          ? t('ai.thresholds.err.reason')
          : undefined;
  return (
    <SettingsCard
      title={t('ai.thresholds.propose')}
      description={t('ai.thresholds.proposeHint')}
      actions={
        canPropose && (
          <Button
            size="sm"
            variant="primary"
            icon={<SendIcon />}
            loading={propose.isPending}
            disabledReason={blocked}
            onClick={() =>
              propose.mutate(
                { thresholds: proposed, reason: reason.trim() },
                {
                  onSuccess: () => toast.success(t('ai.thresholds.proposedToast')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('ai.thresholds.submit')}
          </Button>
        )
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {(['showFrom', 'medium', 'high'] as const).map((k) => (
          <Field key={k} label={t(`ai.thresholds.${k}`)} htmlFor={`ai-th-${k}`}>
            <PercentInput
              id={`ai-th-${k}`}
              min={5}
              max={95}
              disabled={!canPropose}
              value={shares[k]}
              onChange={(v) => setShares((s) => ({ ...s, [k]: v }))}
            />
          </Field>
        ))}
        {HISTORY_KEYS.map((k) => (
          <Field key={k} label={t(`ai.thresholds.history.${k}`)} htmlFor={`ai-th-${k}`}>
            <QuantityInput
              id={`ai-th-${k}`}
              min={3}
              max={500}
              disabled={!canPropose}
              value={history[k]}
              onChange={(v) => setHistory((h) => ({ ...h, [k]: v }))}
            />
          </Field>
        ))}
      </div>
      <Field className="mt-4" label={t('ai.thresholds.reason')} htmlFor="ai-th-reason" required>
        <Textarea
          id="ai-th-reason"
          rows={2}
          disabled={!canPropose}
          value={reason}
          placeholder={t('ai.thresholds.reasonPlaceholder')}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="mt-3 text-xs text-danger">
          {t(error)}
        </p>
      )}
    </SettingsCard>
  );
}

function HistoryCard({ history }: { history: ThresholdChange[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  if (history.length === 0) return null;
  return (
    <SettingsCard title={t('ai.thresholds.log')}>
      <ul className="divide-y divide-line">
        {history.map((c) => (
          <li key={c.id} className="space-y-1 py-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <Badge tone={c.status === 'approved' ? 'success' : 'danger'}>
                {t(`ai.thresholds.status.${c.status}`)}
              </Badge>
              <span className="text-fg-muted">
                {t('ai.thresholds.logLine', {
                  by: nameOf(c.proposedBy, f.l),
                  decidedBy: c.decidedBy ? nameOf(c.decidedBy, f.l) : '—',
                  date: c.decidedAt ? f.date(c.decidedAt) : f.date(c.proposedAt)
                })}
              </span>
            </div>
            <Diff change={c} />
            <p className="text-xs text-fg-muted">
              {t('ai.thresholds.reason')}: {c.reason}
              {c.note ? ` · ${t('ai.thresholds.note')}: ${c.note}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </SettingsCard>
  );
}
