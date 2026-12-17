import type { Account, CompanyBankAccount } from '../../types/accounting';
import { accountingAudit, accounts, journalEntries } from '../../data/accounting';
import { nextCode } from '../../data/settings';
import { must, nextSerial } from '../engineUtils';
import { accountByKey, BOOKS_START, postRunEntry, round2, today } from './engine';

/**
 * ACC-04: the company's bank accounts. Each is an account of the chart under cash and bank, with the bank's name and
 * IBAN; the system's own bank account is the main one, used wherever none was chosen. Money moved between them is a
 * transfer, never income.
 */
export interface BankAccountInput {
  nameEn: string;
  nameAr: string;
  bankName: string;
  iban: string;
}
export interface BankTransferInput {
  fromId: string;
  toId: string;
  amount: number;
  date: string;
  reference: string;
}
export interface BankTransfer {
  code: string;
  entryCode: string;
  amount: number;
  date: string;
}

const isMain = (a: Account) => a.systemKey === 'bank';
const bankAccounts = () =>
  accounts
    .filter((a) => isMain(a) || a.bank)
    .sort((a, b) => Number(isMain(b)) - Number(isMain(a)) || a.code.localeCompare(b.code));

export const bankAccountIds = () => new Set(bankAccounts().map((a) => a.id));

/** The account money goes through: the one chosen, which must be in use, or the main one. */
export function resolveBankAccount(id?: string): string {
  if (!id) return accountByKey('bank').id;
  const account = bankAccounts().find((a) => a.id === id);
  if (!account?.active) throw new Error('acct.bankAcc.invalid');
  return account.id;
}

/** For the ledger: an account closed since falls back to the main one, so the books never stop. */
export function postingBankAccount(id?: string): string {
  const account = id ? bankAccounts().find((a) => a.id === id) : undefined;
  return account?.active ? account.id : accountByKey('bank').id;
}

const balanceOf = (id: string) =>
  round2(
    journalEntries
      .filter((e) => e.status === 'posted')
      .flatMap((e) => e.lines)
      .filter((l) => l.accountId === id)
      .reduce((s, l) => s + l.debit - l.credit, 0)
  );

const view = (a: Account): CompanyBankAccount => ({
  id: a.id,
  code: a.code,
  name: a.name,
  bankName: a.bank?.bankName ?? '',
  iban: a.bank?.iban ?? '',
  active: a.active,
  main: isMain(a),
  balance: balanceOf(a.id)
});

export const listBankAccounts = (): CompanyBankAccount[] => bankAccounts().map(view);

function details({ bankName, iban: typed }: BankAccountInput, exceptId?: string) {
  const iban = typed.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw new Error('acct.bankAcc.iban');
  if (bankAccounts().some((a) => a.id !== exceptId && a.bank?.iban === iban)) throw new Error('acct.bankAcc.ibanTaken');
  return { bankName: bankName.trim(), iban };
}

const audit = (actorId: string, en: string, ar: string, target: string) =>
  accountingAudit.unshift({
    id: `aa-${nextSerial()}`,
    at: new Date().toISOString(),
    actorId,
    action: { en, ar },
    target
  });

export function createBankAccount(input: BankAccountInput, actorId: string): CompanyBankAccount {
  const main = accountByKey('bank');
  const bank = details(input);
  // The next free code beside the main account's.
  let code = Number(main.code) + 1;
  while (accounts.some((a) => a.code === String(code))) code += 1;
  const account: Account = {
    id: `acc-${code}`,
    code: String(code),
    name: { en: input.nameEn.trim(), ar: input.nameAr.trim() },
    type: 'asset',
    normal: 'debit',
    parentId: main.parentId,
    isHeader: false,
    active: true,
    bank
  };
  accounts.push(account);
  accounts.sort((a, b) => a.code.localeCompare(b.code));
  audit(actorId, `added bank account ${account.code}`, `أضاف الحساب البنكي ${account.code}`, account.code);
  return view(account);
}

/** The main account stays in use; another closes only at a zero balance. */
export function updateBankAccount(
  id: string,
  input: BankAccountInput & { active: boolean },
  actorId: string
): CompanyBankAccount {
  const account = must(
    bankAccounts().find((a) => a.id === id),
    'Bank account'
  );
  if (!input.active && account.active) {
    if (isMain(account)) throw new Error('acct.bankAcc.mainActive');
    if (Math.abs(balanceOf(id)) >= 0.01) throw new Error('acct.bankAcc.hasBalance');
  }
  account.bank = details(input, id);
  account.name = { en: input.nameEn.trim(), ar: input.nameAr.trim() };
  account.active = input.active;
  audit(actorId, `changed bank account ${account.code}`, `عدّل الحساب البنكي ${account.code}`, account.code);
  return view(account);
}

/** Between two of the company's accounts: Dr the receiving one / Cr the sending one. */
export function transferBetweenBanks(input: BankTransferInput, actorId: string): BankTransfer {
  if (input.fromId === input.toId) throw new Error('acct.bankAcc.same');
  const from = resolveBankAccount(input.fromId);
  const to = resolveBankAccount(input.toId);
  const amount = round2(Number(input.amount));
  if (!(amount > 0)) throw new Error('finance.bill.invalidAmount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date > today() || input.date < BOOKS_START)
    throw new Error('validation.date');
  const code = nextCode('bankTransfer');
  const entry = postRunEntry(
    {
      key: `bankTransfer:${code}`,
      date: input.date,
      source: 'bank',
      sourceCode: code,
      reference: input.reference.trim() || code,
      memo: 'Transfer between bank accounts',
      lines: [
        { accountId: to, debit: amount, credit: 0 },
        { accountId: from, debit: 0, credit: amount }
      ]
    },
    actorId
  );
  return { code, entryCode: entry.code, amount, date: entry.date };
}
