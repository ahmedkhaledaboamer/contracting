/** Key factory for one resource: `all` covers every query of it, `list`/`detail` address single entries. */
function createKeys<M extends string, R extends string>(module: M, resource: R) {
  const all = [module, resource] as const;
  return {
    all,
    lists: () => [...all, 'list'] as const,
    list: (filters: Record<string, unknown> = {}) => [...all, 'list', filters] as const,
    details: () => [...all, 'detail'] as const,
    detail: (id: string) => [...all, 'detail', id] as const
  };
}

export const leadKeys = createKeys('sales', 'leads');
/** Customer portal sessions, read with a token instead of a staff session. */
export const portalKeys = createKeys('portal', 'sessions');
export const dealKeys = createKeys('sales', 'deals');
export const quotationKeys = createKeys('sales', 'quotations');
export const approvalKeys = createKeys('sales', 'approvals');
export const contractKeys = createKeys('sales', 'contracts');
export const partnerKeys = createKeys('sales', 'partners');
export const followUpKeys = createKeys('sales', 'followUps');
export const teamKeys = createKeys('sales', 'team');

export const surveyKeys = createKeys('presales', 'surveys');
export const boqKeys = createKeys('presales', 'boqs');
export const submittalKeys = createKeys('presales', 'submittals');
export const materialKeys = createKeys('presales', 'materials');
/** PRE-03: the link review of catalog materials and store items, and the approved alternatives by model. */
export const itemLinkKeys = createKeys('presales', 'itemLinks');
export const itemAlternativeKeys = createKeys('procurement', 'itemAlternatives');

export const campaignKeys = createKeys('marketing', 'campaigns');
export const adsIntegrationKeys = createKeys('marketing', 'integrations');
export const contentKeys = createKeys('marketing', 'content');
export const designKeys = createKeys('marketing', 'design');
export const seoKeys = createKeys('marketing', 'seo');

export const clientKeys = createKeys('clients', 'clients');
export const workflowKeys = createKeys('workflow', 'cases');

export const projectKeys = createKeys('projects', 'projects');
export const handoffKeys = createKeys('projects', 'handoffs');

export const taskKeys = createKeys('technical', 'tasks');
export const siteReportKeys = createKeys('technical', 'reports');
export const checklistKeys = createKeys('technical', 'checklists');
export const snagKeys = createKeys('technical', 'snags');
export const siteVisitKeys = createKeys('technical', 'visits');

export const supplierKeys = createKeys('procurement', 'suppliers');
export const materialIssueKeys = createKeys('technical', 'materialIssues');
export const materialRequestKeys = createKeys('procurement', 'materialRequests');
export const purchaseRequestKeys = createKeys('procurement', 'purchaseRequests');
export const rfqKeys = createKeys('procurement', 'rfqs');
export const purchaseOrderKeys = createKeys('procurement', 'purchaseOrders');

export const receiptKeys = createKeys('store', 'receipts');
export const allocationKeys = createKeys('store', 'allocations');
export const reservationKeys = createKeys('store', 'reservations');
export const materialKitKeys = createKeys('technical', 'material-kits');
export const srfFormKeys = createKeys('technical', 'srf-forms');
export const wastePercentKeys = createKeys('technical', 'waste-percents');
export const movementKeys = createKeys('store', 'movements');
export const inventoryKeys = createKeys('store', 'inventory');
export const costKeys = createKeys('store', 'costs');
export const stockReturnKeys = createKeys('store', 'returns');
export const stockAdjustmentKeys = createKeys('store', 'adjustments');
export const supplierReturnKeys = createKeys('store', 'supplierReturns');
export const warehouseKeys = createKeys('store', 'warehouses');

export const invoiceKeys = createKeys('finance', 'invoices');
export const paymentKeys = createKeys('finance', 'payments');
export const billKeys = createKeys('finance', 'bills');
export const pettyKeys = createKeys('finance', 'petty');
export const advanceKeys = createKeys('finance', 'advances');
export const claimKeys = createKeys('finance', 'claims');
export const payrollKeys = createKeys('finance', 'payroll');
export const payKeys = createKeys('hr', 'pay');
export const timeKeys = createKeys('hr', 'time');

export const employeeKeys = createKeys('hr', 'employees');
export const profileKeys = createKeys('hr', 'profiles');
export const attendanceKeys = createKeys('hr', 'attendance');
export const leaveKeys = createKeys('hr', 'leave');
export const candidateKeys = createKeys('hr', 'candidates');
export const evaluationKeys = createKeys('hr', 'evaluations');
export const documentKeys = createKeys('hr', 'documents');
export const trainingKeys = createKeys('hr', 'training');
export const assetKeys = createKeys('hr', 'assets');
export const teamStructureKeys = createKeys('hr', 'teams');

export const ticketKeys = createKeys('service', 'tickets');
export const amcKeys = createKeys('service', 'amc');
export const preventiveKeys = createKeys('service', 'preventive');
export const deviceKeys = createKeys('service', 'devices');
export const servicePartKeys = createKeys('service', 'parts');
export const serviceCostKeys = createKeys('service', 'costs');

export const dashboardKeys = createKeys('insights', 'dashboard');
export const figuresKeys = createKeys('insights', 'figures');
export const settingsKeys = createKeys('insights', 'settings');
export const fixedListKeys = createKeys('insights', 'fixedLists');
export const templateKeys = createKeys('insights', 'templates');
export const salesTargetKeys = createKeys('insights', 'salesTargets');
export const calendarKeys = createKeys('insights', 'calendar');
export const notificationKeys = createKeys('insights', 'notifications');
export const alertsLogKeys = createKeys('insights', 'alerts');
export const auditLogKeys = createKeys('insights', 'audit');
export const savedReportKeys = createKeys('insights', 'reports');
export const reportScheduleKeys = createKeys('insights', 'reportSchedules');
export const notificationPrefKeys = createKeys('insights', 'notificationPrefs');
export const pushDeviceKeys = createKeys('insights', 'pushDevices');
export const budgetReportKeys = createKeys('insights', 'budgetReport');
export const calendarEventKeys = createKeys('workspace', 'events');
export const myDayKeys = createKeys('workspace', 'myDay');
export const scanKeys = createKeys('workspace', 'scan');
export const userAccountKeys = createKeys('security', 'users');
/** Settings › Company profile, Security (policy, sessions, backups). */
export const companyProfileKeys = createKeys('insights', 'companyProfile');
export const documentTemplateKeys = createKeys('insights', 'documentTemplates');
export const documentAssetKeys = createKeys('insights', 'documentAssets');
/** The portal Terms of Use and Privacy Policy and the email signature. */
export const legalTextKeys = createKeys('insights', 'legalTexts');
/** HR letters issued from an employee's record. */
export const hrLetterKeys = createKeys('hr', 'letters');
export const securitySettingsKeys = createKeys('insights', 'securitySettings');
export const sessionKeys = createKeys('insights', 'sessions');
export const backupKeys = createKeys('insights', 'backups');

/** Every screen that aggregates across modules. A write that moves money or status refreshes these too. */
/** The general ledger and everything read from it. */
export const accountingKeys = createKeys('accounting', 'books');

export const summaryKeys = [dashboardKeys.all, figuresKeys.all, calendarKeys.all] as const;

/** Everything from first contact to a signed contract, which one sales action can advance together. */
export const salesChainKeys = [
  leadKeys.all,
  dealKeys.all,
  surveyKeys.all,
  boqKeys.all,
  quotationKeys.all,
  approvalKeys.all,
  contractKeys.all,
  handoffKeys.all,
  clientKeys.all,
  campaignKeys.all,
  workflowKeys.all,
  ...summaryKeys
] as const;

/** Keys a generic workflow step can reach; it may run any department's engine. */
export const allModuleKeys = [
  ['sales'],
  ['presales'],
  ['marketing'],
  ['clients'],
  ['workflow'],
  ['projects'],
  ['technical'],
  ['procurement'],
  ['store'],
  ['finance'],
  ['hr'],
  ['service'],
  ['insights']
] as const;

/* Contracting: payment certificates, subcontractors and their certificates, letters of guarantee. */
export const ipcKeys = createKeys('contracting', 'certificates');
export const subcontractorKeys = createKeys('contracting', 'subcontractors');
export const subcontractKeys = createKeys('contracting', 'subcontracts');
export const guaranteeKeys = createKeys('contracting', 'guarantees');

/* Site Operations: equipment and plant, daily site reports, HSE, inspection requests and NCRs. */
export const equipmentKeys = createKeys('site', 'equipment');
export const dailyReportKeys = createKeys('site', 'dailyReports');
export const hseKeys = createKeys('site', 'hse');
export const inspectionKeys = createKeys('site', 'inspections');
