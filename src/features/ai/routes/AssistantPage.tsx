import { useRef, useState, type FormEvent } from 'react';
import { useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BotIcon, EyeIcon, SendIcon, SparklesIcon, Trash2Icon, UserIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Textarea } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useMutation } from '@tanstack/react-query';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useAppSelector } from '../../../store';
import { exampleQuestions } from '../assistant/examples';
import { usePermission } from '../../../hooks/usePermission';
import { aiProvider } from '..';
import type { AssistantAnswer } from '../types';
import { AiSourceLink } from '../components/aiMessage';
import { useAiMessage } from '../components/useAiMessage';

interface Turn {
  id: number;
  question: string;
  answer?: AssistantAnswer;
  failed?: boolean;
}

function AnswerView({ answer, onExample }: { answer: AssistantAnswer; onExample: (q: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const render = useAiMessage();
  const tone = answer.status === 'answered' ? 'success' : answer.status === 'restricted' ? 'danger' : 'warning';
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed">{render(answer.summary)}</p>
      {answer.facts.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">{t('ai.assistant.facts')}</p>
          <ul className="mt-1.5 list-disc space-y-1 ps-5 text-[13px] text-fg-muted">
            {answer.facts.map((fact, i) => (
              <li key={`${fact.key}-${i}`}>{render(fact)}</li>
            ))}
          </ul>
        </div>
      )}
      {answer.financialHidden && <p className="text-xs text-warning">{t('ai.assistant.financialHidden')}</p>}
      {answer.sources.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">
            {t('ai.assistant.sources')}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {answer.sources.map((source) => (
              <AiSourceLink key={`${source.kind}-${source.id}`} source={source} />
            ))}
          </div>
        </div>
      )}
      {answer.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {answer.suggestions.map((key) => (
            <Button key={key} size="xs" variant="soft" onClick={() => onExample(t(key))}>
              {t(key)}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-[11px] text-fg-subtle">
        <Badge tone={tone}>
          {t('ai.assistant.confidence', { value: f.number(Math.round(answer.confidence * 100)) })}
        </Badge>
        <span>{t('ai.assistant.basedOn', { text: render(answer.basedOn) })}</span>
      </div>
    </div>
  );
}

/**
 * The CEO / GM assistant. It only asks questions: no action on this page changes a record, and the answers link to
 * the records where the manager can act. The conversation lives in this component and is gone on reload.
 */
export function AssistantPage() {
  const { t } = useTranslation();
  const search = useSearch({ strict: false }) as { q?: string; project?: string };
  const language = useAppSelector((s) => s.ui.language);
  const [question, setQuestion] = useState(search.q ?? '');
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(1);
  const { role } = usePermission();
  // Read-only question: nothing is cached or invalidated, the conversation is this component's state.
  const ask = useMutation({
    mutationFn: (text: string) =>
      aiProvider.askAssistant(text, { role, locale: language === 'ar' ? 'ar' : 'en', projectId: search.project })
  });

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || ask.isPending) return;
    const id = nextId.current++;
    setTurns((list) => [...list, { id, question: trimmed }]);
    setQuestion('');
    try {
      const answer = await ask.mutateAsync(trimmed);
      setTurns((list) => list.map((turn) => (turn.id === id ? { ...turn, answer } : turn)));
    } catch {
      setTurns((list) => list.map((turn) => (turn.id === id ? { ...turn, failed: true } : turn)));
    }
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(question);
  };

  return (
    <div className={page}>
      <PageHeader
        title={t('ai.assistant.title')}
        description={t('ai.assistant.subtitle')}
        actions={
          turns.length > 0 && (
            <Button size="sm" variant="ghost" icon={<Trash2Icon />} onClick={() => setTurns([])}>
              {t('ai.assistant.clear')}
            </Button>
          )
        }
      />

      <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info-soft px-3 py-2 text-sm text-info">
        <EyeIcon className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-semibold">{t('ai.assistant.readOnly')}</p>
          <p className="text-xs opacity-90">{t('ai.assistant.readOnlyHint')}</p>
        </div>
      </div>

      <Card className="p-4">
        {turns.length === 0 ? (
          <div className="py-6 text-center">
            <SparklesIcon className="mx-auto size-6 text-accent" />
            <p className="mt-2 font-semibold">{t('ai.assistant.emptyTitle')}</p>
            <p className="mx-auto mt-1 max-w-xl text-sm text-fg-muted">{t('ai.assistant.emptyBody')}</p>
          </div>
        ) : (
          <ol className="space-y-4" aria-live="polite">
            {turns.map((turn) => (
              <li key={turn.id} className="space-y-2">
                <div className="flex items-start gap-2">
                  <UserIcon className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-label={t('ai.assistant.you')} />
                  <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{turn.question}</p>
                </div>
                <div className="flex items-start gap-2">
                  <BotIcon className="mt-0.5 size-4 shrink-0 text-accent" aria-label={t('ai.assistant.assistant')} />
                  <div className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2">
                    {turn.answer ? (
                      <AnswerView answer={turn.answer} onExample={(q) => void submit(q)} />
                    ) : turn.failed ? (
                      <p className="text-sm text-danger">{t('ai.assistant.error')}</p>
                    ) : (
                      <p className="text-sm text-fg-subtle">{t('ai.assistant.asking')}</p>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <form onSubmit={onSubmit} className="space-y-2">
        <Textarea
          value={question}
          rows={2}
          maxLength={500}
          placeholder={t('ai.assistant.placeholder')}
          aria-label={t('ai.assistant.placeholder')}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void submit(question);
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-fg-subtle">{t('ai.assistant.examplesTitle')}</span>
            {exampleQuestions.map((key) => (
              <Button key={key} type="button" size="xs" variant="soft" onClick={() => void submit(t(key))}>
                {t(key)}
              </Button>
            ))}
          </div>
          <Button
            type="submit"
            variant="primary"
            icon={<SendIcon />}
            loading={ask.isPending}
            disabled={!question.trim()}
            disabledReason={!question.trim() ? t('ai.assistant.emptyQuestion') : undefined}
          >
            {t('ai.assistant.ask')}
          </Button>
        </div>
      </form>
    </div>
  );
}
