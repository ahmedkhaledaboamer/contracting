import type { Supplier } from '../../types/operations';

const key = (v?: string) => (v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** A tax registration number without spaces or dashes; it has 15 digits. */
export function cleanTrn(value?: string): string | undefined {
  const digits = (value ?? '').replace(/[\s-]+/g, '');
  if (digits && !/^\d{15}$/.test(digits)) throw new Error('proc.sup.err.trn');
  return digits || undefined;
}

/** PRE-01: one record per supplier: not the same tax number, nor the same name. */
export function assertNewSupplier(all: Supplier[], s: Pick<Supplier, 'name' | 'trn'>, exceptId?: string) {
  const names = [key(s.name.en), key(s.name.ar)].filter(Boolean);
  all.forEach((x) => {
    if (x.id === exceptId) return;
    if (s.trn && x.trn === s.trn) throw new Error('proc.sup.err.sameTrn');
    if ([key(x.name.en), key(x.name.ar)].some((n) => n && names.includes(n))) throw new Error('proc.sup.err.sameName');
  });
}

const tracked = [
  'name',
  'kind',
  'trn',
  'categories',
  'leadDays',
  'paymentTerms',
  'contact',
  'phone',
  'email',
  'country',
  'currency',
  'status',
  'highRisk'
] as const;

/** Keeps what changed on a supplier, by whom and when (the bank details have their own verification). */
export function recordSupplierChanges(before: Supplier, after: Supplier, by: string, at: string) {
  const changes: Record<string, [unknown, unknown]> = {};
  tracked.forEach((k) => {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) changes[k] = [before[k], after[k]];
  });
  if (Object.keys(changes).length) after.history = [{ by, at, changes }, ...(after.history ?? [])].slice(0, 50);
}
