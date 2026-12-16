import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BotIcon, MessageCircleQuestionIcon } from 'lucide-react';
import { usePermission } from '../../../hooks/usePermission';
import { canUseAssistant } from '../permissions';

/**
 * Management dashboard entry to the read-only AI assistant, with an "Ask why" shortcut per delayed project that
 * opens the assistant with the question filled in.
 */
export function AskAiCard({ delayedCodes }: { delayedCodes: string[] }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  if (!canUseAssistant(role)) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3">
      <Link
        to="/insights/assistant"
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-fg hover:opacity-90"
      >
        <BotIcon className="size-4" />
        {t('ai.assistant.askAi')}
      </Link>
      <span className="text-xs text-fg-subtle">{t('ai.assistant.askAiHint')}</span>
      {delayedCodes.slice(0, 3).map((code) => (
        <Link
          key={code}
          to="/insights/assistant"
          search={{ q: t('ai.assistant.askWhyQuestion', { code }) }}
          className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs hover:border-accent hover:text-accent"
        >
          <MessageCircleQuestionIcon className="size-3.5" />
          {t('ai.assistant.askWhy')}
          <span className="font-mono">{code}</span>
        </Link>
      ))}
    </div>
  );
}
