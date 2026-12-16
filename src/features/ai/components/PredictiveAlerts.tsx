import { Link } from '@tanstack/react-router';
import { SparklesIcon, TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { usePredictionFeedback, usePredictions } from '../api';
import { predictionKinds, predictionKindsFor } from '../permissions';
import type { PredictionFeedback, PredictionKind, PredictionLevel, PredictionSignal } from '../types';
import { PredictionFeedbackBar } from './PredictionFeedbackBar';
import { AiSourceLink } from './aiMessage';
import { useAiMessage } from './useAiMessage';

const levelTone: Record<PredictionLevel, Tone> = { high: 'danger', medium: 'warning', low: 'info' };
const TOP_REASONS = 3;

function SignalCard({ signal }: { signal: PredictionSignal & { feedback?: PredictionFeedback } }) {
  const { t } = useTranslation();
  const f = useFormat();
  const render = useAiMessage();
  const percent = f.number(Math.round(signal.probability * 100));
  const ruleBased = signal.method === 'ruleBased';
  const subject = signal.subject.label || t('ai.risks.cashSubject');
  // Keep the record filter (for example ?task=…) so the link opens on that record, not the whole list.
  const [subjectPath, subjectQuery = ''] = signal.subject.href.split('?');
  const top = signal.reasons.slice(0, TOP_REASONS);
  const rest = signal.reasons.slice(TOP_REASONS);
  const links = signal.sources.filter((s) => s.id !== signal.subject.id);

  return (
    <article className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <TriangleAlertIcon className={signal.level === 'high' ? 'size-4 text-danger' : 'size-4 text-warning'} />
          {t(`ai.risks.types.${signal.kind}`)}
        </span>
        <Link
          to={subjectPath}
          search={Object.fromEntries(new URLSearchParams(subjectQuery))}
          className="font-mono text-xs text-fg-muted hover:text-accent hover:underline"
        >
          {subject}
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={levelTone[signal.level]}>
          {ruleBased
            ? t('ai.risks.approxProbability', { value: percent })
            : t('ai.risks.probability', { value: percent })}
        </Badge>
        <Badge tone={levelTone[signal.level]}>{t(`ai.risks.level.${signal.level}`)}</Badge>
        <Badge tone={signal.confidence === 'high' ? 'success' : signal.confidence === 'medium' ? 'info' : 'neutral'}>
          {t(`ai.risks.confidence.${signal.confidence}`)}
        </Badge>
        <Badge tone={ruleBased ? 'neutral' : 'primary'}>{t(`ai.risks.method.${signal.method}`)}</Badge>
      </div>
      <p className="text-[11px] text-fg-subtle">{t('ai.risks.history', { count: f.number(signal.history.count) })}</p>
      <div>
        <p className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">{t('ai.risks.reasons')}</p>
        <ul className="mt-1 list-disc space-y-0.5 ps-4 text-xs text-fg-muted">
          {top.map((reason, i) => (
            <li key={`${reason.key}-${i}`}>{render(reason)}</li>
          ))}
        </ul>
        {rest.length > 0 && (
          <details className="mt-1 text-xs text-fg-muted">
            <summary className="cursor-pointer text-fg-subtle hover:text-accent">
              {t('ai.risks.moreReasons', { count: rest.length })}
            </summary>
            <ul className="mt-1 list-disc space-y-0.5 ps-4">
              {rest.map((reason, i) => (
                <li key={`${reason.key}-${i}`}>{render(reason)}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {/* AI-01: the data, time window and rules behind this kind of alert. */}
      <details className="text-xs text-fg-subtle">
        <summary className="cursor-pointer font-semibold hover:text-accent">{t('ai.risks.inputs.title')}</summary>
        <dl className="mt-1 space-y-1">
          {(['data', 'window', 'rules'] as const).map((part) => (
            <div key={part}>
              <dt className="font-medium text-fg-muted">{t(`ai.risks.inputs.${part}`)}</dt>
              <dd>{t(`ai.risks.inputs.${signal.kind}.${part}`)}</dd>
            </div>
          ))}
        </dl>
      </details>
      <details className="text-xs text-fg-subtle">
        <summary className="cursor-pointer font-semibold hover:text-accent">{t('ai.risks.limits')}</summary>
        <ul className="mt-1 list-disc space-y-0.5 ps-4">
          {signal.limits.map((limit, i) => (
            <li key={`${limit.key}-${i}`}>{render(limit)}</li>
          ))}
        </ul>
      </details>
      {links.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          {links.map((source) => (
            <AiSourceLink key={`${source.kind}-${source.id}`} source={source} />
          ))}
        </div>
      )}
      <PredictionFeedbackBar signalId={signal.id} feedback={signal.feedback} />
    </article>
  );
}

/**
 * Predictive alerts computed from the records (`GET /ai/predictions`). Each page passes the kinds it is about; the
 * card shows only those the signed-in role may see, and nothing at all for other roles.
 */
export function PredictiveAlerts({ kinds = predictionKinds, limit = 8 }: { kinds?: PredictionKind[]; limit?: number }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const allowed = predictionKindsFor(role).filter((k) => kinds.includes(k));
  const { data, isLoading, isError } = usePredictions(allowed.length > 0);
  const { data: feedback } = usePredictionFeedback(allowed.length > 0);
  if (allowed.length === 0) return null;
  // AI-03: this month's accuracy, from the feedback recorded on the alerts.
  const thisMonth = feedback?.accuracy[0];
  const signals = (data?.signals ?? []).filter((s) => allowed.includes(s.kind)).slice(0, limit);

  return (
    <Card>
      <CardHeader
        title={t('ai.risks.title')}
        subtitle={t('ai.risks.subtitle')}
        icon={<SparklesIcon className="mt-0.5 size-4 text-accent" />}
      />
      <div className="px-4 pb-4">
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-40 rounded-lg" />
            ))}
          </div>
        ) : isError ? (
          <p className="text-sm text-danger">{t('ai.risks.loadFailed')}</p>
        ) : signals.length === 0 ? (
          <p className="text-sm text-fg-muted">{t('ai.risks.empty')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {signals.map((signal) => (
              <SignalCard key={signal.id} signal={signal} />
            ))}
          </div>
        )}
      </div>
      {thisMonth && (
        <p className="border-t border-line px-4 py-2 text-xs text-fg-muted">
          {thisMonth.accuracy === null
            ? t('ai.feedback.noAccuracy', { month: thisMonth.month, dismissed: thisMonth.dismissed })
            : t('ai.feedback.accuracy', {
                month: thisMonth.month,
                value: f.percent(thisMonth.accuracy, 1),
                confirmed: thisMonth.confirmed,
                judged: thisMonth.confirmed + thisMonth.falseAlarms,
                dismissed: thisMonth.dismissed
              })}
        </p>
      )}
      <p className="border-t border-line px-4 py-2 text-[11px] text-fg-subtle">{t('ai.risks.disclaimer')}</p>
    </Card>
  );
}
