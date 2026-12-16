import { describe, expect, it } from 'vitest';
import { profileOf, profiles, timePolicy } from '../../data/hr';
import { employees } from '../../data/employees';
import { getRole } from '../../lib/permissions';
import type { AppNotification } from '../../types/domain';
import type { EmployeeProfile } from '../../types/backoffice';
import { hrMock } from '../../mocks/backofficeMock';
import { updateEmployee } from '../backoffice/engine';
import { computeAutomaticAlerts } from '../alerts/engine';
import { localToday } from '../service/amcTerms';
import { employeeEditSchema } from './schemas';
import { accrueLeave, setTimePolicy } from './timeEngine';
import { companyRestDays, contractTermsPatch, probationAlerts, probationEnd, withContractTerms } from './contractTerms';

const HR = getRole('hrManager').userId;
const SM = getRole('salesManager').userId;
const ctx = (actorId: string) => ({ actorId }) as Parameters<typeof hrMock.listProfiles>[1];

function editOf(id: string, more: Partial<Parameters<typeof updateEmployee>[1]> = {}) {
  const e = employees.find((x) => x.id === id)!;
  const p = profileOf(id)!;
  return {
    name: e.name.en,
    title: e.title.en,
    dept: e.dept,
    branch: e.branch,
    email: e.email,
    phone: e.phone,
    managerId: p.managerId,
    nationality: p.nationality.en,
    nationalId: p.nationalId,
    birthDate: p.birthDate,
    hireDate: '2026-01-31',
    contractType: 'permanent' as const,
    ...more
  };
}

describe('contract terms on the HR profile', () => {
  it('derives the probation end and the company rest days', () => {
    expect(probationEnd('2026-01-31', 1)).toBe('2026-02-28');
    expect(probationEnd('2026-01-31', 6)).toBe('2026-07-31');
    expect(probationEnd('2026-01-31', 0)).toBeUndefined();
    expect(probationEnd('2026-01-31')).toBeUndefined();
    expect(companyRestDays([1, 2, 3, 4, 5])).toEqual(['sun', 'sat']);
    expect(companyRestDays([1, 2, 3, 4, 5, 6])).toEqual(['sun']);
    expect(companyRestDays([0, 1, 2, 3, 4, 5, 6])).toEqual(['sun']);
    const read = withContractTerms(
      { ...profiles[0], noticeDays: undefined, weeklyRestDays: undefined },
      [1, 2, 3, 4, 5]
    );
    expect(read).toMatchObject({ noticeDays: 30, weeklyRestDays: ['sun', 'sat'], probationEnd: undefined });
  });

  it('checks each term as the backend does', () => {
    expect(() => contractTermsPatch({ probationMonths: 7 })).toThrow('hr.terms.err.probation');
    expect(() => contractTermsPatch({ mohreTransactionNo: 'ST-2231' })).toThrow('hr.terms.err.mohre');
    expect(() => contractTermsPatch({ nonCompeteMonths: 25 })).toThrow('hr.terms.err.nonCompete');
    expect(() => contractTermsPatch({ salesTarget: { amount: 0, period: 'monthly' } })).toThrow('hr.terms.err.target');
    expect(() => contractTermsPatch({ weeklyRestDays: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] })).toThrow(
      'hr.terms.err.restDays'
    );
    expect(contractTermsPatch({ mohreTransactionNo: ' st223102870ae ', noticeDays: null })).toEqual({
      mohreTransactionNo: 'ST223102870AE',
      noticeDays: 30
    });
    expect(contractTermsPatch({})).toEqual({});
    const form = employeeEditSchema.safeParse({
      ...Object.fromEntries(Object.entries(editOf(employees[3].id)).map(([k, v]) => [k, v ?? ''])),
      contractEnd: '',
      bankIban: '',
      probationMonths: '7',
      noticeDays: '30',
      mohreTransactionNo: '',
      annualLeaveDays: '',
      weeklyRestDays: ['sun'],
      nonCompeteMonths: '',
      salesTargetAmount: '1000',
      salesTargetPeriod: ''
    });
    expect(form.success).toBe(false);
    expect(form.error?.issues.map((i) => i.message)).toEqual(
      expect.arrayContaining(['hr.terms.err.probation', 'hr.terms.err.target'])
    );
  });

  it('HR saves the terms; a save without them keeps them; readers see them by role', async () => {
    const member = profiles.find((p) => p.managerId === SM)!;
    const id = member.employeeId;
    updateEmployee(
      id,
      editOf(id, {
        probationMonths: 6,
        noticeDays: 60,
        mohreTransactionNo: 'st223102870ae',
        annualLeaveDays: 35,
        weeklyRestDays: ['fri'],
        nonCompeteMonths: 12,
        salesTarget: { amount: 500000, period: 'quarterly' }
      }),
      HR
    );
    updateEmployee(id, editOf(id), HR);
    const read = async (actorId: string) =>
      ((await hrMock.listProfiles(undefined as never, ctx(actorId))) as EmployeeProfile[]).find(
        (p) => p.employeeId === id
      )!;
    const hr = await read(HR);
    expect(hr).toMatchObject({
      probationMonths: 6,
      probationEnd: '2026-07-31',
      noticeDays: 60,
      mohreTransactionNo: 'ST223102870AE',
      annualLeaveDays: 35,
      weeklyRestDays: ['fri'],
      nonCompeteMonths: 12,
      salesTarget: { amount: 500000, period: 'quarterly' }
    });
    const sm = await read(SM);
    expect(sm.salesTarget).toEqual({ amount: 500000, period: 'quarterly' });
    expect(sm.mohreTransactionNo).toBeUndefined();
    expect(sm.probationEnd).toBe('2026-07-31');
    expect((await read(getRole('gm').userId)).salesTarget).toBeUndefined();
    expect((await read(getRole('accountant').userId)).salesTarget?.amount).toBe(500000);

    updateEmployee(id, editOf(id, { salesTarget: null, probationMonths: null }), HR);
    expect((await read(HR)).salesTarget).toBeUndefined();
    expect((await read(HR)).probationEnd).toBeUndefined();
  });

  it('accrues the contract annual leave when set, the leave type days otherwise', () => {
    const [a, b] = profiles.filter((p) => !p.leaveDate).slice(10, 12);
    Object.assign(a, { hireDate: '2020-01-01', balances: { ...a.balances, annual: 0 }, annualLeaveDays: 36 });
    Object.assign(b, { hireDate: '2020-01-01', balances: { ...b.balances, annual: 0 }, annualLeaveDays: undefined });
    const was = timePolicy.leaveTypes;
    setTimePolicy({ leaveTypes: was.map((x) => (x.id === 'annual' ? { ...x, days: 24, accrual: 'monthly' } : x)) }, HR);
    accrueLeave(`${Number(localToday().slice(0, 4)) + 3}-06-10`);
    setTimePolicy({ leaveTypes: was }, HR);
    expect(a.balances.annual).toBe(3);
    expect(b.balances.annual).toBe(2);
    a.annualLeaveDays = undefined;
  });

  it('tells HR 14 days before the probation ends and on the day, once each', () => {
    const p = {
      ...profiles[5],
      employeeId: 'emp-probation-test',
      hireDate: '2026-03-15',
      probationMonths: 3,
      leaveDate: undefined
    } as EmployeeProfile;
    const name = () => ({ en: 'Test Person', ar: 'شخص تجريبي' });
    expect(probationAlerts([p], new Date('2026-05-31T12:00:00'), name)).toEqual([]); // 15 days before
    const first = probationAlerts([p], new Date('2026-06-05T12:00:00'), name);
    expect(first.map((a) => a.key)).toEqual(['probation-emp-probation-test-2026-06-15-14']);
    expect(first[0].title.en).toBe('Probation ends in 10 days: Test Person');
    expect(probationAlerts([p], new Date('2026-06-30T12:00:00'), name)).toEqual([]); // ended over a week ago
    expect(probationAlerts([{ ...p, probationMonths: 0 }], new Date('2026-06-05T12:00:00'), name)).toEqual([]);

    const inbox: AppNotification[] = [];
    const run = (at: string) =>
      computeAutomaticAlerts({
        now: new Date(at),
        tasks: [],
        projects: [],
        invoices: [],
        amcs: [],
        notifications: inbox,
        profiles: [p],
        leaves: []
      });
    ['2026-06-05T12:00:00', '2026-06-06T12:00:00', '2026-06-15T12:00:00', '2026-06-16T12:00:00'].forEach(run);
    const mine = inbox.filter((n) => n.id.includes('probation-emp-probation-test'));
    expect(mine.map((n) => n.id).sort()).toEqual([
      'auto-probation-emp-probation-test-2026-06-15-0',
      'auto-probation-emp-probation-test-2026-06-15-14'
    ]);
    expect(mine.every((n) => n.recipientId === HR)).toBe(true);
  });
});
