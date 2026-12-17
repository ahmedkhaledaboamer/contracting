import { useTranslation } from 'react-i18next';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { Project } from '../../../types/operations';
import { systems } from '../../../config/systems';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import type { BoqDraft } from './variationBoq';

/** PRJ-07: the BOQ quantities a variation changes and the lines it adds. */
export function VariationBoqEditor({
  p,
  draft,
  onChange
}: {
  p: Project;
  draft: BoqDraft;
  onChange: (draft: BoqDraft) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { canSeeCost } = usePermission();
  const setLine = (at: number, patch: Partial<BoqDraft['added'][number]>) =>
    onChange({ ...draft, added: draft.added.map((l, i) => (i === at ? { ...l, ...patch } : l)) });
  return (
    <details className="rounded-lg border border-line p-3 text-[13px]">
      <summary className="cursor-pointer font-medium">{t('projects.variation.boqTitle')}</summary>
      <p className="mt-1 text-xs text-fg-subtle">{t('projects.variation.boqHint')}</p>
      <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto">
        {p.boqItems.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0">
              <span className="block truncate">{f.l(i.name)}</span>
              <span className="text-xs text-fg-subtle">
                <span className="font-mono">{i.model}</span> · {t('projects.variation.boqNow', { n: f.number(i.qty) })}
              </span>
            </span>
            <NumberInput
              className="w-24 shrink-0"
              aria-label={t('projects.variation.boqNew', { name: f.l(i.name) })}
              value={draft.qty[i.id] ?? String(i.qty)}
              onChange={(v) => onChange({ ...draft, qty: { ...draft.qty, [i.id]: v } })}
            />
          </li>
        ))}
      </ul>
      {draft.added.map((l, k) => (
        <div key={k} className="mt-2 grid gap-2 sm:grid-cols-12">
          <Input
            className="sm:col-span-3"
            aria-label={t('materials.col.name')}
            placeholder={t('materials.col.name')}
            value={l.name}
            onChange={(e) => setLine(k, { name: e.target.value })}
          />
          <Input
            className="sm:col-span-2"
            dir="ltr"
            aria-label={t('materials.col.model')}
            placeholder={t('materials.col.model')}
            value={l.model}
            onChange={(e) => setLine(k, { model: e.target.value })}
          />
          <Select
            className="sm:col-span-2"
            aria-label={t('materials.col.system')}
            value={l.system}
            onChange={(e) => setLine(k, { system: e.target.value as SystemId })}
          >
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {f.l(s.label)}
              </option>
            ))}
          </Select>
          <NumberInput
            className="sm:col-span-2"
            aria-label={t('svc.report.qty')}
            value={l.qty}
            onChange={(v) => setLine(k, { qty: v })}
          />
          {canSeeCost && (
            <AmountInput
              className="sm:col-span-2"
              aria-label={t('svc.quote.cost')}
              placeholder={t('svc.quote.cost')}
              value={l.unitCost}
              onChange={(v) => setLine(k, { unitCost: v })}
            />
          )}
          <Button
            size="iconSm"
            variant="ghost"
            type="button"
            aria-label={t('common.remove')}
            onClick={() => onChange({ ...draft, added: draft.added.filter((_, i) => i !== k) })}
          >
            <Trash2Icon />
          </Button>
        </div>
      ))}
      <Button
        className="mt-2"
        size="xs"
        type="button"
        icon={<PlusIcon />}
        onClick={() =>
          onChange({
            ...draft,
            added: [...draft.added, { system: p.systems[0] ?? 'finishes', name: '', model: '', qty: '1', unitCost: '' }]
          })
        }
      >
        {t('projects.variation.boqAdd')}
      </Button>
    </details>
  );
}
