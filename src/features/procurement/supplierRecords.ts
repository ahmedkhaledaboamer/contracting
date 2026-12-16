import { suppliers } from '../../data/suppliers';
import { roleOfUser } from '../../lib/permissions';
import { supplierDocumentKinds, type Supplier, type SupplierDocumentKind } from '../../types/operations';
import { must, nextSerial } from '../engineUtils';
import { auditSensitive } from '../security/audit';
import { SUPPLIER_BANK_APPROVERS, supplierBank } from './supplierBank';

const now = () => new Date().toISOString();
const supplierOf = (id: string) =>
  must(
    suppliers.find((s) => s.id === id),
    'Supplier'
  );
const accountOf = (s: Supplier, accountId: string) =>
  must(
    s.bankAccounts?.find((a) => a.id === accountId),
    'Bank account'
  );

/**
 * PRE-04: why nothing may be transferred to the supplier's account: new details waiting for verification, or an IBAN
 * never verified (also one on record from before verification existed). Undefined when it may be paid.
 */
export function transferBlocker(s?: Pick<Supplier, 'bankChange' | 'iban' | 'bankVerified'>): string | undefined {
  if (!s) return undefined;
  if (s.bankChange) return 'finance.pay.bankPending';
  return s.iban && !s.bankVerified ? 'finance.pay.bankUnverified' : undefined;
}

/** PRE-04: another account; it is not paid until someone other than whoever entered it verifies it. */
export function addSupplierAccount(
  id: string,
  input: { bankName?: string; iban: string; swift?: string },
  actorId: string
): Supplier {
  const s = supplierOf(id);
  const bank = supplierBank(input);
  if (!bank.iban) throw new Error('validation.required');
  const known = [s.iban, s.bankChange?.iban, ...(s.bankAccounts ?? []).map((a) => a.iban)];
  if (known.includes(bank.iban)) throw new Error('proc.sup.acct.err.same');
  s.bankAccounts = [...(s.bankAccounts ?? []), { id: `acct-${nextSerial()}`, ...bank, by: actorId, at: now() }];
  return s;
}

/** Accounts (or the GM / CEO) verify an account with the supplier's known contact; a refused one is removed. */
export function decideSupplierAccount(
  id: string,
  accountId: string,
  approve: boolean,
  note: string,
  actorId: string
): Supplier {
  const role = roleOfUser(actorId);
  if (!role || !SUPPLIER_BANK_APPROVERS.includes(role)) throw new Error('common.forbiddenAction');
  const s = supplierOf(id);
  const account = accountOf(s, accountId);
  if (note.trim().length < 3) throw new Error('validation.required');
  if (account.verified) throw new Error('proc.rules.alreadyDecided');
  if (account.by === actorId) throw new Error('proc.sup.bank.err.own');
  if (approve) account.verified = { by: actorId, at: now(), note: note.trim() };
  else s.bankAccounts = s.bankAccounts!.filter((a) => a.id !== accountId);
  auditSensitive(
    actorId,
    'finance',
    `${approve ? 'verified' : 'refused'} a supplier bank account: ${note.trim()}`,
    s.code
  );
  return s;
}

/** A verified account becomes the one paid; the one it replaces stays on the list with its verification. */
export function makeSupplierAccountPrimary(id: string, accountId: string, actorId: string): Supplier {
  const s = supplierOf(id);
  const account = accountOf(s, accountId);
  if (!account.verified) throw new Error('finance.pay.bankUnverified');
  if (s.bankChange) throw new Error('finance.pay.bankPending');
  const others = s.bankAccounts!.filter((a) => a.id !== accountId);
  if (s.iban)
    others.push({
      id: `acct-${nextSerial()}`,
      bankName: s.bankName ?? '',
      iban: s.iban,
      swift: s.swift ?? '',
      by: s.bankVerified?.by ?? actorId,
      at: s.bankVerified?.at ?? now(),
      ...(s.bankVerified ? { verified: s.bankVerified } : {})
    });
  Object.assign(s, {
    bankName: account.bankName || undefined,
    iban: account.iban,
    swift: account.swift || undefined,
    bankVerified: account.verified,
    bankAccounts: others
  });
  auditSensitive(actorId, 'finance', 'made another bank account the one paid', s.code);
  return s;
}

export function removeSupplierAccount(id: string, accountId: string): Supplier {
  const s = supplierOf(id);
  accountOf(s, accountId);
  s.bankAccounts = s.bankAccounts!.filter((a) => a.id !== accountId);
  return s;
}

export function addSupplierDocument(
  id: string,
  input: { kind: SupplierDocumentKind; name: string; number?: string; expiresAt?: string },
  actorId: string
): Supplier {
  const s = supplierOf(id);
  if (!supplierDocumentKinds.includes(input.kind) || input.name.trim().length < 2)
    throw new Error('validation.required');
  s.documents = [
    ...(s.documents ?? []),
    {
      id: `sdoc-${nextSerial()}`,
      kind: input.kind,
      name: input.name.trim(),
      ...(input.number?.trim() ? { number: input.number.trim() } : {}),
      ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
      by: actorId,
      at: now()
    }
  ];
  return s;
}

export function removeSupplierDocument(id: string, documentId: string): Supplier {
  const s = supplierOf(id);
  must(
    s.documents?.find((d) => d.id === documentId),
    'Document'
  );
  s.documents = s.documents!.filter((d) => d.id !== documentId);
  return s;
}

/** PRE-01: the supplier's price for an item; the price it replaces goes to the item's history. */
export function setSupplierPrice(
  id: string,
  input: { model: string; price: number; currency?: string; from?: string },
  actorId: string
): Supplier {
  const s = supplierOf(id);
  const model = input.model.trim();
  if (!model || !(input.price > 0)) throw new Error('validation.required');
  const entry = {
    model,
    price: Math.round(input.price * 100) / 100,
    currency: input.currency ?? s.currency ?? 'AED',
    from: input.from ?? now().slice(0, 10),
    by: actorId,
    at: now()
  };
  const list = [...(s.priceList ?? [])];
  const i = list.findIndex((p) => p.model.toLowerCase() === model.toLowerCase());
  if (i < 0) list.push({ ...entry, history: [] });
  else {
    const { history, ...before } = list[i];
    list[i] = { ...entry, history: [before, ...history].slice(0, 20) };
  }
  s.priceList = list;
  return s;
}
