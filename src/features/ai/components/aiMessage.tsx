import { Link } from '@tanstack/react-router';
import { ExternalLinkIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AiSource } from '../types';

/** Splits a record link into the router path and its search params. */
function linkOf(href: string) {
  const [to, query = ''] = href.split('?');
  return { to, search: Object.fromEntries(new URLSearchParams(query)) };
}

/** A link to the record an AI answer or signal is based on. */
export function AiSourceLink({ source }: { source: AiSource }) {
  const { t } = useTranslation();
  const { to, search } = linkOf(source.href);
  return (
    <Link
      to={to}
      search={search}
      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-xs hover:border-accent hover:text-accent"
    >
      <span className="text-fg-subtle">{t(`ai.assistant.sourceKinds.${source.kind}`)}</span>
      {source.label && <span className="font-mono">{source.label}</span>}
      <ExternalLinkIcon className="size-3" />
    </Link>
  );
}
