import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Deal, DealStage } from '../../../types/domain';
import { usePipelineStages } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import { useMoveDeal } from '../api';
import { PipelineColumn } from './PipelineColumn';
import { DealCard } from './DealCard';
import { DealDetails } from './DealDetails';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { LostReasonDialog } from './LostReasonDialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { salesRepository } from '../repository';
import { reasonSchema } from '../schemas';

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

const dealId = (d: Deal) => d.id;
const dealKeys = (d: Deal) => [d.code];

export function PipelineBoard({
  deals,
  allDeals,
  canEdit
}: {
  deals: Deal[];
  /** Every deal the role may see, so `?open=<id>` finds a deal the board filters hide. */
  allDeals: Deal[] | undefined;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const moveDeal = useMoveDeal();
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null);
  const [pendingLost, setPendingLost] = useState<Deal | null>(null);
  const [reopening, setReopening] = useState<Deal | null>(null);
  const reopen = useCommand(salesRepository.reopenDeal);
  const details = useOpenRecord(allDeals, dealId, { keys: dealKeys });
  // Order, names, colours and probabilities come from Settings › Fixed lists. An inactive stage keeps its column
  // only while deals are still in it, and takes no new ones.
  const stages = usePipelineStages();
  const stageById = Object.fromEntries(stages.map((s) => [s.id, s])) as Record<DealStage, (typeof stages)[number]>;
  const columns = stages.filter((s) => s.active || deals.some((d) => d.stage === s.id));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On a touch screen a swipe scrolls the board; a deal is picked up only after a short press and hold.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor)
  );

  const move = (deal: Deal, stage: DealStage, lostReason?: string) => {
    moveDeal.mutate(
      { id: deal.id, stage, lostReason },
      {
        onSuccess: ({ project }) => {
          if (stage === 'handover') {
            toast.success(t('pipeline.handoverToast', { code: project?.code ?? '' }), {
              description: t('pipeline.handoverBody'),
              action: { label: t('pipeline.openWorkflow'), onClick: () => navigate({ to: '/workflow' }) }
            });
          } else if (stage === 'won') {
            toast.success(t('pipeline.wonToast', { code: deal.code }), { description: t('pipeline.wonBody') });
          } else {
            toast.success(t('pipeline.movedToast', { stage: f.l(stageById[stage].label) }));
          }
        },
        onError: (error) => toast.error(errorText(t, error, 'pipeline.moveFailed'))
      }
    );
  };

  const onDragStart = (e: DragStartEvent) => {
    setActiveDeal((e.active.data.current as { deal: Deal } | undefined)?.deal ?? null);
  };

  const onDragEnd = (e: DragEndEvent) => {
    setActiveDeal(null);
    const deal = (e.active.data.current as { deal: Deal } | undefined)?.deal;
    const target = e.over?.id as DealStage | undefined;
    if (!deal || !target || target === deal.stage) return;
    if (stageById[target] && !stageById[target].active) {
      toast.error(t('settings.lists.inactiveStage', { stage: f.l(stageById[target].label) }));
      return;
    }
    if (target === 'lost') {
      setPendingLost(deal);
      return;
    }
    move(deal, target);
  };

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveDeal(null)}
      >
        <div className="flex h-full gap-3 overflow-x-auto px-4 pb-4 sm:px-6 lg:px-8">
          {columns.map((stage) => (
            <PipelineColumn
              key={stage.id}
              stage={stage}
              deals={deals.filter((d) => d.stage === stage.id)}
              canEdit={canEdit}
              onReopen={setReopening}
              onOpen={details.open}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }}>
          {activeDeal ? (
            <div className="w-[264px]">
              <DealCard deal={activeDeal} overlay />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {details.record && (
        <DealDetails
          deal={details.record}
          onClose={details.close}
          onReopen={canEdit ? setReopening : undefined}
          onRequestLost={canEdit ? setPendingLost : undefined}
        />
      )}
      {/* Dropping on Lost opens the Lost request: the deal stays where it is until the Sales Manager decides. */}
      <LostReasonDialog deal={pendingLost} onClose={() => setPendingLost(null)} />
      <FormDialog
        key={`reopen-${reopening?.id ?? 'none'}`}
        schema={reasonSchema}
        serverError={reopen.error}
        open={reopening !== null}
        onClose={() => setReopening(null)}
        title={t('pipeline.reopen.title')}
        description={reopening ? `${reopening.code} · ${f.l(reopening.title)}` : undefined}
        submitLabel={t('pipeline.reopen.action')}
        busy={reopen.isPending}
        fields={[
          {
            name: 'reason',
            label: t('pipeline.reopen.reason'),
            type: 'textarea',
            required: true,
            hint: t('pipeline.reopen.hint')
          }
        ]}
        onSubmit={(v) =>
          reopening &&
          reopen.mutate(
            { id: reopening.id, reason: v.reason },
            {
              onSuccess: (deal) => {
                toast.success(t('pipeline.reopen.done', { stage: f.l(stageById[deal.stage].label) }));
                setReopening(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </>
  );
}
