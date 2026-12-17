import type { RoleId } from '../../types/domain';
import type { PredictionKind } from './types';

/** Call review is a maintenance / customer service task (never sales calls). */
export const canReviewAiCalls = (role: RoleId) =>
  role === 'ceo' || role === 'gm' || role === 'maintenanceManager' || role === 'customerServiceAgent';

export const predictionKinds: PredictionKind[] = ['projectDelay', 'budgetOverrun', 'stockShortage', 'cashFlowPressure'];

/**
 * Which predictive signals a role receives: the CEO and GM see all of them, the Project Manager the project risks,
 * Procurement the stock risk and the Accountant the cash-flow risk. The mock API filters by this, so a screen
 * cannot widen it.
 */
export function predictionKindsFor(role: RoleId): PredictionKind[] {
  if (role === 'ceo' || role === 'gm') return predictionKinds;
  if (role === 'projectManager') return ['projectDelay', 'budgetOverrun'];
  if (role === 'procurementOfficer' || role === 'procurementManager' || role === 'storekeeper')
    return ['stockShortage'];
  if (role === 'accountant') return ['cashFlowPressure'];
  return [];
}
export const canSeePredictiveAlerts = (role: RoleId) => predictionKindsFor(role).length > 0;
export const canReceiveFinancialAiAnswers = (role: RoleId) =>
  ![
    'procurementOfficer',
    'procurementManager',
    'storekeeper',
    'technicalManager',
    'technicalEngineer',
    'technician',
    'maintenanceManager',
    'customerServiceAgent'
  ].includes(role);
/** The CEO AI assistant (read-only questions over the records) is for the CEO and the GM only. */
export const canUseAssistant = (role: RoleId) => role === 'ceo' || role === 'gm';
