import { beforeEach, describe, expect, it } from 'vitest';
import { fixedAssets } from '../../data/fixedAssets';
import { fixedAssetRegister, decideAssetChange, requestAssetChange, setFixedAsset } from '../fixedAssets/engine';
import {
  accountByKey,
  bookItems,
  importStatement,
  matchLine,
  postBankItem,
  reconciliation,
  resetBooksForTests,
  syncLedger,
  today,
  trialBalance,
  unmatchLine
} from './engine';

const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const line = (amount: number) => ({ date: today(), description: 'x', reference: '', amount });

describe('bank matching, one to many (ACC-04)', () => {
  beforeEach(() => {
    resetBooksForTests();
    syncLedger();
  });

  it('matches several book lines to one bank line only when they agree, and back', () => {
    const main = accountByKey('bank').id;
    const [a, b, c] = bookItems().filter((x) => x.accountId === main);
    const st = importStatement(
      { fileName: 's.csv', lines: [line(a.amount + b.amount), line(c.amount - 1), line(1)] },
      ACCOUNTANT
    );
    const [both, p1, p2] = st.lines;
    expect(() => matchLine(st.id, both.id, a.entryId, a.lineId, ACCOUNTANT, { alsoBookLines: [c.lineId] })).toThrow(
      'acct.err.matchTotal'
    );
    matchLine(st.id, both.id, a.entryId, a.lineId, ACCOUNTANT, { alsoBookLines: [b.lineId] });
    expect(() => matchLine(st.id, p1.id, b.entryId, b.lineId, ACCOUNTANT)).toThrow('acct.err.bookItemTaken');
    matchLine(st.id, p1.id, c.entryId, c.lineId, ACCOUNTANT, { alsoLines: [p2.id] });
    expect(reconciliation(st)).toMatchObject({ unmatched: 0, difference: 0 });
    unmatchLine(st.id, p2.id, ACCOUNTANT);
    expect(p1.match).toBeUndefined();
  });

  it('splits a bank-only payment over accounts', () => {
    const st = importStatement({ fileName: 's.csv', lines: [line(-1200)] }, ACCOUNTANT);
    const [a, b] = [accountByKey('suspense').id, accountByKey('bankCharges').id];
    const post = (splits: { accountId: string; amount: number }[]) =>
      postBankItem(st.id, st.lines[0].id, ACCOUNTANT, false, splits);
    expect(() => post([{ accountId: a, amount: 1000 }])).toThrow('acct.err.splitTotal');
    expect(() => post([{ accountId: accountByKey('bank').id, amount: 1200 }])).toThrow('acct.err.splitBank');
    post([
      { accountId: a, amount: 1000 },
      { accountId: b, amount: 200 }
    ]);
    expect(reconciliation(st)).toMatchObject({ unmatched: 0, difference: 0 });
    expect(trialBalance({}).difference).toBe(0);
  });
});

describe('fixed asset control (ACC-05)', () => {
  it('changes the cost only by an approved entry, so the register agrees with the ledger', () => {
    syncLedger();
    const asset = fixedAssets.find((a) => !a.disposal)!;
    const diff = () => fixedAssetRegister().reconciliation.map((r) => r.difference);
    const before = diff();
    const cost = asset.cost;
    expect(() => setFixedAsset({ ...asset, cost: cost + 500 })).toThrow('fixedAssets.err.costFixed');
    requestAssetChange(
      { assetId: asset.assetId, kind: 'addition', amount: 500, date: today(), reason: 'Upgrade' },
      ACCOUNTANT
    );
    const id = asset.changes!.slice(-1)[0].id;
    expect(() => decideAssetChange(asset.assetId, id, true, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    decideAssetChange(asset.assetId, id, true, GM);
    expect(asset.cost).toBe(cost + 500);
    const ask = (amount: number) =>
      requestAssetChange(
        { assetId: asset.assetId, kind: 'impairment', amount, date: today(), reason: 'Damaged' },
        ACCOUNTANT
      );
    expect(() => ask(cost + 1000)).toThrow('fixedAssets.err.impairment');
    ask(100);
    decideAssetChange(asset.assetId, asset.changes!.slice(-1)[0].id, true, GM);
    expect(diff()).toEqual(before);
    expect(trialBalance({}).difference).toBe(0);
  });
});
