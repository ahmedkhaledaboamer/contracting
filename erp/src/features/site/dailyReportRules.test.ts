import { describe, expect, it } from 'vitest';
import type { SystemId } from '../../types/domain';
import type { DailyReport, DailyReportContent } from '../../types/site';
import {
  contentProblem,
  countsForManDays,
  isEditable,
  manDaysByProject,
  manpowerTotals,
  MAX_PHOTOS,
  reviewProblem,
  submitProblem
} from './dailyReportRules';

const TRADES: SystemId[] = ['concrete', 'masonry', 'electrical', 'plumbing'];
const content = (patch: Partial<DailyReportContent> = {}): DailyReportContent => ({
  weather: 'hot',
  temperature: 34,
  workingHours: 10,
  stoppageHours: 0,
  manpower: [
    { trade: 'concrete', own: 12, subcontractor: 0 },
    { trade: 'masonry', own: 0, subcontractor: 18, subcontractorName: 'Al Bayan Blockwork' }
  ],
  equipment: [
    { equipmentId: 'eqp-1', hours: 8 },
    { name: 'Concrete pump (supplier)', hours: 5 }
  ],
  activities: [{ trade: 'concrete', location: 'Block B – roof', description: 'Poured the roof slab' }],
  photos: [],
  ...patch
});
type Counted = Pick<DailyReport, 'projectId' | 'date' | 'status' | 'manpower'>;
const day = (projectId: string, date: string, status: DailyReport['status'], own: number, sub: number): Counted => ({
  projectId,
  date,
  status,
  manpower: [{ trade: 'concrete', own, subcontractor: sub }]
});

describe('daily report totals', () => {
  it('adds up the workers on site on the day, own and subcontractor', () => {
    expect(manpowerTotals(content().manpower)).toEqual({ own: 12, subcontractor: 18, total: 30 });
    expect(manpowerTotals([])).toEqual({ own: 0, subcontractor: 0, total: 0 });
  });

  it('counts man-days per project in the month from submitted and approved reports only', () => {
    const reports = [
      day('prj-1', '2026-12-01', 'approved', 10, 5),
      day('prj-1', '2026-12-02', 'submitted', 12, 6),
      day('prj-1', '2026-12-03', 'draft', 40, 0),
      day('prj-1', '2026-12-04', 'returned', 40, 0),
      day('prj-1', '2026-11-30', 'approved', 99, 0),
      day('prj-2', '2026-12-02', 'approved', 30, 20)
    ];
    expect(manDaysByProject(reports, '2026-12')).toEqual([
      { projectId: 'prj-2', reports: 1, manDays: 50, own: 30, subcontractor: 20 },
      { projectId: 'prj-1', reports: 2, manDays: 33, own: 22, subcontractor: 11 }
    ]);
    expect(manDaysByProject(reports, '2026-11')).toEqual([
      { projectId: 'prj-1', reports: 1, manDays: 99, own: 99, subcontractor: 0 }
    ]);
    expect(manDaysByProject([], '2026-12')).toEqual([]);
    expect(['draft', 'submitted', 'approved', 'returned'].map((s) => countsForManDays(s as never))).toEqual([
      false,
      true,
      true,
      false
    ]);
  });
});

describe('daily report content', () => {
  it('accepts a complete day', () => {
    expect(contentProblem(content(), TRADES)).toBeUndefined();
    expect(
      contentProblem(content({ stoppageHours: 2, stoppageReason: 'Sandstorm, crane stood down' }), TRADES)
    ).toBeUndefined();
  });

  it('needs the reason for a stoppage, within the working hours', () => {
    expect(contentProblem(content({ stoppageHours: 2 }), TRADES)).toBe('siteOps.daily.err.stoppageReason');
    expect(contentProblem(content({ stoppageHours: 11, stoppageReason: 'Rain' }), TRADES)).toBe(
      'siteOps.daily.err.hours'
    );
    expect(contentProblem(content({ workingHours: 25 }), TRADES)).toBe('siteOps.daily.err.hours');
  });

  it('refuses unknown weather, an impossible temperature, and empty or unknown lines', () => {
    expect(contentProblem(content({ weather: 'snow' as never }), TRADES)).toBe('siteOps.daily.err.weather');
    expect(contentProblem(content({ temperature: 75 }), TRADES)).toBe('siteOps.daily.err.temperature');
    expect(contentProblem(content({ manpower: [{ trade: 'concrete', own: 0, subcontractor: 0 }] }), TRADES)).toBe(
      'siteOps.daily.err.manpower'
    );
    expect(contentProblem(content({ manpower: [{ trade: 'concrete', own: 2.5, subcontractor: 0 }] }), TRADES)).toBe(
      'siteOps.daily.err.manpower'
    );
    expect(contentProblem(content({ manpower: [{ trade: 'roads', own: 3, subcontractor: 0 }] }), TRADES)).toBe(
      'siteOps.daily.err.manpower'
    );
    expect(contentProblem(content({ equipment: [{ name: ' ', hours: 4 }] }), TRADES)).toBe(
      'siteOps.daily.err.equipment'
    );
    expect(contentProblem(content({ equipment: [{ equipmentId: 'eqp-1', hours: 30 }] }), TRADES)).toBe(
      'siteOps.daily.err.equipment'
    );
    const twice = [
      { equipmentId: 'eqp-1', hours: 4 },
      { equipmentId: 'eqp-1', hours: 3 }
    ];
    expect(contentProblem(content({ equipment: twice }), TRADES)).toBe('siteOps.daily.err.equipment');
    expect(
      contentProblem(content({ activities: [{ trade: 'masonry', location: '', description: 'Blockwork' }] }), TRADES)
    ).toBe('siteOps.daily.err.activity');
    expect(contentProblem(content({ photos: Array(MAX_PHOTOS + 1).fill('data:image/png;base64,') }), TRADES)).toBe(
      'siteOps.daily.err.photos'
    );
    expect(contentProblem(content({ photos: ['data:image/jpeg;base64,/9j/4AAQ'] }), TRADES)).toBeUndefined();
    expect(contentProblem(content({ photos: ['javascript:alert(1)'] }), TRADES)).toBe('siteOps.daily.err.photos');
    expect(contentProblem(content({ photos: ['data:image/svg+xml;base64,PHN2Zz4='] }), TRADES)).toBe(
      'siteOps.daily.err.photos'
    );
    expect(contentProblem(content({ issues: 'x'.repeat(2001) }), TRADES)).toBe('siteOps.daily.err.tooLong');
  });
});

describe('daily report workflow', () => {
  it('is written while it is a draft or returned', () => {
    expect(['draft', 'submitted', 'approved', 'returned'].map((s) => isEditable(s as never))).toEqual([
      true,
      false,
      false,
      true
    ]);
  });

  it('is submitted with the workers and an activity, or as a day lost entirely', () => {
    expect(submitProblem(content())).toBeUndefined();
    expect(submitProblem(content({ activities: [] }))).toBe('siteOps.daily.err.noActivity');
    expect(submitProblem(content({ manpower: [] }))).toBe('siteOps.daily.err.noManpower');
    expect(
      submitProblem(content({ manpower: [], activities: [], stoppageHours: 10, stoppageReason: 'Heavy rain' }))
    ).toBeUndefined();
  });

  it('is approved or returned by someone other than its author, and only once submitted', () => {
    const submitted = { status: 'submitted' as const, authorId: 'emp-19' };
    expect(reviewProblem(submitted, 'emp-12', true)).toBeUndefined();
    expect(reviewProblem(submitted, 'emp-12', false, 'Add the blockwork gang')).toBeUndefined();
    expect(reviewProblem(submitted, 'emp-19', true)).toBe('siteOps.daily.err.ownReport');
    expect(reviewProblem(submitted, 'emp-12', false, ' ')).toBe('siteOps.err.reason');
    expect(reviewProblem(submitted, 'emp-12', false, 'x'.repeat(2001))).toBe('siteOps.daily.err.tooLong');
    expect(reviewProblem({ ...submitted, status: 'draft' }, 'emp-12', true)).toBe('siteOps.daily.err.notSubmitted');
    expect(reviewProblem({ ...submitted, status: 'approved' }, 'emp-12', false, 'Late')).toBe(
      'siteOps.daily.err.notSubmitted'
    );
  });
});
