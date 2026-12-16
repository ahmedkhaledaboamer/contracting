import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projects } from '../../data/projects';
import { laborCosts } from '../../data/costing';
import { profileOf } from '../../data/hr';
import { costPostings, stockMovements } from '../../data/procurement';
import { inventory } from '../../data/inventory';
import { bills, pettyCash } from '../../data/finance';
import { journalEntries } from '../../data/accounting';
import { mayCall } from '../../lib/accessPolicy';
import { accountByKey, resetBooksForTests, syncLedger } from '../accounting/engine';
import { MONTHLY_PAID_HOURS } from '../../config/laborRates';
import type { Project } from '../../types/operations';
import { projectProfitabilityView } from '../projects/costing';
import { laborRateFor, reviewLabor, submitLabor } from './engine';
import { teamBlocker } from '../projects/team';

const PM = 'emp-12';
const TECH_MANAGER = 'emp-11';
const ENGINEER = 'emp-19';
const TECHNICIAN = 'emp-25';
const today = () => new Date().toISOString().slice(0, 10);

const live = () => projects.find((p) => p.status === 'execution' && !teamBlocker(p)) as Project;
const ledgerFor = (id: string) => journalEntries.find((e) => e.source === 'labor' && e.sourceId === id);

describe('labour timesheet', () => {
  beforeEach(() => {
    resetBooksForTests();
    syncLedger();
  });

  it('takes the hourly cost rate from the HR salary', () => {
    const profile = profileOf(TECHNICIAN)!;
    const rate = laborRateFor(TECHNICIAN);
    expect(rate.source).toBe('salary');
    expect(rate.rate).toBe(Math.round(((profile.basic + profile.allowances) / MONTHLY_PAID_HOURS) * 100) / 100);
  });

  it('submits hours, and posts them to the project cost and the ledger only when the PM approves', () => {
    const p = live();
    const before = p.budget.laborActual;
    const entry = submitLabor({ projectId: p.id, employeeId: TECHNICIAN, date: today(), hours: 8 }, TECH_MANAGER);
    expect(entry).toMatchObject({ status: 'submitted', rateSource: 'salary', submittedBy: TECH_MANAGER });
    expect(entry.code).toMatch(/^LAB-/);
    expect(entry.rate).toBe(laborRateFor(TECHNICIAN).rate);
    expect(entry.amount).toBe(Math.round(8 * entry.rate * 100) / 100);

    syncLedger();
    expect(ledgerFor(entry.id)).toBeUndefined();
    expect(p.budget.laborActual).toBe(before);
    const sources = { costPostings, stockMovements, inventory, laborCosts, pettyCash, bills };
    const lines = () => projectProfitabilityView(p, sources).categories.find((c) => c.key === 'labor')!.lines;
    expect(lines().some((l) => l.code === entry.code)).toBe(false);

    reviewLabor(entry.id, true, PM);
    expect(entry).toMatchObject({ status: 'posted', decidedBy: PM });
    expect(p.budget.laborActual).toBe(Math.round((before + entry.amount) * 100) / 100);
    expect(lines().some((l) => l.code === entry.code && l.amount === entry.amount)).toBe(true);

    syncLedger();
    const posted = ledgerFor(entry.id)!;
    expect(posted.status).toBe('posted');
    const debit = posted.lines.find((l) => l.debit > 0)!;
    const credit = posted.lines.find((l) => l.credit > 0)!;
    expect(debit).toMatchObject({ accountId: accountByKey('projectLabor').id, debit: entry.amount, projectId: p.id });
    expect(credit).toMatchObject({ accountId: accountByKey('salaries').id, credit: entry.amount });
    expect(() => reviewLabor(entry.id, true, PM)).toThrow('labour.err.notPending');
  });

  it('uses a typed-in rate, and rejects with a reason without posting', () => {
    const p = live();
    const entry = submitLabor(
      { projectId: p.id, employeeId: TECHNICIAN, date: today(), hours: 2.5, rate: 55, note: 'Overtime' },
      ENGINEER
    );
    expect(entry).toMatchObject({ rate: 55, amount: 137.5, rateSource: 'manual', source: 'timesheet' });
    expect(() => reviewLabor(entry.id, false, PM)).toThrow('labour.err.reason');
    reviewLabor(entry.id, false, PM, 'Hours were booked on another project');
    expect(entry).toMatchObject({ status: 'rejected', rejectReason: 'Hours were booked on another project' });
    syncLedger();
    expect(ledgerFor(entry.id)).toBeUndefined();
  });

  it('never lets the person who logged the hours approve them, and only the PM approves', () => {
    const p = live();
    const own = submitLabor({ projectId: p.id, employeeId: TECHNICIAN, date: today(), hours: 4 }, PM);
    expect(() => reviewLabor(own.id, true, PM)).toThrow('labour.err.ownEntry');
    expect(() => reviewLabor(own.id, true, TECH_MANAGER)).toThrow('labour.err.approver');
    reviewLabor(own.id, true, 'emp-2');
    expect(own.status).toBe('posted');
  });

  it('refuses invalid hours and future dates', () => {
    const p = live();
    const input = { projectId: p.id, employeeId: TECHNICIAN, date: today(), hours: 8 };
    expect(() => submitLabor({ ...input, hours: 0 }, PM)).toThrow('labour.err.hours');
    expect(() => submitLabor({ ...input, hours: 25 }, PM)).toThrow('labour.err.hours');
    expect(() => submitLabor({ ...input, date: '2999-01-01' }, PM)).toThrow('labour.err.date');
    expect(() => submitLabor({ ...input, employeeId: 'emp-999' }, PM)).toThrow('labour.err.employee');
  });

  it('follows the endpoint rules: site team and PM log, only the PM approves', () => {
    expect(mayCall('projectManager', 'projects', 'submitLabor', false)).toBe(true);
    expect(mayCall('technicalManager', 'projects', 'submitLabor', false)).toBe(true);
    expect(mayCall('technicalEngineer', 'projects', 'submitLabor', false)).toBe(true);
    expect(mayCall('salesEngineer', 'projects', 'submitLabor', false)).toBe(false);
    expect(mayCall('projectManager', 'projects', 'reviewLabor', false)).toBe(true);
    expect(mayCall('technicalManager', 'projects', 'reviewLabor', false)).toBe(false);
    expect(mayCall('salesEngineer', 'projects', 'listLabor', true)).toBe(false);
  });
});

describe('labour and the team-approval gate', () => {
  let p: Project;
  let saved: Project['teamAssignment'];
  beforeEach(() => {
    p = live();
    saved = p.teamAssignment;
  });
  afterEach(() => {
    p.teamAssignment = saved;
  });

  const pendingTeam = (): Project['teamAssignment'] => ({
    members: [],
    status: 'pending',
    proposedBy: PM,
    proposedAt: new Date().toISOString(),
    history: [{ action: 'proposed', by: PM, at: new Date().toISOString(), members: [] }]
  });

  it('refuses hours on a project whose team awaits the Technical Manager', () => {
    p.teamAssignment = pendingTeam();
    expect(() =>
      submitLabor({ projectId: p.id, employeeId: TECHNICIAN, date: today(), hours: 3 }, TECH_MANAGER)
    ).toThrow('projects.blocked.teamPending');
  });

  it('does not post submitted hours while the team is pending again', () => {
    const entry = submitLabor({ projectId: p.id, employeeId: TECHNICIAN, date: today(), hours: 3 }, TECH_MANAGER);
    p.teamAssignment = pendingTeam();
    expect(() => reviewLabor(entry.id, true, PM)).toThrow('projects.blocked.teamPending');
    expect(entry.status).toBe('submitted');
  });
});
