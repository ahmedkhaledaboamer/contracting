import { describe, expect, it } from 'vitest';
import { accounts } from '../../data/accounting';
import { createAccount, setAccountUsage, today, unmappedAccounts } from './engine';
import { closeChecklist } from './periodClose';

/** T-38: the twin of AccountingTest::test_every_posting_account_is_mapped_or_says_how_it_is_used. */
const ACCOUNTANT = 'emp-13';
const check = () => closeChecklist(today().slice(0, 7)).find((i) => i.key === 'accounts')!;

describe('chart accounts mapped or with a stated use (T-38)', () => {
  it('leaves nothing unmapped in the default chart and flags an added account until its use is given', () => {
    expect(unmappedAccounts()).toEqual([]);
    expect([check().count, check().ok]).toEqual([0, true]);
    expect(accounts.find((a) => a.code === '2320')?.usage?.kind).toBe('manual');
    const added = createAccount(
      {
        code: '6210',
        nameEn: 'Storage rent',
        nameAr: 'إيجار مخزن',
        type: 'expense',
        parentId: 'acc-6000',
        isHeader: false
      },
      ACCOUNTANT
    );
    expect([check().count, check().ok]).toEqual([1, false]);
    expect(() => setAccountUsage('acc-1210', { kind: 'unused', reason: 'No' }, ACCOUNTANT)).toThrow(
      'acct.err.usageSystem'
    );
    expect(() => setAccountUsage(added.id, { kind: 'unused', reason: ' ' }, ACCOUNTANT)).toThrow(
      'acct.err.usageReason'
    );
    expect(setAccountUsage(added.id, { kind: 'unused', reason: 'Not rented yet' }, ACCOUNTANT).usage?.kind).toBe(
      'unused'
    );
    expect(check().ok).toBe(true);
    expect(setAccountUsage(added.id, undefined, ACCOUNTANT).usage).toBeUndefined();
    expect(check().count).toBe(1);
  });
});
