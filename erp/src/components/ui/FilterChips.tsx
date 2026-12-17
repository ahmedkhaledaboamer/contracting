import { FilterIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface FilterChip {
  key: string;
  /** What is filtered, such as "Status". */
  label: string;
  /** The value, such as "Overdue". */
  value: string;
}

/** "Filtered by …" row for filters that came with a drill-down link; each chip removes its filter. */
export function FilterChips({
  chips,
  onRemove,
  onClear
}: {
  chips: FilterChip[];
  onRemove: (key: string) => void;
  onClear?: () => void;
}) {
  const { t } = useTranslation();
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label={t('drill.filteredBy')}>
      <span className="inline-flex items-center gap-1 text-fg-subtle">
        <FilterIcon className="size-3.5" />
        {t('drill.filteredBy')}
      </span>
      {chips.map((c) => (
        <span
          key={c.key}
          className="inline-flex items-center gap-1 rounded-md bg-primary-soft py-0.5 pe-1 ps-2 font-medium text-accent ring-1 ring-inset ring-accent/20"
        >
          {c.label}: {c.value}
          <button
            type="button"
            onClick={() => onRemove(c.key)}
            aria-label={t('drill.remove', { filter: `${c.label}: ${c.value}` })}
            className="rounded p-0.5 hover:bg-accent/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <XIcon className="size-3" />
          </button>
        </span>
      ))}
      {onClear && chips.length > 1 && (
        <button type="button" onClick={onClear} className="text-fg-subtle hover:text-fg hover:underline">
          {t('drill.clearAll')}
        </button>
      )}
    </div>
  );
}
