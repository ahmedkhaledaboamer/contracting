import { useState } from 'react';
import { CheckIcon, EyeOffIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { useEmployeeName } from '../../../hooks/useLookups';
import { aiRepository } from '../repository';
import type { PredictionFeedback, PredictionOutcome } from '../types';

/**
 * AI-03 / AI-06: under each alert, whoever sees it records what happened — the risk was real, it was a false alarm,
 * or it is dismissed with a reason. Feedback measures the alerts; it changes no business record.
 */
export function PredictionFeedbackBar({ signalId, feedback }: { signalId: string; feedback?: PredictionFeedback }) {
  const { t } = useTranslation();
  const f = useFormat();
  const name = useEmployeeName();
  const record = useCommand(aiRepository.recordPredictionFeedback);
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState('');
  const send = (outcome: PredictionOutcome) =>
    record.mutate(
      { signalId, outcome, ...(outcome === 'dismissed' ? { reason } : {}) },
      { onSuccess: () => setDismissing(false) }
    );

  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-2">
      {feedback && (
        <p className="text-[11px] text-fg-subtle">
          {t(`ai.feedback.recorded.${feedback.outcome}`, {
            name: name(feedback.by, f.l),
            date: f.date(feedback.at)
          })}
        </p>
      )}
      {dismissing ? (
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            send('dismissed');
          }}
        >
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('ai.feedback.reasonPlaceholder')}
            aria-label={t('ai.feedback.reason')}
            maxLength={500}
          />
          <div className="flex gap-1.5">
            <Button type="submit" size="xs" variant="primary" loading={record.isPending} disabled={!reason.trim()}>
              {t('ai.feedback.dismiss')}
            </Button>
            <Button type="button" size="xs" variant="ghost" onClick={() => setDismissing(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="xs"
            variant={feedback?.outcome === 'confirmed' ? 'soft' : 'outline'}
            onClick={() => send('confirmed')}
            disabled={record.isPending}
          >
            <CheckIcon className="size-3.5" />
            {t('ai.feedback.confirmed')}
          </Button>
          <Button
            size="xs"
            variant={feedback?.outcome === 'falseAlarm' ? 'soft' : 'outline'}
            onClick={() => send('falseAlarm')}
            disabled={record.isPending}
          >
            <XIcon className="size-3.5" />
            {t('ai.feedback.falseAlarm')}
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setDismissing(true)} disabled={record.isPending}>
            <EyeOffIcon className="size-3.5" />
            {t('ai.feedback.dismiss')}
          </Button>
        </div>
      )}
      {record.isError && <p className="text-[11px] text-danger">{errorText(t, record.error)}</p>}
    </div>
  );
}
