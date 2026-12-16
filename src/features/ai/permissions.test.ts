import { describe, expect, it } from 'vitest';
import type { RoleId } from '../../types/domain';
import { canReviewAiCalls, canSeePredictiveAlerts, predictionKindsFor } from './permissions';

const roles: RoleId[] = [
  'ceo',
  'gm',
  'salesManager',
  'salesEngineer',
  'marketingManager',
  'presalesEngineer',
  'technicalManager',
  'projectManager',
  'accountant',
  'procurementOfficer',
  'hrManager',
  'maintenanceEngineer',
  'technician',
  'technicalEngineer',
  'procurementManager',
  'maintenanceManager',
  'customerServiceAgent'
];

describe('AI feature role visibility', () => {
  it('shows predictive alerts to management, the PM, procurement and accounts, each for their own risks', () => {
    expect(roles.filter(canSeePredictiveAlerts)).toEqual([
      'ceo',
      'gm',
      'projectManager',
      'accountant',
      'procurementOfficer',
      'procurementManager'
    ]);
    expect(predictionKindsFor('projectManager')).toEqual(['projectDelay', 'budgetOverrun']);
    expect(predictionKindsFor('procurementOfficer')).toEqual(['stockShortage']);
    expect(predictionKindsFor('accountant')).toEqual(['cashFlowPressure']);
    expect(predictionKindsFor('salesEngineer')).toEqual([]);
  });

  it('shows call review only to service staff, CEO and GM', () => {
    expect(roles.filter(canReviewAiCalls)).toEqual(['ceo', 'gm', 'maintenanceManager', 'customerServiceAgent']);
  });
});
