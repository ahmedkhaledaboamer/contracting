import { describe, expect, it } from 'vitest';
import type { HseIncident, IncidentDetails, PermitToWork } from '../../types/site';
import {
  activePermitCount,
  closeProblem,
  daysSinceLostTime,
  incidentDay,
  incidentProblem,
  nearMissCount,
  openIncidentCount,
  permitDecisionProblem,
  permitState,
  permitWindowProblem,
  statusAfterUpdate
} from './hseRules';

const NOW = Date.parse('2026-12-15T10:00:00Z'); // 14:00 in Dubai
type Counted = Pick<HseIncident, 'kind' | 'occurredAt' | 'projectId' | 'status'>;
const incident = (kind: HseIncident['kind'], occurredAt: string, projectId = 'prj-1', status = 'closed'): Counted => ({
  kind,
  occurredAt,
  projectId,
  status: status as HseIncident['status']
});
const details = (patch: Partial<IncidentDetails> = {}): IncidentDetails => ({
  occurredAt: '2026-12-14T06:30:00Z',
  kind: 'firstAid',
  severity: 'low',
  location: 'Block A, level 2',
  description: 'Cut to the hand while cutting blocks',
  personsInjured: 1,
  lostDays: 0,
  ...patch
});
const permit = (status: PermitToWork['status'], validFrom: string, validTo: string) => ({ status, validFrom, validTo });

describe('safety figures', () => {
  const incidents = [
    incident('lostTime', '2026-09-10T08:00:00Z', 'prj-1'),
    // 01:00 on 20 November in Dubai, still the 19th in UTC.
    incident('lostTime', '2026-11-19T21:00:00Z', 'prj-2'),
    incident('firstAid', '2026-12-10T07:00:00Z', 'prj-1', 'open'),
    incident('nearMiss', '2026-12-01T05:00:00Z', 'prj-3', 'investigating'),
    incident('nearMiss', '2026-11-30T21:30:00Z', 'prj-1'),
    incident('nearMiss', '2026-11-29T09:00:00Z', 'prj-2')
  ];

  it('counts the days since the last lost-time injury, company-wide or on one project', () => {
    expect(incidentDay(incidents[1])).toBe('2026-11-20');
    expect(daysSinceLostTime(incidents, '2026-12-15')).toBe(25);
    expect(daysSinceLostTime(incidents, '2026-12-15', 'prj-1')).toBe(96);
    expect(daysSinceLostTime(incidents, '2026-12-15', 'prj-3')).toBeNull();
    expect(daysSinceLostTime(incidents, '2026-11-20', 'prj-2')).toBe(0);
  });

  it('counts the incidents still open and the near misses of a month, by Dubai days', () => {
    expect(openIncidentCount(incidents)).toBe(2);
    expect(nearMissCount(incidents, '2026-12')).toBe(2);
    expect(nearMissCount(incidents, '2026-11')).toBe(1);
  });
});

describe('permits to work', () => {
  it('shows an approved permit active inside its window and expired after it', () => {
    const window = ['2026-12-15T03:00:00Z', '2026-12-15T13:00:00Z'] as const;
    expect(permitState(permit('approved', ...window), Date.parse('2026-12-15T02:59:00Z'))).toBe('approved');
    expect(permitState(permit('approved', ...window), NOW)).toBe('active');
    expect(permitState(permit('approved', ...window), Date.parse('2026-12-15T13:01:00Z'))).toBe('expired');
    expect(permitState(permit('requested', ...window), NOW)).toBe('requested');
    expect(permitState(permit('requested', ...window), Date.parse('2026-12-16T00:00:00Z'))).toBe('expired');
    expect(permitState(permit('closed', ...window), NOW)).toBe('closed');
    expect(permitState(permit('rejected', ...window), NOW)).toBe('rejected');
    const permits = [
      permit('approved', ...window),
      permit('approved', '2026-12-16T03:00:00Z', '2026-12-16T13:00:00Z'),
      permit('requested', ...window),
      permit('closed', ...window)
    ];
    expect(activePermitCount(permits, NOW)).toBe(1);
  });

  it('allows a window of up to seven days that has not ended yet', () => {
    expect(permitWindowProblem('2026-12-15T03:00:00Z', '2026-12-15T13:00:00Z', NOW)).toBeUndefined();
    expect(permitWindowProblem('2026-12-15T03:00:00Z', '2026-12-22T03:00:00Z', NOW)).toBeUndefined();
    expect(permitWindowProblem('2026-12-15T03:00:00Z', '2026-12-22T03:01:00Z', NOW)).toBe(
      'siteOps.hse.err.windowLength'
    );
    expect(permitWindowProblem('2026-12-15T13:00:00Z', '2026-12-15T13:00:00Z', NOW)).toBe(
      'siteOps.hse.err.windowOrder'
    );
    expect(permitWindowProblem('2026-12-14T03:00:00Z', '2026-12-15T09:00:00Z', NOW)).toBe('siteOps.hse.err.windowPast');
    expect(permitWindowProblem('tomorrow', '2026-12-15T09:00:00Z', NOW)).toBe('siteOps.err.date');
  });

  it('is approved or rejected by someone other than the requester, before its window ends', () => {
    const request = { status: 'requested' as const, requestedBy: 'emp-19', validTo: '2026-12-15T13:00:00Z' };
    expect(permitDecisionProblem(request, 'emp-12', true, NOW)).toBeUndefined();
    expect(permitDecisionProblem(request, 'emp-12', false, NOW, 'No fire watch named')).toBeUndefined();
    expect(permitDecisionProblem(request, 'emp-19', true, NOW)).toBe('siteOps.hse.err.ownPermit');
    expect(permitDecisionProblem(request, 'emp-12', false, NOW, '')).toBe('siteOps.err.reason');
    expect(permitDecisionProblem(request, 'emp-12', true, Date.parse('2026-12-15T14:00:00Z'))).toBe(
      'siteOps.hse.err.windowPast'
    );
    expect(permitDecisionProblem({ ...request, status: 'approved' }, 'emp-12', true, NOW)).toBe(
      'siteOps.hse.err.notRequested'
    );
  });
});

describe('incident reports', () => {
  it('accepts an incident that has happened, with the people hurt and the days lost that fit its kind', () => {
    expect(incidentProblem(details(), NOW)).toBeUndefined();
    expect(incidentProblem(details({ kind: 'lostTime', personsInjured: 1, lostDays: 4 }), NOW)).toBeUndefined();
    expect(incidentProblem(details({ kind: 'nearMiss', personsInjured: 0 }), NOW)).toBeUndefined();
    expect(incidentProblem(details({ occurredAt: '2026-12-15T10:30:00Z' }), NOW)).toBe('siteOps.err.futureDate');
    expect(incidentProblem(details({ kind: 'nearMiss' }), NOW)).toBe('siteOps.hse.err.nearMissInjured');
    expect(incidentProblem(details({ personsInjured: 0 }), NOW)).toBe('siteOps.hse.err.injured');
    expect(incidentProblem(details({ kind: 'lostTime' }), NOW)).toBe('siteOps.hse.err.lostDays');
    expect(incidentProblem(details({ lostDays: 2 }), NOW)).toBe('siteOps.hse.err.lostDays');
    expect(incidentProblem(details({ personsInjured: 1.5 }), NOW)).toBe('validation.invalid');
    expect(incidentProblem(details({ location: 'A' }), NOW)).toBe('siteOps.hse.err.location');
    expect(incidentProblem(details({ description: 'Cut' }), NOW)).toBe('siteOps.hse.err.description');
    expect(incidentProblem(details({ rootCause: 'x'.repeat(2001) }), NOW)).toBe('siteOps.hse.err.tooLong');
  });

  it('moves to investigating with a root cause or an action, and closes only with the corrective action', () => {
    expect(statusAfterUpdate('open', {})).toBe('open');
    expect(statusAfterUpdate('open', { rootCause: 'Gloves not worn' })).toBe('investigating');
    expect(statusAfterUpdate('investigating', {})).toBe('investigating');
    expect(closeProblem({ status: 'investigating', correctiveAction: 'Cut-resistant gloves issued' })).toBeUndefined();
    expect(closeProblem({ status: 'open', correctiveAction: ' ' })).toBe('siteOps.hse.err.correctiveAction');
    expect(closeProblem({ status: 'closed', correctiveAction: 'Done before' })).toBe('siteOps.hse.err.closed');
  });
});
