import { useTranslation } from 'react-i18next';
import { useFormat } from '../../../lib/format';
import type { AssistantMessage, AssistantParam } from '../types';

/** Renders an AI message in the UI language: the engines send keys and raw values, never prose. */
export function useAiMessage() {
  const { t } = useTranslation();
  const f = useFormat();
  const value = (v: AssistantParam): string => {
    if (typeof v === 'number') return f.number(v);
    if (typeof v === 'string') return v;
    if ('money' in v) return f.money(v.money);
    if ('text' in v) return f.l(v.text);
    if ('date' in v) return f.date(v.date);
    return t(v.label);
  };
  return (m: AssistantMessage) =>
    t(m.key, Object.fromEntries(Object.entries(m.params ?? {}).map(([k, v]) => [k, value(v)])));
}
