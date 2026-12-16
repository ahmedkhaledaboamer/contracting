import type { InventoryItem, TrackingMode } from '../../types/operations';
import { stockLots, stockSerials } from '../../data/procurement';
import { isBatched, trackingOf } from './itemRules';

export { TRACKING_MODES, isBatched, trackingFields, trackingFromInput, trackingOf } from './itemRules';

/*
 * STR-04: the tracking rule of a store item against its records (the API's Procurement/Support/Tracking.php); the
 * rule itself is in itemRules.ts.
 */

/**
 * An item stops tracking serials only when no serial of it is in a store, on its way or in quarantine; it stops
 * tracking batches only when no lot of it holds stock (batch and batch with expiry swap freely).
 */
export function assertTrackingChange(item: InventoryItem, next: TrackingMode) {
  const now = trackingOf(item);
  if (now === next) return;
  const serialsLeft =
    now === 'serial' &&
    stockSerials.some((s) => s.itemId === item.id && ['held', 'inStock', 'inTransit'].includes(s.status));
  const lotsLeft = isBatched(now) && !isBatched(next) && stockLots.some((l) => l.itemId === item.id && l.qty > 0);
  if (serialsLeft || lotsLeft) throw new Error('opsForms.item.err.trackingInUse');
}
