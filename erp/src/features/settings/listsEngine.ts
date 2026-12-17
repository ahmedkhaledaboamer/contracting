import type { L } from '../../types/domain';
import type { ListItem, ListItemChanges } from '../../types/settings';

/**
 * Rules for Settings › Fixed lists, as pure functions over one list. Errors are i18n keys under
 * `settings.lists.err`, so the mock API and the screen show the same reason.
 */

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A new id from the English name, unique in the list. */
export function itemIdFor(label: L, items: ListItem[]): string {
  const base =
    label.en
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''))
      .replace(/^[^a-z]+/, '') || 'item';
  let id = base;
  for (let n = 2; items.some((i) => i.id === id); n++) id = `${base}${n}`;
  return id;
}

export function addItem(
  items: ListItem[],
  input: { label: L; color?: string },
  { extensible }: { extensible: boolean }
): ListItem[] {
  if (!extensible) throw new Error('settings.lists.err.fixed');
  const en = input.label.en.trim();
  const ar = input.label.ar.trim() || en;
  if (!en) throw new Error('settings.lists.err.nameRequired');
  if (items.some((i) => sameLabel(i.label.en, en) || sameLabel(i.label.ar, ar)))
    throw new Error('settings.lists.err.duplicate');
  const label = { en, ar };
  const created: ListItem = { id: itemIdFor(label, items), label, active: true, color: input.color };
  return [...items, created];
}

export function updateItem(items: ListItem[], id: string, changes: ListItemChanges): ListItem[] {
  const current = items.find((i) => i.id === id);
  if (!current) throw new Error('settings.lists.err.notFound');
  if (changes.active === false && current.required) throw new Error('settings.lists.err.required');
  if (current.builtIn && changes.kind !== undefined && changes.kind !== current.kind)
    throw new Error('settings.lists.err.builtInKind');
  if (current.builtIn && changes.requires !== undefined && changes.requires !== current.requires)
    throw new Error('settings.lists.err.builtInKind');
  if (changes.probability !== undefined && (changes.probability < 0 || changes.probability > 100))
    throw new Error('settings.lists.err.probability');
  // STR-05: the decimal places a unit allows in stock quantities (a metre 2, a piece 0).
  if (changes.decimals !== undefined && ![0, 1, 2, 3].includes(changes.decimals))
    throw new Error('settings.lists.err.decimals');
  let label = current.label;
  if (changes.label) {
    const en = changes.label.en.trim();
    const ar = changes.label.ar.trim() || en;
    if (!en) throw new Error('settings.lists.err.nameRequired');
    if (items.some((i) => i.id !== id && (sameLabel(i.label.en, en) || sameLabel(i.label.ar, ar))))
      throw new Error('settings.lists.err.duplicate');
    label = { en, ar };
  }
  const probability =
    changes.probability !== undefined ? Math.round(changes.probability) : (current.probability ?? undefined);
  return items.map((i) => (i.id === id ? { ...i, ...changes, label, probability } : i));
}

/** Puts the list in the order given. Every id must be named once. */
export function reorderItems(items: ListItem[], ids: string[]): ListItem[] {
  if (ids.length !== items.length || new Set(ids).size !== ids.length) throw new Error('settings.lists.err.order');
  return ids.map((id) => {
    const found = items.find((i) => i.id === id);
    if (!found) throw new Error('settings.lists.err.order');
    return found;
  });
}

/** Moves one item from one position to another (drag and drop). */
export function moveItem(items: ListItem[], from: number, to: number): ListItem[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Built-in items are never deleted; deactivate them instead. */
export function removeItem(items: ListItem[], id: string): ListItem[] {
  const current = items.find((i) => i.id === id);
  if (!current) throw new Error('settings.lists.err.notFound');
  if (current.builtIn) throw new Error('settings.lists.err.builtInDelete');
  return items.filter((i) => i.id !== id);
}

/**
 * What a picker offers: the active items in list order, plus the record's current value when it was deactivated
 * since, so an old record keeps showing (and saving) what it has.
 */
export function pickable(items: ListItem[], current?: string | null): ListItem[] {
  return items.filter((i) => i.active || i.id === current);
}
