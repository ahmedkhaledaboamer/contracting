import { useDroppable } from '@dnd-kit/core';
import { useTranslation } from 'react-i18next';
import type { Deal } from '../../../types/domain';
import type { StageDef } from '../../../config/pipelineStages';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { DraggableDeal } from './DealCard';

interface PipelineColumnProps {
  stage: StageDef;
  deals: Deal[];
  canEdit: boolean;
  /** Reopen action shown on lost deals. */
  onReopen?: (deal: Deal) => void;
  onOpen?: (deal: Deal) => void;
}

export function PipelineColumn({ stage, deals, canEdit, onReopen, onOpen }: PipelineColumnProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const total = deals.reduce((sum, d) => sum + d.value, 0);

  return (
    <section
      aria-label={f.l(stage.label)}
      className="flex w-[280px] shrink-0 flex-col rounded-xl border border-line bg-surface-2/40"
    >
      <header className="border-b border-line px-3 pb-2.5 pt-3">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ backgroundColor: stage.color }} aria-hidden />
          <h3 className="truncate text-[13px] font-semibold text-fg">{f.l(stage.label)}</h3>
          <span className="rounded-full bg-surface px-1.5 text-[11px] font-medium text-fg-subtle ring-1 ring-line tabular-nums">
            {f.number(deals.length)}
          </span>
          <span
            className="ms-auto text-[11px] font-medium text-fg-subtle tabular-nums"
            title={t('pipeline.probability')}
          >
            {f.percent(stage.probability)}
          </span>
        </div>
        <p className="mt-1 truncate text-xs text-fg-muted tabular-nums">
          {f.money(total, { compact: true })}
          {stage.probability > 0 && stage.probability < 100 && (
            <span className="text-fg-subtle">
              {' '}
              · {t('pipeline.weighted')} {f.money((total * stage.probability) / 100, { compact: true })}
            </span>
          )}
        </p>
      </header>
      <div
        ref={setNodeRef}
        className={cn(
          'min-h-[120px] flex-1 space-y-2 overflow-y-auto rounded-b-xl p-2 transition-colors duration-150',
          isOver && 'bg-primary-soft/60 ring-2 ring-inset ring-accent/30'
        )}
      >
        {deals.map((d) => (
          <DraggableDeal key={d.id} deal={d} disabled={!canEdit} onReopen={onReopen} onOpen={onOpen} />
        ))}
        {deals.length === 0 && (
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-line text-xs text-fg-subtle">
            {t('pipeline.dropHere')}
          </div>
        )}
      </div>
    </section>
  );
}
