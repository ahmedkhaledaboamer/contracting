import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, SearchIcon, SearchXIcon } from 'lucide-react';
import type { CatalogProduct, SystemId } from '../../../types/domain';

import { systems, systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Dialog } from '../../../components/ui/Dialog';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { cn } from '../../../lib/cn';
import { useOnChange } from '../../../hooks/useOnChange';
import { useCatalogList } from '../../../hooks/useLookups';

interface CatalogDialogProps {
  open: boolean;
  initialSystem: SystemId | 'all';
  onClose: () => void;
  onPick: (p: CatalogProduct) => void;
}

export function CatalogDialog({ open, initialSystem, onClose, onPick }: CatalogDialogProps) {
  const catalog = useCatalogList();
  const { t } = useTranslation();
  const f = useFormat();
  const [query, setQuery] = useState('');
  const [system, setSystem] = useState<SystemId | 'all'>(initialSystem);

  useOnChange(open ? initialSystem : null, (next) => {
    if (next) {
      setSystem(next);
      setQuery('');
    }
  });

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter(
      (p) =>
        (system === 'all' || p.system === system) &&
        (!q || [p.name.en, p.name.ar, p.brand, p.model].some((v) => v.toLowerCase().includes(q)))
    );
  }, [query, system, catalog]);

  return (
    <Dialog open={open} onClose={onClose} size="lg" title={t('boq.catalogTitle')} description={t('boq.catalogSub')}>
      <div className="space-y-3">
        <Input
          icon={<SearchIcon />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('boq.catalogSearch')}
          aria-label={t('boq.catalogSearch')}
        />
        <div className="flex flex-wrap gap-1.5">
          {(['all', ...systems.map((s) => s.id)] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={system === id}
              onClick={() => setSystem(id)}
              className={cn(
                'rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                system === id
                  ? 'border-accent/40 bg-primary-soft text-accent'
                  : 'border-line text-fg-muted hover:bg-surface-2'
              )}
            >
              {id === 'all' ? t('common.all') : f.l(systemById[id].label)}
            </button>
          ))}
        </div>
        <ul className="max-h-[360px] divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {results.length === 0 && <EmptyState icon={SearchXIcon} title={t('table.noResults')} className="py-8" />}
          {results.map((p) => {
            const def = systemById[p.system];
            const Icon = def.icon;
            return (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                <span
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: `${def.color}1a`, color: def.color }}
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{f.l(p.name)}</p>
                  <p className="truncate text-xs text-fg-subtle">
                    {p.brand} ·{' '}
                    <span className="font-mono" dir="ltr">
                      {p.model}
                    </span>
                  </p>
                </div>
                <span className="text-[13px] tabular-nums text-fg-muted">{f.money(p.unitCost)}</span>
                <Button
                  size="xs"
                  variant="soft"
                  icon={<PlusIcon />}
                  onClick={() => {
                    onPick(p);
                    toast.success(t('boq.added', { name: f.l(p.name) }));
                  }}
                >
                  {t('common.add')}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
