import { useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent
} from '@dnd-kit/core';
import { useFormat } from '../../lib/format';
import { cn } from '../../lib/cn';

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

interface KanbanProps<T, C extends string> {
  columns: { id: C; label: string }[];
  items: T[];
  getId: (item: T) => string;
  getColumn: (item: T) => C;
  renderCard: (item: T) => ReactNode;
  onMove: (item: T, column: C) => void;
  canMove: boolean;
}

function Column({ id, label, count, children }: { id: string; label: string; count: number; children: ReactNode }) {
  const f = useFormat();
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      data-column={id}
      className={cn(
        'flex w-[280px] shrink-0 snap-start flex-col rounded-xl border border-line bg-surface-2/40 transition-colors',
        isOver && 'border-accent/40 bg-primary-soft/40'
      )}
    >
      <header className="flex items-center justify-between px-3 py-2.5">
        <h3 className="text-[13px] font-semibold">{label}</h3>
        <span className="rounded-full bg-surface px-1.5 text-[11px] font-medium tabular-nums text-fg-subtle ring-1 ring-line">
          {f.number(count)}
        </span>
      </header>
      <div className="flex min-h-24 flex-1 flex-col gap-2 p-2 pt-0">{children}</div>
    </section>
  );
}

function Card({ id, disabled, children }: { id: string; disabled: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, disabled });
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
      {children}
    </div>
  );
}

/** Drag-and-drop board used by the project and technician views. */
export function KanbanBoard<T, C extends string>({
  columns,
  items,
  getId,
  getColumn,
  renderCard,
  onMove,
  canMove
}: KanbanProps<T, C>) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On a touch screen a swipe scrolls the board; a card is picked up only after a short press and hold.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor)
  );
  const [active, setActive] = useState<T | null>(null);

  const end = (e: DragEndEvent) => {
    setActive(null);
    const item = items.find((i) => getId(i) === e.active.id);
    const target = e.over?.id as C | undefined;
    if (item && target && target !== getColumn(item)) onMove(item, target);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => setActive(items.find((i) => getId(i) === e.active.id) ?? null)}
      onDragEnd={end}
      onDragCancel={() => setActive(null)}
    >
      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto pb-3">
        {columns.map((c) => {
          const list = items.filter((i) => getColumn(i) === c.id);
          return (
            <Column key={c.id} id={c.id} label={c.label} count={list.length}>
              {list.map((i) => (
                <Card key={getId(i)} id={getId(i)} disabled={!canMove}>
                  {renderCard(i)}
                </Card>
              ))}
            </Column>
          );
        })}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }}>
        {active ? <div className="w-[264px] rotate-[1.5deg]">{renderCard(active)}</div> : null}
      </DragOverlay>
    </DndContext>
  );
}
