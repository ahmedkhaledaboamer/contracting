import { useDraggable } from '@dnd-kit/core';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Building2Icon, ClockIcon, MegaphoneIcon, RotateCcwIcon } from 'lucide-react';
import type { Deal } from '../../../types/domain';

import { systemById } from '../../../config/systems';
import { useFixedList } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import { Avatar } from '../../../components/ui/Avatar';
import { cn } from '../../../lib/cn';
import { defaultLeadScoring } from '../../../config/settingsDefaults';
import { useCampaignById, useClientById, useEmployeeById, useSettings } from '../../../hooks/useLookups';

export function DealCard({
  deal,
  overlay,
  onReopen,
  onOpen
}: {
  deal: Deal;
  overlay?: boolean;
  onReopen?: (deal: Deal) => void;
  /** Opens the deal details; clicking the card (not dragging it) does the same. */
  onOpen?: (deal: Deal) => void;
}) {
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const campaignById = useCampaignById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const client = clientById(deal.clientId);
  const owner = employeeById(deal.ownerId);
  const campaign = campaignById(deal.campaignId);
  const lostReasons = useFixedList('lossReasons');
  const reason = lostReasons.find((r) => r.id === deal.lostReason);
  const scoring = useSettings().leadScoring ?? defaultLeadScoring;
  const scoreTone =
    deal.score >= scoring.hot
      ? 'text-success bg-success-soft'
      : deal.score >= scoring.warm
        ? 'text-warning bg-warning-soft'
        : 'text-fg-subtle bg-surface-2';

  return (
    // The card opens on click; keyboard users open it with the code button.
    <article
      role="presentation"
      onClick={onOpen && !overlay ? () => onOpen(deal) : undefined}
      className={cn(
        onOpen && !overlay && 'cursor-pointer',
        'group rounded-lg border border-line bg-surface p-3 shadow-card transition-[box-shadow,border-color,transform] duration-150 hover:border-line-strong',
        overlay && 'rotate-[1.5deg] cursor-grabbing shadow-pop ring-2 ring-accent/30'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        {onOpen && !overlay ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(deal);
            }}
            aria-label={t('recSales.openRecord', { code: deal.code })}
            className="font-mono text-[10.5px] text-fg-subtle hover:text-accent hover:underline"
          >
            {deal.code}
          </button>
        ) : (
          <span className="font-mono text-[10.5px] text-fg-subtle">{deal.code}</span>
        )}
        <span
          className={cn('rounded px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums', scoreTone)}
          title={t('pipeline.score')}
        >
          {f.number(deal.score)}
        </span>
      </div>
      <h4 className="mt-1.5 text-[13px] font-medium leading-snug text-fg">{f.l(deal.title)}</h4>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          void navigate({ to: '/clients/$clientId', params: { clientId: client?.id } });
        }}
        className="mt-1 flex max-w-full items-center gap-1.5 text-xs text-fg-muted hover:text-accent"
      >
        <Building2Icon className="size-3 shrink-0" />
        <span className="truncate">{f.l(client?.name)}</span>
      </button>
      <div className="mt-2.5 flex items-center gap-1" aria-label={t('pipeline.systems')}>
        {deal.systems.slice(0, 4).map((s) => {
          const def = systemById[s];
          const Icon = def.icon;
          return (
            <span
              key={s}
              title={f.l(def.label)}
              className="flex size-5 items-center justify-center rounded"
              style={{ backgroundColor: `${def.color}1f`, color: def.color }}
            >
              <Icon className="size-3" />
            </span>
          );
        })}
        <span
          className="ms-auto inline-flex items-center gap-1 truncate text-[11px] text-fg-subtle"
          title={f.l(campaign?.name)}
        >
          <MegaphoneIcon className="size-3 shrink-0" />
          <span className="max-w-[110px] truncate">{f.l(campaign?.name)}</span>
        </span>
      </div>
      {reason && (
        <p className="mt-2 rounded-md bg-danger-soft px-2 py-1 text-[11px] font-medium text-danger">
          {t('pipeline.lostReason')}: {f.l(reason.label)}
        </p>
      )}
      {deal.lostRequests?.[(deal.lostRequests?.length ?? 0) - 1]?.status === 'pending' && (
        // Still in its stage: the Sales Manager has not decided on the Lost request yet.
        <p className="mt-2 rounded-md bg-warning-soft px-2 py-1 text-[11px] font-medium text-warning">
          {t('pipeline.lost.pendingBadge')}
        </p>
      )}
      {deal.stage === 'lost' && onReopen && !overlay && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onReopen(deal);
          }}
          className="mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/10"
        >
          <RotateCcwIcon className="size-3" />
          {t('pipeline.reopen.action')}
        </button>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">
        <span className="text-[13px] font-semibold text-fg tabular-nums">{f.money(deal.value, { compact: true })}</span>
        <span className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 text-[11px] text-fg-subtle tabular-nums"
            title={t('pipeline.daysInStage')}
          >
            <ClockIcon className="size-3" />
            {t('pipeline.days', { count: deal.daysInStage, n: f.number(deal.daysInStage) })}
          </span>
          <Avatar name={f.l(owner?.name)} seed={owner?.id} size="xs" />
        </span>
      </div>
    </article>
  );
}

export function DraggableDeal({
  deal,
  disabled,
  onReopen,
  onOpen
}: {
  deal: Deal;
  disabled: boolean;
  onReopen?: (deal: Deal) => void;
  onOpen?: (deal: Deal) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: deal.id, data: { deal }, disabled });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={cn(
        'touch-manipulation rounded-lg outline-none',
        !disabled && 'cursor-grab',
        isDragging && 'opacity-30'
      )}
    >
      <DealCard deal={deal} onReopen={disabled ? undefined : onReopen} onOpen={onOpen} />
    </div>
  );
}
