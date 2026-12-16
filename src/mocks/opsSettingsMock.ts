import type { MockImplementation } from '../lib/api/contract';
import type { insightsContract } from '../features/insights/repository';
import { accounts } from '../data/accounting';
import {
  appSettings,
  automationSettings,
  featureToggles,
  financeSettings,
  integrationSettings,
  leadScoring,
  paymentSchedule,
  projectTemplates,
  sequences,
  taxRates,
  updateSequence
} from '../data/settings';
import {
  automationError,
  scoreWeightsError,
  financeError,
  integrationFields,
  isMasked,
  leadScoringError,
  maskSecret,
  mailServerKnown,
  safeHostName,
  safeProviderUrl,
  secretBoundTo,
  missingIntegrationFields,
  projectTemplatesError,
  scheduleError,
  serviceError,
  mergeBusinessHours
} from '../features/settings/opsRules';
import { integrationFeature } from '../config/settingsDefaults';
import { MockHttpError } from './createHandlers';
import { requireFeature } from './features';

type OpsSettingsEndpoints =
  | 'settings'
  | 'setSequencePrefix'
  | 'setAppSettings'
  | 'setFeatureToggles'
  | 'setPaymentSchedule'
  | 'setAutomation'
  | 'setLeadScoring'
  | 'setProjectTemplates'
  | 'setFinanceSettings'
  | 'integrations'
  | 'saveIntegration'
  | 'testIntegration';

/** A rule broken: 409 with the translation key, so the screen shows the reason (as the engines' rules do). */
function refuse(error: string | null) {
  if (error) throw new MockHttpError(409, error);
}

const cashAccounts = () => {
  const parent = accounts.find((a) => a.code === '1100');
  return accounts
    .filter((a) => a.parentId === parent?.id && a.active && !a.isHeader && a.systemKey !== 'pettyCash')
    .map((a) => ({ id: a.id, code: a.code, name: a.name }));
};

/** A provider whose feature Settings › Features has off is not set up or tested (the screen hides it too). */
const integrationOf = (id: string) => {
  const row = integrationSettings.find((x) => x.id === id);
  if (!row) throw new MockHttpError(404, 'common.notFound');
  const feature = integrationFeature[row.id];
  if (feature) requireFeature(feature);
  return row;
};

/** Settings › Approvals, Automation, Service & SLA, Finance & tax and Integrations. */
export const opsSettingsMock: Pick<MockImplementation<typeof insightsContract>, OpsSettingsEndpoints> = {
  settings: () => ({
    sequences,
    taxRates,
    appSettings,
    paymentSchedule,
    automation: automationSettings,
    finance: financeSettings,
    cashAccounts: cashAccounts(),
    features: featureToggles,
    leadScoring,
    projectTemplates
  }),
  setSequencePrefix: (input) => {
    updateSequence(input);
    return null;
  },
  setAppSettings: (input) => {
    const { businessHours: change, slaHours, holidays, ...rest } = input;
    const businessHours = change && mergeBusinessHours(appSettings.businessHours, change);
    refuse(serviceError({ ...input, ...(businessHours ? { businessHours } : {}) }));
    Object.assign(appSettings, rest);
    if (businessHours) Object.assign(appSettings.businessHours, businessHours);
    if (slaHours) Object.assign(appSettings.slaHours, slaHours);
    if (holidays) appSettings.holidays = [...holidays].sort((a, b) => a.date.localeCompare(b.date));
    return null;
  },
  setFeatureToggles: (input) => {
    Object.entries(input).forEach(([id, on]) => {
      if (!(id in featureToggles) || typeof on !== 'boolean') throw new MockHttpError(422, 'validation.invalid');
    });
    Object.assign(featureToggles, input);
    return null;
  },
  setPaymentSchedule: ({ milestones }) => {
    refuse(scheduleError(milestones));
    paymentSchedule.splice(0, paymentSchedule.length, ...structuredClone(milestones));
    return null;
  },
  setAutomation: (input) => {
    refuse(automationError(input));
    refuse(scoreWeightsError({ ...automationSettings, ...input }));
    Object.assign(automationSettings, structuredClone(input));
    return null;
  },
  setLeadScoring: (input) => {
    const next = { ...leadScoring, ...input, weights: { ...leadScoring.weights, ...input.weights } };
    refuse(leadScoringError(next));
    Object.assign(leadScoring, structuredClone(next));
    return null;
  },
  setProjectTemplates: ({ templates }) => {
    refuse(projectTemplatesError(templates));
    projectTemplates.splice(0, projectTemplates.length, ...structuredClone(templates));
    return null;
  },
  setFinanceSettings: (input) => {
    refuse(financeError(input));
    const known = new Set(cashAccounts().map((a) => a.id));
    if (input.receiptAccountIds?.some((id) => !known.has(id))) refuse('settings.finance.err.noAccount');
    // ACC-07: credit control may come in part; the rest stays as saved.
    const creditControl = input.creditControl && {
      ...financeSettings.creditControl,
      ...input.creditControl,
      eclRates: { ...financeSettings.creditControl.eclRates, ...input.creditControl.eclRates }
    };
    Object.assign(financeSettings, structuredClone({ ...input, ...(creditControl ? { creditControl } : {}) }));
    return null;
  },
  integrations: () => integrationSettings,
  saveIntegration: ({ id, fields }) => {
    const row = integrationOf(id);
    const next: Record<string, string> = {};
    // S-4: only public servers; a changed server or account drops the stored secrets.
    integrationFields[row.id].forEach(({ key }) => {
      const value = (fields[key] ?? '').trim();
      if (!value) return;
      if (
        (key === 'host' && !safeHostName(value)) ||
        ((key === 'serverUrl' || key === 'apiUrl') && !safeProviderUrl(value))
      )
        throw new MockHttpError(422, 'settings.integrations.err.host');
    });
    const moved = secretBoundTo.some((key) => key in row.fields && (fields[key] ?? '').trim() !== row.fields[key]);
    integrationFields[row.id].forEach((field) => {
      if (field.readOnly) return;
      const typed = (fields[field.key] ?? '').trim();
      // A secret is never stored or returned as typed: only its mask is kept. Empty (or the mask) keeps the old one.
      if (field.secret)
        next[field.key] = typed && !isMasked(typed) ? maskSecret(typed) : moved ? '' : (row.fields[field.key] ?? '');
      else next[field.key] = typed;
    });
    next.webhookUrl = row.id === 'paymentGateway' ? 'https://api.example.com/webhooks/payments' : '';
    row.fields = next;
    row.status = 'notConnected';
    row.error = undefined;
    return row;
  },
  testIntegration: ({ id }) => {
    const row = integrationOf(id);
    const missing = missingIntegrationFields(row.id, row.fields);
    row.testedAt = new Date().toISOString();
    if (missing.length) {
      row.status = 'error';
      row.error = 'settings.integrations.err.missing';
    } else if (row.id === 'email' && !mailServerKnown(row.fields)) {
      row.status = 'error';
      row.error = 'settings.integrations.err.server';
    } else {
      // INT-02: only the email account can be tried for real; the others wait for their provider's connection.
      // E-invoicing goes through the simulated (queued) provider driver, which the backend accepts as connected in
      // development only (local/testing); in production it stays unverified until the provider's driver is written.
      row.status = row.id === 'email' || row.id === 'eInvoicing' ? 'connected' : 'unverified';
      row.error = undefined;
      row.lastSyncAt = row.testedAt;
    }
    return row;
  }
};
