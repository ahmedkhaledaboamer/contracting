import { describe, expect, it } from 'vitest';
import { departmentKpiRows, departmentReportRoute } from './departmentRisk';

describe('department performance and risk alerts', () => {
  it('attaches each risk signal to its department with the highest level', () => {
    const rows = departmentKpiRows(
      [
        { dept: 'projects', score: 70, value: 70, trend: -2 },
        { dept: 'procurement', score: 90, value: 90, trend: 1 },
        { dept: 'hr', score: 95, value: 95, trend: 0 }
      ],
      [
        { kind: 'projectDelay', level: 'medium' },
        { kind: 'budgetOverrun', level: 'high' },
        { kind: 'stockShortage', level: 'low' },
        { kind: 'cashFlowPressure', level: 'high' }
      ]
    );
    expect(rows[0]).toMatchObject({ dept: 'projects', risks: 2, highRisks: 1, topLevel: 'high' });
    expect(rows[1]).toMatchObject({ dept: 'procurement', risks: 1, topLevel: 'low' });
    expect(rows[2]).toMatchObject({ dept: 'hr', risks: 0, topLevel: undefined });
  });

  it('drills each department down to its report', () => {
    expect(departmentReportRoute.hr).toBe('/hr/reports');
    expect(departmentReportRoute.procurement).toBe('/procurement/supplier-delays');
  });
});
