import type { RoleId } from '../../types/domain';
import type { Supplier } from '../../types/operations';

/** INT-03: the supplier's bank details, normalised (no spaces, capitals) and checked. */
export function supplierBank(input: Partial<Pick<Supplier, 'bankName' | 'iban' | 'swift'>>) {
  const iban = (input.iban ?? '').replace(/\s+/g, '').toUpperCase();
  const swift = (input.swift ?? '').replace(/\s+/g, '').toUpperCase();
  if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw new Error('proc.sup.err.iban');
  if (swift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(swift)) throw new Error('proc.sup.err.swift');
  return { bankName: input.bankName?.trim() ?? '', iban, swift };
}

/** PRE-04: who approves a material or equipment supplier technically, before Purchasing approves it. */
export const SUPPLIER_TECHNICAL_APPROVERS: RoleId[] = ['presalesEngineer', 'gm', 'ceo'];

/** PRE-04: who verifies a supplier's new bank details; never whoever entered them. */
export const SUPPLIER_BANK_APPROVERS: RoleId[] = ['accountant', 'gm', 'ceo'];

type BankInput = Partial<Pick<Supplier, 'bankName' | 'iban' | 'swift'>>;

/**
 * The bank details as a change waiting for verification, or nothing when they are the ones on record or the ones
 * already waiting.
 */
export function supplierBankChange(
  supplier: BankInput & Pick<Supplier, 'bankChange'>,
  input: BankInput,
  actorId: string
): Supplier['bankChange'] {
  const bank = supplierBank(input);
  const same = (known?: BankInput) =>
    (['bankName', 'iban', 'swift'] as const).every((key) => (known?.[key] ?? '') === bank[key]);
  if (same(supplier) || (supplier.bankChange && same(supplier.bankChange))) return supplier.bankChange;
  return {
    bankName: bank.bankName || undefined,
    iban: bank.iban || undefined,
    swift: bank.swift || undefined,
    by: actorId,
    at: new Date().toISOString()
  };
}
