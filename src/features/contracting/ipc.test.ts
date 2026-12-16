import { describe, expect, it } from 'vitest';
import type { IpcLine } from '../../types/contracting';
import type { ProgressArea, ProgressSubmission } from '../../types/operations';
import { defaultPaymentSchedule } from '../../config/settingsDefaults';
import {
  carryFrom,
  defaultCumulativeQty,
  defaultRecoveryPercent,
  ipcFigures,
  ipcLineFigures,
  ipcLineProblem,
  ipcProblem,
  nextPeriodFrom,
  progressQty,
  projectAdvance,
  type IpcCalcInput
} from './ipc';

const line = (over: Partial<IpcLine> = {}): IpcLine => ({
  boqItemId: 'b1',
  name: { en: 'Blockwork', ar: 'بلوك' },
  system: 'masonry',
  approvedQty: 100,
  unitRate: 50,
  previousQty: 0,
  previousAmount: 0,
  cumulativeQty: 0,
  ...over
});

const certificate = (over: Partial<IpcCalcInput> = {}): IpcCalcInput => ({
  lines: [line()],
  retentionPercent: 10,
  advanceRecoveryPercent: 0,
  advanceAmount: 0,
  vatRate: 5,
  deductions: [],
  carry: { retention: 0, advanceRecovery: 0, uncertified: 0 },
  ...over
});

describe('IPC lines', () => {
  it('values a line cumulatively, and this period is the cumulative less the previous valuation', () => {
    expect(ipcLineFigures(line({ previousQty: 20, previousAmount: 1000, cumulativeQty: 60 }))).toEqual({
      previousAmount: 1000,
      cumulativeAmount: 3000,
      thisQty: 40,
      thisAmount: 2000
    });
  });

  it('keeps previous + this equal to the cumulative to the fils', () => {
    const f = ipcLineFigures(line({ unitRate: 33.33, previousQty: 1.5, previousAmount: 50, cumulativeQty: 2.75 }));
    expect(f.cumulativeAmount).toBe(91.66);
    expect(f.previousAmount + f.thisAmount).toBeCloseTo(f.cumulativeAmount, 10);
  });
});

describe('IPC figures', () => {
  // Two lines, 10% retention, a 2,000 advance recovered at 20%, two deductions and what the last certificate held.
  const worked = certificate({
    lines: [
      line({ previousQty: 20, previousAmount: 1000, cumulativeQty: 60 }),
      line({ boqItemId: 'b2', approvedQty: 10, unitRate: 1234.56, cumulativeQty: 2.5 })
    ],
    advanceAmount: 2000,
    advanceRecoveryPercent: 20,
    deductions: [
      { label: 'Back-charge: cleaning', amount: 150 },
      { label: 'Delay penalty', amount: 50 }
    ],
    carry: { retention: 100, advanceRecovery: 200, uncertified: 0 }
  });

  it('adds up gross, retention, advance recovery, deductions, net, VAT and total', () => {
    expect(ipcFigures(worked)).toMatchObject({
      grossCumulative: 6086.4,
      grossPrevious: 1000,
      grossThis: 5086.4,
      retentionCumulative: 608.64,
      retentionPrevious: 100,
      retentionThis: 508.64,
      advanceCumulative: 1217.28,
      advancePrevious: 200,
      advanceThis: 1017.28,
      deductions: 200,
      net: 3360.48,
      carried: 0,
      due: 3360.48,
      vat: 168.02,
      total: 3528.5
    });
  });

  it('never recovers more than the advance', () => {
    const f = ipcFigures(
      certificate({ lines: [line({ cumulativeQty: 100 })], advanceAmount: 500, advanceRecoveryPercent: 40 })
    );
    // 40% of 5,000 would be 2,000; only the 500 advance is recovered.
    expect(f.advanceCumulative).toBe(500);
    expect(f.net).toBe(5000 - 500 - 500);
  });

  it('recovers nothing when the project has no advance', () => {
    const f = ipcFigures(certificate({ lines: [line({ cumulativeQty: 10 })], advanceRecoveryPercent: 30 }));
    expect(f.advanceThis).toBe(0);
  });

  it('releases retention when the percent is lowered (half at taking-over)', () => {
    const f = ipcFigures(
      certificate({
        lines: [line({ previousQty: 100, previousAmount: 5000, cumulativeQty: 100 })],
        retentionPercent: 5,
        carry: { retention: 500, advanceRecovery: 0, uncertified: 0 }
      })
    );
    expect(f.grossThis).toBe(0);
    expect(f.retentionThis).toBe(-250);
    expect(f.net).toBe(250);
  });

  it('claims again what earlier certificates claimed and the consultant did not certify', () => {
    const f = ipcFigures(
      certificate({
        lines: [line({ cumulativeQty: 10 })],
        carry: { retention: 0, advanceRecovery: 0, uncertified: 120 }
      })
    );
    expect(f).toMatchObject({ net: 450, carried: 120, due: 570, vat: 28.5, total: 598.5 });
  });
});

describe('IPC rules', () => {
  const valid = {
    ...certificate({ lines: [line({ previousQty: 10, cumulativeQty: 20 })] }),
    periodFrom: '2026-11-01',
    periodTo: '2026-11-30'
  };

  it('accepts a certificate inside every limit', () => {
    expect(ipcProblem(valid)).toBeUndefined();
  });

  it('keeps each cumulative quantity between the certified and the approved quantity', () => {
    expect(ipcLineProblem({ approvedQty: 100, previousQty: 10, cumulativeQty: 9.99 })).toBe(
      'contracting.ipc.err.belowPrevious'
    );
    expect(ipcLineProblem({ approvedQty: 100, previousQty: 10, cumulativeQty: 100.01 })).toBe(
      'contracting.ipc.err.overApproved'
    );
    expect(ipcLineProblem({ approvedQty: 100, previousQty: 10, cumulativeQty: 100 })).toBeUndefined();
    // A variation cut the line below what was certified: it may stay where it was, no further.
    expect(ipcLineProblem({ approvedQty: 8, previousQty: 10, cumulativeQty: 10 })).toBeUndefined();
    expect(ipcLineProblem({ approvedQty: 8, previousQty: 10, cumulativeQty: 11 })).toBe(
      'contracting.ipc.err.overApproved'
    );
    expect(ipcProblem({ ...valid, lines: [line({ previousQty: 10, cumulativeQty: 5 })] })).toBe(
      'contracting.ipc.err.belowPrevious'
    );
  });

  it('takes percents from 0 to 100 only', () => {
    expect(ipcProblem({ ...valid, retentionPercent: 101 })).toBe('contracting.ipc.err.percent');
    expect(ipcProblem({ ...valid, advanceRecoveryPercent: -1 })).toBe('contracting.ipc.err.percent');
    expect(ipcProblem({ ...valid, retentionPercent: 0, advanceRecoveryPercent: 100 })).toBeUndefined();
  });

  it('needs a real period that does not end before it starts', () => {
    expect(ipcProblem({ ...valid, periodTo: '2026-10-31' })).toBe('contracting.ipc.err.period');
    expect(ipcProblem({ ...valid, periodFrom: '2026-02-30' })).toBe('contracting.ipc.err.period');
    expect(ipcProblem({ ...valid, periodTo: valid.periodFrom })).toBeUndefined();
  });

  it('needs a label and a positive amount on every deduction', () => {
    expect(ipcProblem({ ...valid, deductions: [{ label: ' ', amount: 10 }] })).toBe('contracting.ipc.err.deduction');
    expect(ipcProblem({ ...valid, deductions: [{ label: 'Penalty', amount: 0 }] })).toBe(
      'contracting.ipc.err.deduction'
    );
  });

  it('starts the next period the day after the previous one ended', () => {
    expect(nextPeriodFrom('2026-11-30')).toBe('2026-12-01');
    expect(nextPeriodFrom('2026-12-31')).toBe('2027-01-01');
  });
});

describe('IPC defaults', () => {
  const area = (system: ProgressArea['system'], percent: number): ProgressArea => ({
    id: `a-${system}-${percent}`,
    system,
    floor: { en: 'G', ar: 'G' },
    zone: { en: 'A', ar: 'A' },
    percent
  });
  const report = (status: ProgressSubmission['status'], executedQty: number): ProgressSubmission => ({
    id: `r-${status}-${executedQty}`,
    projectId: 'p',
    areaId: 'a',
    boqItemId: 'b1',
    executedQty,
    reportedPercent: 0,
    reportedBy: 'e',
    reportedAt: '2026-11-01T00:00:00.000Z',
    status
  });
  const item = { id: 'b1', system: 'masonry' as const, qty: 200 };

  it('takes the measured quantity of approved progress reports only', () => {
    expect(progressQty(item, [report('approved', 30), report('approved', 12), report('pending', 50)], [])).toBe(42);
  });

  it('else applies the approved percent of the trade’s areas to the line', () => {
    expect(
      progressQty(item, [report('rejected', 99)], [area('masonry', 40), area('masonry', 60), area('hvac', 100)])
    ).toBe(100);
    expect(progressQty(item, [], [area('hvac', 100)])).toBe(0);
  });

  it('never starts below what was certified or past the approved quantity', () => {
    expect(defaultCumulativeQty(42.456, 10, 100)).toBe(42.46);
    expect(defaultCumulativeQty(5, 10, 100)).toBe(10);
    expect(defaultCumulativeQty(150, 10, 100)).toBe(100);
  });

  it('finds the advance in the payment terms and the percent that recovers it', () => {
    // The default schedule starts with a 40% advance.
    expect(projectAdvance(1_000_000, defaultPaymentSchedule)).toBe(400_000);
    // An approved increase billed as its own installment is not part of the advance base.
    const withIncrease = [...defaultPaymentSchedule, { label: { en: 'VO', ar: 'VO' }, percent: 0, amount: 100_000 }];
    expect(projectAdvance(1_100_000, withIncrease)).toBe(400_000);
    expect(projectAdvance(1_000_000, [])).toBe(0);
    expect(defaultRecoveryPercent(400_000, 1_000_000)).toBe(40);
    expect(defaultRecoveryPercent(0, 0)).toBe(0);
  });
});

describe('IPC chain', () => {
  it('hands on the last certificate’s retention and recovery, and what the consultant cut', () => {
    const first = {
      ...certificate({ lines: [line({ cumulativeQty: 20 })], advanceAmount: 1000, advanceRecoveryPercent: 10 }),
      certifiedNet: 700
    };
    // 1,000 gross, 100 retention, 100 recovered: 800 claimed, 700 certified.
    expect(carryFrom([first])).toEqual({ retention: 100, advanceRecovery: 100, uncertified: 100 });
    const second = {
      ...certificate({
        lines: [line({ previousQty: 20, previousAmount: 1000, cumulativeQty: 50 })],
        advanceAmount: 1000,
        advanceRecoveryPercent: 10,
        carry: carryFrom([first])
      }),
      certifiedNet: 1300
    };
    // 1,500 this period less 150 and 150: 1,200, plus the 100 claimed again; certified in full.
    expect(ipcFigures(second).due).toBe(1300);
    expect(carryFrom([first, second])).toEqual({ retention: 250, advanceRecovery: 250, uncertified: 0 });
    expect(carryFrom([])).toEqual({ retention: 0, advanceRecovery: 0, uncertified: 0 });
  });
});
