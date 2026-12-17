import type { DeptId } from '../../types/domain';
import { Avatar } from './Avatar';
import { DeptBadge } from './DeptTag';
import { useFormat } from '../../lib/format';

export interface TimelineItem {
  id: string;
  actor: string;
  actorId: string;
  action: string;
  target?: string;
  time: string;
  dept?: DeptId;
}

export function Timeline({ items }: { items: TimelineItem[] }) {
  const f = useFormat();
  return (
    <ol className="relative space-y-5 before:absolute before:inset-y-2 before:start-[15px] before:w-px before:bg-line">
      {items.map((item) => (
        <li key={item.id} className="relative flex gap-3">
          <Avatar name={item.actor} seed={item.actorId} size="md" className="relative z-10" />
          <div className="min-w-0 pt-0.5">
            <p className="text-[13px] leading-5 text-fg-muted">
              <span className="font-medium text-fg">{item.actor}</span> {item.action}{' '}
              {item.target && (
                <span className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[11px] text-fg">{item.target}</span>
              )}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs text-fg-subtle">
              <time dateTime={item.time}>{f.relative(item.time)}</time>
              {item.dept && <DeptBadge dept={item.dept} />}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
