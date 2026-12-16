import type { ZodType } from 'zod';
import type { MockImplementation } from '../lib/api/contract';
import type { RoleId } from '../types/domain';
import type { AccountType, AmcPolicy, RevenuePolicy } from '../types/accounting';
import type { accountingContract } from '../features/accounting/repository';
import { accountingAudit, accountingSettings, bankStatements, journalEntries } from '../data/accounting';
import { roleOfUser } from '../lib/permissions';
import {
  autoMatch,
  balanceSheet,
  bookItems,
  cashFlow,
  createAccount,
  createEntry,
  importEntries,
  deleteAccount,
  deleteEntry,
  deleteStatement,
  finalizeStatement,
  importStatement,
  corporateTax,
  ledger,
  listAccounts,
  listPeriods,
  matchLine,
  postBankItem,
  postEntry,
  profitAndLoss,
  projectProfitability,
  reconciliation,
  renameAccount,
  reverseEntry,
  setAccountActive,
  setAccountCorporateTax,
  setAccountStatement,
  setAccountUsage,
  syncLedger,
  today,
  topUpPettyCash,
  trialBalance,
  unmatchLine,
  updateEntry,
  updateSettings,
  vatReturn
} from '../features/accounting/engine';
import {
  createBankAccount,
  listBankAccounts,
  transferBetweenBanks,
  updateBankAccount
} from '../features/accounting/bankAccounts';
import { costCentreReport, customerStatement, pnlComparison } from '../features/accounting/managementReports';
import {
  closeChecklist,
  closeYear,
  decidePeriodClose,
  reopenClosedPeriod,
  requestPeriodClose
} from '../features/accounting/periodClose';
import { expenseStatements } from '../types/accounting';
import {
  accountInputSchema,
  bankAccountSchema,
  bankTransferSchema,
  entryInputSchema,
  importEntriesSchema,
  reportFilterSchema,
  settingsInputSchema,
  statementImportSchema
} from '../features/accounting/schemas';
import {
  decideAssetChange,
  disposeFixedAsset,
  fixedAssetRegister,
  registerFixedAsset,
  requestAssetChange,
  runDepreciation,
  setFixedAsset
} from '../features/fixedAssets/engine';
import { MockHttpError } from './createHandlers';
import { exchangeRates } from '../data/finance';
import { rateProblems } from '../features/finance/fx';
import type { ExchangeRateInput } from '../types/fx';
import { businessDay } from '../utils/periods';
import { auditSensitive } from '../features/security/audit';
import { reportPdf } from './documentPdfMock';
import {
  BUDGET_APPROVERS,
  BUDGET_PREPARERS,
  createBudget,
  decideBudgets,
  deleteBudget,
  listBudgets,
  updateBudget
} from '../features/accounting/budgets';

/** Who may read the books. Procurement, technical and every other role never see ledger data. */
const READERS: RoleId[] = ['accountant', 'gm', 'ceo'];
/** Only the Accountant writes to the books. */
const WRITERS: RoleId[] = ['accountant'];
/** Reopening a closed period undoes a control, so it is for management. */
const REOPENERS: RoleId[] = ['gm', 'ceo'];
/** The revenue policy is a Finance policy decision. */
const POLICY: RoleId[] = ['accountant', 'gm'];

const roleOf = (actorId: string) => roleOfUser(actorId);

function allow(actorId: string, allowed: RoleId[]) {
  const role = roleOf(actorId);
  if (!role || !allowed.includes(role)) throw new MockHttpError(403, 'acct.err.forbidden');
}

function valid<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fieldErrors = Object.fromEntries(result.error.issues.map((i) => [String(i.path[0] ?? 'body'), i.message]));
  throw new MockHttpError(422, 'validation.invalid', fieldErrors);
}

/** Every read brings the ledger up to date first. */
function reading<T>(actorId: string, run: () => T): T {
  allow(actorId, READERS);
  syncLedger();
  return run();
}

function writing<T>(actorId: string, run: () => T, allowed = WRITERS): T {
  allow(actorId, allowed);
  syncLedger();
  return run();
}

/** NFR-02: newest first, optionally one currency. */
const listExchangeRates = (currency?: string) =>
  exchangeRates
    .filter((r) => !currency || r.currency === currency)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || a.currency.localeCompare(b.currency));

function addExchangeRate(input: ExchangeRateInput, actorId: string) {
  const row = {
    currency: String(input.currency ?? '').toUpperCase() as ExchangeRateInput['currency'],
    rate: Number(input.rate),
    effectiveDate: String(input.effectiveDate ?? ''),
    source: String(input.source ?? '').trim() || undefined
  };
  const [problem] = rateProblems(row, exchangeRates, businessDay(Date.now()));
  if (problem === 'finance.fx.duplicate') throw new MockHttpError(409, problem);
  if (problem) {
    const field = problem === 'validation.invalid' ? 'currency' : problem.endsWith('Rate') ? 'rate' : 'effectiveDate';
    throw new MockHttpError(422, 'validation.invalid', { [field]: problem });
  }
  const rate = {
    ...row,
    rate: Math.round(row.rate * 1e6) / 1e6,
    id: `fx-${crypto.randomUUID().slice(0, 8)}`,
    createdBy: actorId,
    createdAt: new Date().toISOString()
  };
  exchangeRates.push(rate);
  auditSensitive(
    actorId,
    'finance',
    `recorded the ${rate.currency} rate ${rate.rate} from ${rate.effectiveDate}`,
    rate.id
  );
  return rate;
}

const filterOf = (input: unknown) => {
  const { from, to, projectId } = valid(reportFilterSchema, input);
  return { from: from || undefined, to: to || undefined, projectId: projectId || undefined };
};

export const accountingMock: MockImplementation<typeof accountingContract> = {
  listAccounts: (_, { actorId }) => reading(actorId, listAccounts),
  listEntries: (_, { actorId }) => reading(actorId, () => journalEntries),
  listPeriods: (_, { actorId }) => reading(actorId, listPeriods),
  settings: (_, { actorId }) => reading(actorId, () => accountingSettings),
  listExchangeRates: (input, { actorId }) => reading(actorId, () => listExchangeRates(input?.currency || undefined)),
  ledger: (input, { actorId }) => reading(actorId, () => ledger(input.accountId, filterOf(input))),
  trialBalance: (input, { actorId }) => reading(actorId, () => trialBalance(filterOf(input))),
  balanceSheet: (input, { actorId }) =>
    reading(actorId, () => balanceSheet(input.asOf || undefined, input.projectId || undefined)),
  profitAndLoss: (input, { actorId }) =>
    reading(actorId, () =>
      profitAndLoss({ ...filterOf(input), from: input.from, to: input.to, costCentre: input.costCentre || undefined })
    ),
  /** The general ledger of an account as a PDF (the API's AccountingReportPdf); logged as an export. */
  ledgerPdf: (input, { actorId }) =>
    reading(actorId, () => {
      if (!input.accountId) throw new MockHttpError(422, 'validation.invalid', { accountId: 'validation.required' });
      const report = ledger(input.accountId, filterOf(input));
      return reportPdf(
        actorId,
        `ledger-${input.accountId}.pdf`,
        `General ledger ${input.accountId}`,
        report.rows.length
      );
    }),
  /** The profit and loss as a PDF; the year to date (Dubai) when no period is given. Logged as an export. */
  profitAndLossPdf: (input, { actorId }) =>
    reading(actorId, () => {
      const today = businessDay(Date.now());
      const from = input.from || `${today.slice(0, 4)}-01-01`;
      const to = input.to || today;
      profitAndLoss({ ...filterOf(input), from, to, costCentre: input.costCentre || undefined });
      return reportPdf(actorId, `profit-and-loss-${from}-${to}.pdf`, `Profit and loss ${from} - ${to}`, 0);
    }),
  vatReturn: (input, { actorId }) => reading(actorId, () => vatReturn(input.from, input.to)),
  corporateTax: (input, { actorId }) => reading(actorId, () => corporateTax(input.from, input.to)),
  cashFlow: (input, { actorId }) => reading(actorId, () => cashFlow(input.from, input.to)),
  profitability: (input, { actorId }) => reading(actorId, () => projectProfitability(input.projectId)),
  pnlComparison: (input, { actorId }) =>
    reading(actorId, () => pnlComparison(input.to || today(), input.projectId || undefined)),
  costCentreReport: (input, { actorId }) =>
    reading(actorId, () => costCentreReport(input.from || `${today().slice(0, 4)}-01-01`, input.to || today())),
  customerStatement: (input, { actorId }) =>
    reading(actorId, () =>
      customerStatement(input.id, input.from || `${today().slice(0, 4)}-01-01`, input.to || today())
    ),
  listStatements: (_, { actorId }) =>
    reading(actorId, () => bankStatements.map((s) => ({ ...s, ...reconciliation(s) }))),
  bookItems: (_, { actorId }) => reading(actorId, bookItems),
  listBankAccounts: (_, { actorId }) => reading(actorId, listBankAccounts),
  auditTrail: (_, { actorId }) => reading(actorId, () => accountingAudit),
  listFixedAssets: (_, { actorId }) => reading(actorId, fixedAssetRegister),
  listBudgets: (input, { actorId }) => reading(actorId, () => listBudgets(Number(input?.year) || undefined)),
  createBudget: (input, { actorId }) => writing(actorId, () => createBudget(input, actorId), BUDGET_PREPARERS),
  updateBudget: ({ id, ...input }, { actorId }) =>
    writing(actorId, () => updateBudget(id, input, actorId), BUDGET_PREPARERS),
  deleteBudget: ({ id }, { actorId }) =>
    writing(
      actorId,
      () => {
        deleteBudget(id, actorId);
        return null;
      },
      BUDGET_PREPARERS
    ),
  decideBudgets: ({ ids, approve, comment }, { actorId }) =>
    writing(actorId, () => decideBudgets(ids ?? [], approve === true, actorId, comment), BUDGET_APPROVERS),

  createAccount: (input, { actorId }) =>
    writing(actorId, () => {
      const v = valid(accountInputSchema, input);
      return createAccount({ ...v, type: v.type as AccountType, parentId: v.parentId || undefined }, actorId);
    }),
  renameAccount: ({ id, nameEn, nameAr }, { actorId }) =>
    writing(actorId, () => renameAccount(id, nameEn, nameAr, actorId)),
  setAccountActive: ({ id, active }, { actorId }) => writing(actorId, () => setAccountActive(id, active, actorId)),
  setAccountCorporateTax: ({ id, disallowedPercent }, { actorId }) =>
    writing(actorId, () => setAccountCorporateTax(id, disallowedPercent, actorId)),
  setAccountUsage: ({ id, kind, reason }, { actorId }) =>
    writing(actorId, () =>
      setAccountUsage(id, kind === 'manual' || kind === 'unused' ? { kind, reason: reason ?? '' } : undefined, actorId)
    ),
  setAccountStatement: ({ id, statement }, { actorId }) =>
    writing(actorId, () =>
      setAccountStatement(
        id,
        expenseStatements.find((s) => s === statement),
        actorId
      )
    ),
  deleteAccount: ({ id }, { actorId }) =>
    writing(actorId, () => {
      deleteAccount(id, actorId);
      return null;
    }),

  createEntry: (input, { actorId }) => writing(actorId, () => createEntry(valid(entryInputSchema, input), actorId)),
  importEntries: (input, { actorId }) =>
    writing(actorId, () => importEntries(valid(importEntriesSchema, input).entries, actorId)),
  updateEntry: ({ id, ...input }, { actorId }) =>
    writing(actorId, () => updateEntry(id, valid(entryInputSchema, input), actorId)),
  deleteEntry: ({ id }, { actorId }) =>
    writing(actorId, () => {
      deleteEntry(id, actorId);
      return null;
    }),
  postEntry: ({ id }, { actorId }) => writing(actorId, () => postEntry(id, actorId)),
  reverseEntry: ({ id, date, reason }, { actorId }) => writing(actorId, () => reverseEntry(id, actorId, date, reason)),

  periodChecklist: ({ id }, { actorId }) => reading(actorId, () => closeChecklist(id)),
  requestPeriodClose: ({ id, notes }, { actorId }) =>
    writing(actorId, () => requestPeriodClose(id, notes ?? {}, actorId)),
  closePeriod: ({ id, approve, reason }, { actorId }) =>
    writing(actorId, () => decidePeriodClose(id, approve === true, reason, actorId), REOPENERS),
  reopenPeriod: ({ id, reason }, { actorId }) =>
    writing(actorId, () => reopenClosedPeriod(id, reason, actorId), REOPENERS),
  closeYear: ({ year }, { actorId }) => writing(actorId, () => closeYear(String(year), actorId), REOPENERS),

  createBankAccount: (input, { actorId }) =>
    writing(actorId, () => createBankAccount(valid(bankAccountSchema, input), actorId)),
  updateBankAccount: ({ id, active, ...input }, { actorId }) =>
    writing(actorId, () =>
      updateBankAccount(id, { ...valid(bankAccountSchema, input), active: Boolean(active) }, actorId)
    ),
  transferBetweenBanks: (input, { actorId }) =>
    writing(actorId, () =>
      transferBetweenBanks(valid(bankTransferSchema, { ...input, amount: String(input.amount) }), actorId)
    ),

  importStatement: (input, { actorId }) =>
    writing(actorId, () => importStatement(valid(statementImportSchema, input), actorId)),
  autoMatch: ({ id }, { actorId }) => writing(actorId, () => autoMatch(id, actorId)),
  matchLine: ({ id, lineId, entryId, bookLineId, alsoBookLines, alsoLines }, { actorId }) =>
    writing(actorId, () => {
      matchLine(id, lineId, entryId, bookLineId, actorId, { alsoBookLines, alsoLines });
      return null;
    }),
  unmatchLine: ({ id, lineId }, { actorId }) =>
    writing(actorId, () => {
      unmatchLine(id, lineId, actorId);
      return null;
    }),
  postBankItem: ({ id, lineId, interest, splits }, { actorId }) =>
    writing(actorId, () => postBankItem(id, lineId, actorId, Boolean(interest), splits ?? [])),
  finalizeStatement: ({ id }, { actorId }) => writing(actorId, () => finalizeStatement(id, actorId)),

  setFixedAsset: (input, { actorId }) =>
    writing(actorId, () =>
      setFixedAsset(
        {
          assetId: String(input.assetId),
          cost: Number(input.cost),
          residualValue: Number(input.residualValue),
          usefulLifeMonths: Number(input.usefulLifeMonths),
          startDate: String(input.startDate ?? '')
        },
        actorId
      )
    ),
  requestAssetChange: (input, { actorId }) =>
    writing(actorId, () => requestAssetChange({ ...input, amount: Number(input.amount) }, actorId)),
  decideAssetChange: ({ assetId, changeId, approve }, { actorId }) =>
    writing(actorId, () => decideAssetChange(assetId, changeId, approve === true, actorId), REOPENERS),
  runDepreciation: ({ month }, { actorId }) => writing(actorId, () => runDepreciation(String(month ?? ''), actorId)),
  registerFixedAsset: (input, { actorId }) =>
    writing(actorId, () =>
      registerFixedAsset(
        {
          ...input,
          cost: Number(input.cost ?? 0),
          residualValue: Number(input.residualValue),
          usefulLifeMonths: Number(input.usefulLifeMonths),
          assignable: input.assignable === true
        },
        actorId
      )
    ),
  disposeFixedAsset: (input, { actorId }) =>
    writing(actorId, () => disposeFixedAsset({ ...input, proceeds: Number(input.proceeds) }, actorId)),
  topUpPettyCash: (input, { actorId }) =>
    writing(actorId, () =>
      topUpPettyCash({ ...input, amount: Number(input.amount), reference: String(input.reference ?? '') }, actorId)
    ),
  deleteStatement: ({ id }, { actorId }) =>
    writing(actorId, () => {
      deleteStatement(id, actorId);
      return null;
    }),

  updateSettings: (input, { actorId }) =>
    writing(
      actorId,
      () => {
        const v = valid(settingsInputSchema, input);
        return updateSettings(
          {
            trn: v.trn,
            revenuePolicy: v.revenuePolicy as RevenuePolicy | undefined,
            amcPolicy: v.amcPolicy as AmcPolicy | undefined
          },
          actorId
        );
      },
      POLICY
    ),
  addExchangeRate: (input, { actorId }) => writing(actorId, () => addExchangeRate(input, actorId), POLICY)
};
