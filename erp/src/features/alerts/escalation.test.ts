import { describe, expect, it } from 'vitest';
import type { RoleId } from '../../types/domain';
import { approvalEscalations, ticketEscalations } from './escalation';

const holder = (role: RoleId) => ({ gm: 'emp-2', ceo: 'emp-1', maintenanceManager: 'emp-30' })[role as string] ?? '';
// UAE default: Monday to Friday, 08:00–17:00 Dubai time.
const calendar = { hours: { start: 8, end: 17, weekdays: [1, 2, 3, 4, 5] }, holidays: [] as string[] };
/** A Dubai wall-clock time. */
const dxb = (local: string) => new Date(`${local}:00+04:00`);
const waiting = (makerId: string, since: string) => ({
  kind: 'invoice' as const,
  id: makerId,
  code: 'DRF-1',
  makerId,
  since,
  link: '/x'
});

describe('ROL-05 escalation', () => {
  it('reaches the GM, the CEO when the GM asked, and never the maker', () => {
    const now = dxb('2026-12-10T12:00');
    const sent = approvalEscalations(
      [
        waiting('emp-13', '2026-12-07T12:00:00Z'),
        waiting('emp-2', '2026-12-07T12:00:00Z'),
        waiting('emp-13b', '2026-12-10T07:00:00Z')
      ],
      now,
      18,
      holder,
      calendar
    );
    expect(sent.map((e) => e.recipientId)).toEqual(['emp-2', 'emp-1']);
    expect(
      approvalEscalations(
        [waiting('emp-2', '2026-12-01')],
        now,
        2,
        (r) => (r === 'gm' || r === 'ceo' ? 'emp-2' : ''),
        calendar
      )
    ).toEqual([]);
  });

  it('counts working hours only: 16:30 with 2 hours is due 09:30 the next working day', () => {
    const r = [waiting('emp-13', dxb('2027-01-12T16:30').toISOString())];
    expect(approvalEscalations(r, dxb('2027-01-13T09:29'), 2, holder, calendar)).toEqual([]);
    const sent = approvalEscalations(r, dxb('2027-01-13T09:30'), 2, holder, calendar);
    expect(sent.map((e) => e.body.en)).toEqual([
      'Waiting 2 working hours. Escalated so it is decided; escalating approves nothing.'
    ]);
  });

  it('skips the weekend after a Friday and a public holiday', () => {
    const friday = [waiting('emp-13', dxb('2027-01-15T16:00').toISOString())];
    expect(approvalEscalations(friday, dxb('2027-01-17T20:00'), 2, holder, calendar)).toEqual([]);
    expect(approvalEscalations(friday, dxb('2027-01-18T09:00'), 2, holder, calendar)).toHaveLength(1);
    const holiday = { ...calendar, holidays: ['2027-01-18'] };
    expect(approvalEscalations(friday, dxb('2027-01-18T12:00'), 2, holder, holiday)).toEqual([]);
    expect(approvalEscalations(friday, dxb('2027-01-19T09:00'), 2, holder, holiday)).toHaveLength(1);
  });

  it('tells the Maintenance Manager when a ticket passes its SLA and the GM after working hours late', () => {
    const now = dxb('2026-12-10T14:00');
    const t = (slaDue: string, status = 'assigned') => ({ id: slaDue, code: 'TKT-1', status, slaDue });
    const sent = ticketEscalations(
      [
        t(dxb('2026-12-10T13:00').toISOString()),
        t(dxb('2026-12-10T09:00').toISOString()),
        t('2026-12-09T00:00:00Z', 'resolved')
      ],
      now,
      4,
      holder,
      calendar
    );
    expect(sent.map((e) => e.recipientId)).toEqual(['emp-30', 'emp-30', 'emp-2']);
    // Due Friday 16:00, now Monday 09:00: two working hours late, not 65.
    const weekend = ticketEscalations(
      [t(dxb('2026-12-11T16:00').toISOString())],
      dxb('2026-12-14T09:00'),
      4,
      holder,
      calendar
    );
    expect(weekend.map((e) => [e.recipientId, e.body.en])).toEqual([['emp-30', 'Late by 2 hours.']]);
  });
});
