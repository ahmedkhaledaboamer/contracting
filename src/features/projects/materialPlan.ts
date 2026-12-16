import type { MaterialRequest, Project, ProjectPhase } from '../../types/operations';
import type { BoqItem } from '../../types/domain';
import { boqRemaining } from '../procurement/boqCover';

const DAY = 86_400_000;
export const DEFAULT_LEAD_DAYS = 14;
/** Days kept between the delivery and the start of the phase. */
const BUFFER_DAYS = 3;

export interface MaterialPlanRow {
  item: BoqItem;
  phase: ProjectPhase;
  leadDays: number;
  requested: number;
  remaining: number;
  neededBy: string;
  orderBy: string;
  state: 'covered' | 'late' | 'soon' | 'planned';
}

/** PRJ-04: for each BOQ item, what is still to be requested and the day to order it so it is there for its phase. */
export function materialPlanRows(
  p: Pick<Project, 'id' | 'boqItems' | 'phases' | 'materialPlan'>,
  requests: MaterialRequest[],
  now: number
): MaterialPlanRow[] {
  const standard = p.phases.find((x) => x.materials) ?? p.phases[2] ?? p.phases[0];
  if (!standard) return [];
  const left = boqRemaining(p, requests);
  // Requests name the model, so the same model on two lines fills the first line first.
  const asked = new Map<string, number>();
  p.boqItems.forEach((i) => {
    const key = i.model.toLowerCase();
    asked.set(key, (asked.get(key) ?? 0) + i.qty);
  });
  asked.forEach((qty, key) => asked.set(key, Math.max(0, qty - (left.get(key) ?? 0))));
  return p.boqItems.map((item) => {
    const key = item.model.toLowerCase();
    const requested = Math.min(item.qty, asked.get(key) ?? 0);
    asked.set(key, (asked.get(key) ?? 0) - requested);
    const plan = p.materialPlan?.[item.id];
    const phase = p.phases.find((x) => x.id === plan?.phaseId) ?? standard;
    const leadDays = plan?.leadDays ?? DEFAULT_LEAD_DAYS;
    const order = new Date(phase.start).getTime() - (leadDays + BUFFER_DAYS) * DAY;
    const remaining = item.qty - requested;
    return {
      item,
      phase,
      leadDays,
      requested,
      remaining,
      neededBy: phase.start,
      orderBy: new Date(order).toISOString(),
      state: remaining === 0 ? 'covered' : order < now ? 'late' : order < now + 7 * DAY ? 'soon' : 'planned'
    };
  });
}
