import type { SystemId } from '../../../types/domain';
import type { Variation } from '../../../types/operations';
import type { VariationBoqInput } from '../../operations/engine';

export interface BoqDraft {
  /** New quantity by BOQ line id, as typed; a line left out does not change. */
  qty: Record<string, string>;
  added: { system: SystemId; name: string; model: string; qty: string; unitCost: string }[];
}

export const emptyBoqDraft: BoqDraft = { qty: {}, added: [] };

export function boqDraftOf(variation: Variation): BoqDraft {
  const lines = variation.boqLines ?? [];
  return {
    qty: Object.fromEntries(lines.flatMap((l) => (l.boqItemId ? [[l.boqItemId, String(l.qty)]] : []))),
    added: lines
      .filter((l) => !l.boqItemId)
      .map((l) => ({
        system: l.system ?? 'finishes',
        name: l.name.en,
        model: l.model,
        qty: String(l.qty),
        unitCost: l.unitCost ? String(l.unitCost) : ''
      }))
  };
}

/** What is sent: the lines whose quantity changed, and the new ones. */
export function boqInput(draft: BoqDraft, items: { id: string; qty: number }[]): VariationBoqInput[] | undefined {
  const lines: VariationBoqInput[] = [
    ...items
      .filter((i) => draft.qty[i.id] !== undefined && draft.qty[i.id] !== '' && Number(draft.qty[i.id]) !== i.qty)
      .map((i) => ({ boqItemId: i.id, qty: Number(draft.qty[i.id]) })),
    ...draft.added
      .filter((l) => l.name.trim() || l.model.trim())
      .map((l) => ({
        system: l.system,
        name: l.name.trim(),
        model: l.model.trim(),
        qty: Number(l.qty) || 0,
        ...(Number(l.unitCost) > 0 ? { unitCost: Number(l.unitCost) } : {})
      }))
  ];
  return lines.length ? lines : undefined;
}
