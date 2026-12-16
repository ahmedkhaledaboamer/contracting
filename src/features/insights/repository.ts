import type { DataAccessEntry } from '../security/dataAccess';
import type { ProjectTemplate } from '../../config/settingsDefaults';
import type { ExportEvent } from '../../lib/exportTable';
import type { AppNotification, BranchId, DeptId, L } from '../../types/domain';
import type { SavedReport } from '../../types/backoffice';
import type {
  AppSettings,
  AutomationSettings,
  LeadScoringSettings,
  FinanceSettings,
  IntegrationSettings,
  Sequence,
  SequencePatch,
  TaxRate
} from '../../data/settings';
import type { FeatureToggles, IntegrationId } from '../../config/settingsDefaults';
import type { PaymentMilestone } from '../../types/records';
import type { DateRange } from '../../store/filtersSlice';
import type { DashboardData } from '../dashboard/buildDashboard';
import type { companyFigures } from '../backoffice/metrics';
import type { CalendarEntry } from '../../types/records';
import type { AlertsLog } from '../alerts/engine';
import type { AuditLogEntry } from '../security/audit';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  alertsLogKeys,
  notificationKeys,
  notificationPrefKeys,
  pushDeviceKeys,
  reportScheduleKeys,
  savedReportKeys,
  settingsKeys,
  clientKeys,
  supplierKeys,
  inventoryKeys,
  employeeKeys,
  profileKeys,
  projectKeys,
  invoiceKeys,
  payKeys
} from '../../lib/api/queryKeys';
import type { NotificationPrefs } from './notificationPrefs';
import type { PushDevice, PushDevices, PushSubscriptionInput } from './pushDevices';
import type { ReportSchedule, ReportScheduleInput } from './reportSchedules';
import type { ImportDryRun, ImportEntity, ImportMapping, ExistingImportRecord } from '../migration/contracts';
import type { ImportBatch } from '../migration/store';
import type { BudgetReport } from '../../types/budgetReport';
import type { ActiveSession, BackupEntry, CompanyProfile, SecuritySettings } from '../../data/systemSettings';
import type { CompanyProfileInput } from '../settings/rules';
import type {
  DocumentAssetSlot,
  DocumentAssets,
  DocumentKind,
  DocumentTemplateView,
  TemplateContent
} from '../settings/documentTemplates';
import type { LegalTextEntry, LegalTextKind, LegalTextView } from '../settings/legalTexts';
import type { UploadedFile } from '../../utils/readUpload';
import type { SensitiveChange } from '../security/sensitiveChanges';
import { sensitiveChangeKeys } from '../security/repository';
import {
  accountingKeys,
  backupKeys,
  companyProfileKeys,
  documentAssetKeys,
  legalTextKeys,
  documentTemplateKeys,
  securitySettingsKeys,
  sessionKeys,
  leadKeys,
  dealKeys
} from '../../lib/api/queryKeys';

/** Everything GET /settings returns: numbering, tax, application, approvals, automation and finance settings. */
export interface SettingsBundle {
  sequences: Sequence[];
  taxRates: TaxRate[];
  appSettings: AppSettings;
  paymentSchedule: PaymentMilestone[];
  automation: AutomationSettings;
  finance: FinanceSettings;
  /** Cash and bank accounts of the chart of accounts that can receive customer payments. */
  cashAccounts: { id: string; code: string; name: L }[];
  /** Settings › Features: what the approved requirements keep off until the client turns it on. */
  features: FeatureToggles;
  /** Lead scoring weights, grades and response time. */
  leadScoring: LeadScoringSettings;
  /** The phases new projects start from. */
  projectTemplates: ProjectTemplate[];
}

import {
  dashboardKeys as settingsDashboardKeys,
  figuresKeys as settingsFiguresKeys,
  fixedListKeys,
  salesTargetKeys,
  teamKeys as settingsTeamKeys,
  templateKeys
} from '../../lib/api/queryKeys';
import type {
  FixedListId,
  FixedLists,
  ListItem,
  ListItemChanges,
  MessageTemplate,
  SalesTargetSettings,
  TargetValues,
  TemplateChannel,
  TemplateInput,
  TemplateSample
} from '../../types/settings';
import type { IssuedPdf } from '../documents/issuedPdf';

export const insightsContract = {
  /** DASH-01: `dept`, `pm` and `owner` are optional filters; leave them out for the whole company. */
  dashboard: read<
    DashboardData,
    { range: DateRange; branch: 'all' | BranchId; dept?: DeptId; pm?: string; owner?: string }
  >('/insights/dashboard'),
  figures: read<ReturnType<typeof companyFigures>, { branch: 'all' | BranchId }>('/insights/figures'),
  calendar: read<CalendarEntry[]>('/insights/calendar'),
  notifications: read<AppNotification[]>('/notifications'),
  /** The caller's own notification preferences. */
  notificationPrefs: read<NotificationPrefs>('/notifications/preferences'),
  setNotificationPrefs: write<NotificationPrefs, NotificationPrefs>('PUT', '/notifications/preferences', [
    notificationPrefKeys.all,
    notificationKeys.all
  ]),
  /** INT-01: the VAPID public key (null: push not set up) and the caller's own browsers with push on. */
  pushDevices: read<PushDevices>('/notifications/push'),
  /** INT-01: this browser's push subscription (PushSubscription.toJSON()), for the caller. */
  subscribePush: write<PushDevice, PushSubscriptionInput>('POST', '/notifications/push/devices', [pushDeviceKeys.all]),
  unsubscribePush: write<null, { id: string }>('DELETE', '/notifications/push/devices/:id', [pushDeviceKeys.all]),
  /** Marks notifications read for the signed-in person (`all`: every one addressed to them). */
  markNotificationsRead: write<{ ok: boolean }, { ids?: string[]; all?: boolean }>('POST', '/notifications/read', []),
  /** T-06: a page that failed in the browser, for the server's log. Where and what, never what was on the page. */
  reportError: write<{ ok: boolean }, { message: string; page?: string; requestId?: string }>(
    'POST',
    '/client-errors',
    []
  ),
  /** RPT-01: the period against the same length of time before it, and each open project against its budget. */
  budgetReport: read<BudgetReport, { from: string; to: string }>('/insights/budget-report'),
  /** RPT-01: the same as a bilingual PDF; logged as an export. */
  budgetReportPdf: read<IssuedPdf, { from: string; to: string }>('/insights/budget-report/pdf'),
  alertsLog: read<AlertsLog>('/insights/alerts-log'),
  /** Event integrity: who viewed or exported sensitive data, and every read of the external auditor. */
  dataAccessLog: read<DataAccessEntry[]>('/insights/data-access'),
  /** Who changed what, across the modules: CEO, GM and the System Administrator. */
  listAuditLog: read<AuditLogEntry[]>('/insights/audit-log'),
  settings: read<SettingsBundle>('/settings'),
  listReports: read<SavedReport[]>('/insights/reports'),
  saveReport: write<SavedReport, SavedReport>('POST', '/insights/reports', [savedReportKeys.all]),
  /** SEC-05: every export is logged (lib/exportTable.ts `onExport`, registered in App.tsx). */
  logExport: write<{ ok: boolean }, ExportEvent>('POST', '/insights/exports', [alertsLogKeys.all]),
  /** Renames a saved report or replaces its layout. */
  updateReport: write<SavedReport, SavedReport>('PUT', '/insights/reports/:id', [savedReportKeys.all]),
  deleteReport: write<null, { id: string }>('DELETE', '/insights/reports/:id', [savedReportKeys.all]),
  /** RPT-01: reports sent daily, weekly or monthly to staff who may read them. */
  listReportSchedules: read<ReportSchedule[]>('/insights/report-schedules'),
  saveReportSchedule: write<ReportSchedule, ReportScheduleInput>('POST', '/insights/report-schedules', [
    reportScheduleKeys.all
  ]),
  updateReportSchedule: write<ReportSchedule, ReportScheduleInput & { id: string }>(
    'PUT',
    '/insights/report-schedules/:id',
    [reportScheduleKeys.all]
  ),
  deleteReportSchedule: write<null, { id: string }>('DELETE', '/insights/report-schedules/:id', [
    reportScheduleKeys.all
  ]),
  dryRunImport: write<
    ImportDryRun,
    { entity: ImportEntity; csv: string; mapping: ImportMapping; existing: ExistingImportRecord[] }
  >('POST', '/settings/data-import/dry-run', []),
  applyImport: write<ImportBatch, { dryRun: ImportDryRun }>('POST', '/settings/data-import/apply', [
    settingsKeys.all,
    clientKeys.all,
    supplierKeys.all,
    inventoryKeys.all,
    employeeKeys.all,
    profileKeys.all,
    projectKeys.all,
    invoiceKeys.all,
    payKeys.all
  ]),

  /** Prefix, width and yearly reset of a document sequence (Settings › Finance & tax › Document numbering). */
  setSequencePrefix: write<null, SequencePatch>('PATCH', '/settings/sequences/:id', [settingsKeys.all]),
  /** Default installments of a new quotation; the percentages must total 100. */
  setPaymentSchedule: write<null, { milestones: PaymentMilestone[] }>('PUT', '/settings/payment-schedule', [
    settingsKeys.all
  ]),
  /** Reminder, escalation and link timings; the scheduled checks use them on their next run. */
  setAutomation: write<null, Partial<AutomationSettings>>('PATCH', '/settings/automation', [
    settingsKeys.all,
    notificationKeys.all,
    alertsLogKeys.all
  ]),
  /** How leads are scored and graded, and how fast Sales answers them. */
  setLeadScoring: write<null, Partial<LeadScoringSettings>>('PATCH', '/settings/lead-scoring', [
    settingsKeys.all,
    leadKeys.all,
    dealKeys.all
  ]),
  /** The phase templates of new projects. */
  setProjectTemplates: write<null, { templates: ProjectTemplate[] }>('PUT', '/settings/project-templates', [
    settingsKeys.all
  ]),
  /** Accepted payment methods, receipt accounts and invoice due days. */
  setFinanceSettings: write<null, Partial<FinanceSettings>>('PATCH', '/settings/finance', [settingsKeys.all]),
  /** Settings › Integrations. Secret fields come back masked. */
  integrations: read<IntegrationSettings[]>('/settings/integrations'),
  /** Saves an integration's fields; an empty secret keeps the one on file. */
  saveIntegration: write<IntegrationSettings, { id: IntegrationId; fields: Record<string, string> }>(
    'PUT',
    '/settings/integrations/:id',
    [settingsKeys.all]
  ),
  /** Tests the saved connection (mock until the backend connects the chosen provider). */
  testIntegration: write<IntegrationSettings, { id: IntegrationId }>('POST', '/settings/integrations/:id/test', [
    settingsKeys.all
  ]),
  setTaxRate: write<null, { country: string; rate: number }>('PATCH', '/settings/tax-rates/:country', [
    settingsKeys.all
  ]),
  setAppSettings: write<null, Partial<AppSettings>>('PATCH', '/settings/application', [settingsKeys.all]),
  /** Settings › Features: turns features on or off, only the ones sent. */
  setFeatureToggles: write<null, Partial<FeatureToggles>>('PATCH', '/settings/features', [settingsKeys.all]),

  /** Settings › Company profile: the seller on invoices, quotations and customer pages. */
  companyProfile: read<CompanyProfile>('/settings/company'),
  /** Replaces the profile; the TRN is shared with the accounting settings. */
  setCompanyProfile: write<CompanyProfile, CompanyProfileInput>('PUT', '/settings/company', [
    companyProfileKeys.all,
    accountingKeys.all
  ]),
  /** INT-03: each official PDF's template (header, footer, terms, optional parts), its versions and the change waiting. */
  documentTemplates: read<DocumentTemplateView[]>('/settings/document-templates'),
  /** INT-03: the change waits for the CEO or GM; approved, it becomes the next version. */
  proposeDocumentTemplate: write<SensitiveChange, { kind: DocumentKind } & TemplateContent>(
    'PUT',
    '/settings/document-templates/:kind',
    [documentTemplateKeys.all, sensitiveChangeKeys.all]
  ),
  /**
   * INT-03: a draft (or, `pending`, the version waiting for approval) laid out with sample data and a PREVIEW watermark,
   * as a PDF data URL. Nothing is kept.
   */
  previewDocumentTemplate: write<
    { name: string; dataUrl: string; templateVersion: number },
    { kind: DocumentKind; pending?: boolean } & Partial<TemplateContent>
  >('POST', '/settings/document-templates/:kind/preview', []),
  /** INT-03: the company stamp and authorised signature images on file. */
  documentAssets: read<DocumentAssets>('/settings/document-assets'),
  /** Uploads (or, with null, removes) one; documents change only once a template version with it is approved. */
  setDocumentAsset: write<DocumentAssets, { slot: DocumentAssetSlot; file: UploadedFile | null }>(
    'PUT',
    '/settings/document-assets/:slot',
    [documentAssetKeys.all]
  ),
  /** The portal Terms of Use and Privacy Policy and the email signature, with their versions (empty until set). */
  legalTexts: read<LegalTextView[]>('/settings/legal-texts'),
  /** A new version of one of them (the Terms and Privacy Policy wait for the CEO or GM); both languages empty withdraws it. */
  setLegalText: write<LegalTextEntry, { kind: LegalTextKind; text: L }>('PUT', '/settings/legal-texts/:kind', [
    legalTextKeys.all,
    sensitiveChangeKeys.all
  ]),
  /** Settings › Security: session timeout, password policy and backup frequency. */
  securitySettings: read<SecuritySettings>('/settings/security'),
  setSecuritySettings: write<SecuritySettings, Partial<SecuritySettings>>('PATCH', '/settings/security', [
    securitySettingsKeys.all
  ]),
  listSessions: read<ActiveSession[]>('/settings/security/sessions'),
  /** Ends every session of the caller except the one making the request. */
  signOutOtherSessions: write<{ ended: number }, void>('POST', '/settings/security/sessions/sign-out-others', [
    sessionKeys.all
  ]),
  /** Ends one session (any user's). */
  endSession: write<null, { id: string }>('DELETE', '/settings/security/sessions/:id', [sessionKeys.all]),
  listBackups: read<BackupEntry[]>('/settings/backups'),
  /** Starts a backup now; the mock records it at once. */
  runBackup: write<BackupEntry, void>('POST', '/settings/backups', [backupKeys.all]),
  /* Settings › Fixed lists, Templates and Targets */
  fixedLists: read<FixedLists>('/settings/lists'),
  addListItem: write<ListItem, { list: FixedListId; label: { en: string; ar: string }; color?: string }>(
    'POST',
    '/settings/lists/:list/items',
    [fixedListKeys.all]
  ),
  updateListItem: write<ListItem, { list: FixedListId; id: string } & ListItemChanges>(
    'PATCH',
    '/settings/lists/:list/items/:id',
    [fixedListKeys.all, settingsDashboardKeys.all, settingsFiguresKeys.all]
  ),
  reorderList: write<null, { list: FixedListId; ids: string[] }>('PUT', '/settings/lists/:list/order', [
    fixedListKeys.all
  ]),
  removeListItem: write<null, { list: FixedListId; id: string }>('DELETE', '/settings/lists/:list/items/:id', [
    fixedListKeys.all
  ]),
  templates: read<MessageTemplate[]>('/settings/templates'),
  templateSamples: read<TemplateSample[]>('/settings/templates/samples'),
  createTemplate: write<MessageTemplate, TemplateInput>('POST', '/settings/templates', [templateKeys.all]),
  updateTemplate: write<MessageTemplate, TemplateInput & { id: string }>('PUT', '/settings/templates/:id', [
    templateKeys.all
  ]),
  /** Records a test send to the caller's own email or phone. */
  sendTestTemplate: write<{ to: string; channel: TemplateChannel }, { id: string }>(
    'POST',
    '/settings/templates/:id/test',
    []
  ),
  salesTargets: read<SalesTargetSettings>('/settings/targets'),
  setDefaultTargets: write<null, TargetValues>('PUT', '/settings/targets/defaults', [
    salesTargetKeys.all,
    settingsTeamKeys.all,
    settingsDashboardKeys.all,
    settingsFiguresKeys.all
  ]),
  setEngineerTargets: write<null, { engineerId: string; month: string; values: TargetValues }>(
    'PUT',
    '/settings/targets/engineers/:engineerId/:month',
    [salesTargetKeys.all, settingsTeamKeys.all, settingsDashboardKeys.all, settingsFiguresKeys.all]
  ),
  resetEngineerTargets: write<null, { engineerId: string; month: string }>(
    'DELETE',
    '/settings/targets/engineers/:engineerId/:month',
    [salesTargetKeys.all, settingsTeamKeys.all, settingsDashboardKeys.all, settingsFiguresKeys.all]
  )
};

export const insightsRepository = createRepository(insightsContract, apiClient, 'insights');
