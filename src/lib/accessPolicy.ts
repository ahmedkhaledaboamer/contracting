import type { Action, DeptId, RoleId } from '../types/domain';
import { areasCover, delegatedAreas } from './accessRules';
import { can, roles } from './permissions';

/**
 * The single permission map for API operations: who may call each endpoint.
 *
 * The mock API applies it to every request in one place (`src/mocks/createHandlers.ts`) and answers 403 otherwise,
 * so a rule holds even when a screen forgets to hide a button. `docs/permissions-matrix.md` is generated from
 * this file for the backend team (`npm run docs:permissions`); a unit test fails if the two drift apart.
 *
 * A rule is either a department action (resolved through the role access in `permissions.ts`, so it follows any
 * change there) or an explicit role list for steps the proposal assigns to one owner. Explicit lists are complete:
 * CEO / GM are not added unless listed. Rules about *which record* (for example "not your own request") live in the
 * engines, because they need the record; this map only answers "may this role call this endpoint at all".
 */
export type AccessRule = { dept: DeptId; action: Action; note?: string } | { roles: readonly RoleId[]; note?: string };

/** Who imports files into a table; features/migration/contracts.ts says which tables. */
const IMPORTERS: RoleId[] = [
  'systemAdmin',
  'ceo',
  'gm',
  'salesManager',
  'procurementManager',
  'procurementOfficer',
  'hrManager',
  'marketingManager',
  'maintenanceManager',
  'accountant',
  'projectManager',
  'technicalManager',
  // PRE-02: the catalog price list.
  'presalesEngineer'
];
const EXEC: RoleId[] = ['ceo', 'gm'];
/** Who sees predictive alerts (features/ai/permissions.ts says which kinds). */
const PREDICTION_ROLES: RoleId[] = [
  'projectManager',
  'procurementOfficer',
  'procurementManager',
  'storekeeper',
  'accountant',
  ...EXEC
];
const SALES: RoleId[] = ['salesManager', 'salesEngineer'];
/** Who places orders and compares supplier prices. */
const BUYERS: RoleId[] = ['procurementOfficer', 'procurementManager'];
/** Purchasing and the store. */
const PURCHASING: RoleId[] = [...BUYERS, 'storekeeper'];
/** Projects and the site team. */
const DELIVERY: RoleId[] = ['technicalManager', 'projectManager', 'technicalEngineer', 'technician'];
const MAINTENANCE: RoleId[] = ['maintenanceManager', 'maintenanceEngineer', 'customerServiceAgent'];
/** Everyone with a step in the workflow chain; HR, system administration and site technicians have none. */
const CASE_ROLES: RoleId[] = [
  ...SALES,
  'marketingManager',
  'presalesEngineer',
  'technicalManager',
  'technicalEngineer',
  'projectManager',
  'accountant',
  ...PURCHASING,
  ...MAINTENANCE,
  ...EXEC
];
/** Store work (receipts, issues, returns, transfers, counts): the Storekeeper, never the procurement officer who orders. */
const STORE_KEEPING: RoleId[] = ['storekeeper', ...EXEC];
const dept = (d: DeptId, action: Action, note?: string): AccessRule => ({ dept: d, action, note });
const only = (list: RoleId[], note?: string): AccessRule => ({ roles: list, note });
/** Who has approvals of their own to delegate (ROL-04). */
const GRANTORS: RoleId[] = [
  'ceo',
  'gm',
  'accountant',
  'technicalManager',
  'projectManager',
  'procurementManager',
  'maintenanceManager'
];
/** ROL-02: identities from outside the company (the external auditor): never in a rule for all staff. */
export const EXTERNAL_ROLES: RoleId[] = ['externalAuditor'];
/** Every member of staff (every role but the external ones). */
const STAFF_ROLES: RoleId[] = roles.map((r) => r.id).filter((id) => !EXTERNAL_ROLES.includes(id));
/** Every signed-in member of staff. */
const anyone = (note: string): AccessRule => ({ roles: STAFF_ROLES, note });
/** The few reads everyone signed in needs to use the app at all, the external auditor too; no business data. */
const everyone = (note: string): AccessRule => ({ roles: [...STAFF_ROLES, ...EXTERNAL_ROLES], note });
/** The books: Accounts keeps them, CEO / GM view. */
const BOOKS: AccessRule = { dept: 'finance', action: 'view' };
/** ROL-02: the books the external auditor reads too, within the period of their grant (features/security/externalAuditor.ts). */
const AUDITED_BOOKS: AccessRule = {
  roles: ['ceo', 'gm', 'accountant', 'externalAuditor'],
  note: 'ROL-02: the external auditor within the period of their grant'
};

/** Writes not listed here are refused (403), so a new endpoint must be added deliberately. */
export const writePolicy = {
  sales: {
    createLead: only(
      ['salesManager', 'salesEngineer', 'marketingManager', ...EXEC],
      'Leads are entered by Sales or Marketing staff'
    ),
    assignLeads: only(['salesManager'], 'Only the Sales Manager assigns / reassigns leads'),
    convertLeads: dept('sales', 'edit'),
    disqualifyLeads: dept('sales', 'edit'),
    moveDeal: dept('sales', 'edit'),
    reopenDeal: dept('sales', 'edit', 'Lost deals only, with a reason'),
    requestLost: dept('sales', 'edit', 'With the reason; the deal stays in its stage until the Sales Manager decides'),
    decideLost: only(['salesManager'], 'Approves (the deal becomes Lost) or rejects with a comment'),
    cancelQuotation: dept(
      'sales',
      'edit',
      'Before the customer signs, with a reason; withdraws a pending approval and the signing link'
    ),
    updateDiscount: dept('sales', 'edit'),
    submitQuotations: dept('sales', 'edit'),
    reviewPaymentSchedule: only(['accountant'], 'Accounts reviews the payment schedule before GM approval'),
    proposeScheduleChange: dept('sales', 'edit', 'Sales proposes; Accounts → GM → customer approve'),
    reviewScheduleChange: only(['accountant', 'gm', 'ceo'], 'Accounts, then GM'),
    recordScheduleChangeConsent: dept('sales', 'edit', 'Documents the customer approval after GM'),
    reviseQuotation: dept(
      'sales',
      'edit',
      'Next version, approved again; before the customer signs. The replaced version is kept'
    ),
    approveQuotations: only(EXEC, 'GM approves the quotation before it is sent'),
    rejectQuotation: only(['accountant', ...EXEC]),
    sendContractLink: dept('sales', 'edit'),
    revokeContractLink: dept('sales', 'edit'),
    logVerbalAcceptance: dept('sales', 'edit'),
    requestStartException: dept(
      'sales',
      'edit',
      'A signed contract not paid yet: management may allow the project to start'
    ),
    decideStartException: only(EXEC, 'GM or CEO only, never whoever asked; the reason stays on record'),
    convertToProject: dept('sales', 'edit'),
    createPartner: dept('sales', 'create'),
    setPartnerStatus: dept('sales', 'edit'),
    updatePartner: dept('sales', 'edit'),
    createFollowUp: dept('sales', 'create'),
    completeFollowUps: dept('sales', 'edit', 'Bulk close of open follow-ups; needs the outcome'),
    updateFollowUp: dept('sales', 'edit', 'Open follow-ups only'),
    closeFollowUp: dept('sales', 'edit', 'Needs the outcome'),
    setLeadFollowUp: dept('sales', 'edit'),
    rateLead: dept('sales', 'edit', 'Grades a lead by hand, with the reason; empty goes back to its score'),
    setTarget: only(['salesManager', ...EXEC]),
    reassignClients: only(['salesManager'], 'Only the Sales Manager reassigns clients and their leads')
  },
  presales: {
    requestSurvey: dept(
      'presales',
      'create',
      'Schedules the survey of a deal; converting a not-yet-converted lead also needs sales:edit (engine)'
    ),
    startBoq: dept('presales', 'create', 'Completed survey without a BOQ only'),
    scheduleSurvey: dept('presales', 'edit', 'Schedules or reschedules the visit'),
    cancelSurveyVisit: dept(
      'presales',
      'edit',
      'Scheduled visits only, with a reason; the survey can be scheduled again'
    ),
    completeSurvey: dept('presales', 'edit'),
    addSurveyAttachment: dept('presales', 'edit'),
    saveBoq: dept('presales', 'edit'),
    submitBoq: dept('presales', 'edit'),
    approveBoq: dept('technical', 'approve', 'Technical Manager approves the BOQ'),
    rejectBoq: dept('technical', 'approve', 'Technical Manager rejects with a reason'),
    reopenBoq: dept(
      'presales',
      'edit',
      'Only while its quotation is a draft being revised; it is approved and priced again'
    ),
    generateQuotation: dept('sales', 'edit'),
    createSubmittal: dept('presales', 'create'),
    setSubmittalStatus: only(
      ['presalesEngineer', 'technicalManager', ...EXEC],
      'Estimation submits and revises; only the Technical Manager approves or rejects, never their own (engine)'
    ),
    createMaterial: dept('presales', 'create'),
    updateMaterial: dept('presales', 'edit', 'Unit cost only from roles that see costs'),
    cancelMaterialPriceChange: dept(
      'presales',
      'edit',
      'PRE-02: a scheduled (future-dated) price change is cancelled before its date; roles that see costs'
    ),
    linkItem: only(
      ['presalesEngineer', 'procurementOfficer', 'procurementManager', ...EXEC],
      'PRE-03: links a catalog material to a store item (it takes the item code and shared fields), or unlinks it'
    ),
    createMaterialFromItem: dept(
      'presales',
      'create',
      'PRE-03: the catalog material of an unlinked store item, with its code and shared fields'
    ),
    saveMaterialAlternatives: only(
      ['technicalManager', ...EXEC],
      'PRE-03: the approved alternatives of a catalog item, with who approved each and when'
    ),
    addSubmittalFile: dept('presales', 'edit', 'PDF, image or DWG / DXF up to 10 MB; not on an approved submittal')
  },
  marketing: {
    createCampaign: dept('marketing', 'create'),
    updateCampaign: dept('marketing', 'edit', 'Not a completed campaign; budget not below spend'),
    setCampaignStatus: dept('marketing', 'edit'),
    updateCampaignMetrics: dept('marketing', 'edit'),
    testAdsIntegration: only(
      ['marketingManager', 'systemAdmin'],
      'Saves the Meta Ads / Google Ads / Google Analytics account ID and tests access; CEO and GM view only'
    ),
    disconnectAdsIntegration: only(['marketingManager', 'systemAdmin']),
    syncCampaignMetrics: only(
      ['marketingManager', 'systemAdmin'],
      'Fills spend, impressions and clicks from a connected ads account; never creates leads'
    ),
    createPost: dept('marketing', 'create'),
    setPostStatus: dept('marketing', 'edit'),
    createDesignRequest: dept('marketing', 'create'),
    setDesignStatus: dept('marketing', 'edit'),
    updatePost: dept('marketing', 'edit', 'Posts not published yet'),
    deletePost: dept('marketing', 'delete', 'Posts not published yet; a published post stays on record'),
    updateDesignRequest: dept('marketing', 'edit', 'Until delivered'),
    cancelDesignRequest: dept('marketing', 'edit', 'Withdraws a request the designer has not started (open)')
  },
  clients: {
    update: dept('sales', 'edit', 'Phone and email stay unique; a company needs an email')
  },
  workflow: {
    advance: only(EXEC, 'Demo shortcut; it never skips a review that belongs to another role')
  },
  projects: {
    register: dept('projects', 'create'),
    reschedulePhase: dept(
      'projects',
      'edit',
      'With a reason; a big move, or one that moves the end, waits for approval once work started'
    ),
    reviewSchedule: only(
      ['technicalManager', ...EXEC],
      "Technical Manager, then the GM when the project's end moves; never one's own change"
    ),
    setMaterialPlan: only(
      ['technicalManager', 'projectManager', ...EXEC],
      'Which phase needs each BOQ item, and how long its supplier takes'
    ),
    addMilestone: dept('projects', 'edit'),
    toggleMilestone: dept('projects', 'edit'),
    updateMilestone: dept('projects', 'edit'),
    removeMilestone: dept('projects', 'edit', 'Open milestones only; a completed one stays on record'),
    updateDetails: dept(
      'projects',
      'edit',
      'Title, planned dates and Project Manager; value and BOQ change by variation'
    ),
    setAreaProgress: dept('technical', 'edit', 'Site team logs executed quantities'),
    reviewProgress: dept('projects', 'approve', 'Project Manager accepts progress'),
    reviewQc: dept('technical', 'approve', 'Technical Manager approves QC'),
    createVariation: dept('projects', 'edit'),
    updateVariation: dept('projects', 'edit'),
    reviewVariation: only(['accountant', 'salesManager', ...EXEC], 'Approver order per variation type'),
    setStatus: dept('projects', 'edit'),
    reviseEstimate: dept('projects', 'edit', 'Changes the forecast with a reason; the baseline stays frozen'),
    addLog: dept('projects', 'edit'),
    addIssue: dept('projects', 'edit'),
    setIssueStatus: dept('projects', 'edit'),
    addDocument: dept('projects', 'edit'),
    proposeTeam: only(['projectManager', ...EXEC], 'Project Manager assigns the team; HR never assigns technicians'),
    decideTeam: only(['technicalManager'], 'Technical Manager approves the technical assignment (never own proposal)'),
    submitBaseline: only(
      ['projectManager', ...EXEC],
      "PRJ-02: the planner (the project's PM) submits the baseline for the Technical Manager's approval"
    ),
    reviewBaseline: only(
      ['technicalManager', ...EXEC],
      "PRJ-02: approves (freezes) or rejects with a reason; never one's own submission"
    ),
    requestEarlyProcurement: only(
      ['projectManager', ...EXEC],
      'PRJ-02: material before the baseline is approved: BOQ items, quantities, optional value limit and reason'
    ),
    reviewEarlyProcurement: only(
      ['technicalManager', ...EXEC],
      "PRJ-02: the baseline approver decides the exception; never one's own request"
    ),
    setDelayRecord: dept('projects', 'edit', 'PM or Technical Manager records cause, owner and corrective action'),
    submitLabor: only(
      ['projectManager', 'technicalManager', 'technicalEngineer', ...EXEC],
      'Labour timesheet: PM, Technical Manager or site engineer / supervisor logs hours; refused while the team awaits approval'
    ),
    reviewLabor: only(
      ['projectManager', ...EXEC],
      'PM approves (posts to project cost and ledger) or rejects with a reason; never hours they logged'
    ),
    sendHandoverLink: dept('projects', 'edit', 'The customer signs the certificate on the public link')
  },
  technical: {
    createTask: dept('technical', 'create'),
    moveTask: dept('technical', 'edit'),
    updateTask: dept(
      'technical',
      'edit',
      'Assignee, priority, dates and links; the planned finish stays as the baseline'
    ),
    addReport: dept('technical', 'edit'),
    reviewReport: only(
      ['technicalManager', 'projectManager', ...EXEC],
      "Approves a site report or returns it with a reason; never one's own"
    ),
    setCheckItem: dept('technical', 'edit'),
    addSnag: dept('technical', 'edit'),
    setSnagStatus: dept('technical', 'edit'),
    updateSnag: dept('technical', 'edit'),
    addCheckItem: dept('technical', 'edit', 'A new test sends an earlier testing approval back to pending'),
    checkIn: dept('technical', 'edit'),
    checkOut: dept('technical', 'edit'),
    correctVisit: dept(
      'technical',
      'edit',
      'Own visit, or anyone’s by the Technical Manager / PM / CEO / GM; with a reason, old times kept'
    ),
    createMaterialRequest: dept('technical', 'create', 'Engineers request materials; they never see stock'),
    saveMaterialKits: only(
      ['technicalManager', 'procurementManager', ...EXEC],
      'Requests already raised keep their own lines'
    ),
    saveSrfForms: only(
      ['technicalManager', 'procurementManager', ...EXEC],
      'SRF-03: a changed form gets the next version; requests already raised keep theirs'
    ),
    confirmMaterialIssue: only(
      ['technicalManager', 'projectManager', 'technicalEngineer', 'technician', ...EXEC],
      'The site team confirms what arrived; never whoever issued it'
    )
  },
  procurement: {
    decideMaterialRequests: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'Never own request; the PM only his projects, and never more than the BOQ needs'
    ),
    cancelMaterialRequest: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'Before the shortage is ordered; frees what was reserved'
    ),
    proposeMaterialSubstitute: only(
      [
        'technicalManager',
        'projectManager',
        'technicalEngineer',
        'maintenanceManager',
        'maintenanceEngineer',
        'storekeeper',
        ...EXEC
      ],
      'PRJ-05: whoever raised the request or the store proposes a substitute item with its reason; nothing issued or ordered yet'
    ),
    decideMaterialSubstitute: only(
      ['technicalManager', 'projectManager', 'maintenanceManager', ...EXEC],
      'PRJ-05: whoever decides the request; never the requester or the proposer. The BOQ use stays on the original line'
    ),
    consolidateMaterialLines: only(
      ['procurementOfficer', 'procurementManager', 'storekeeper', ...EXEC],
      'PRJ-05: lines of one item from several requests into one purchase request, split by project'
    ),
    decideOperations: dept('procurement', 'approve', 'Procurement Manager approves (never own request)'),
    decidePurchaseRequests: dept('procurement', 'approve', 'Procurement Manager approves (never own request)'),
    submitPurchaseRequest: dept('procurement', 'edit', 'Sends a draft (e.g. minimum-stock) PR for approval'),
    reopenPurchaseRequest: dept('procurement', 'edit'),
    addSupplier: dept('procurement', 'create'),
    updateSupplier: dept('procurement', 'edit', 'New bank details wait for verification (decideSupplierBank)'),
    decideSupplier: only(
      ['presalesEngineer', 'procurementManager', ...EXEC],
      'A new supplier is used only once approved; never by whoever added it. Estimation approves a material supplier technically first'
    ),
    decideSupplierBank: only(
      ['accountant', ...EXEC],
      "Maker-checker: Accounts or the GM / CEO verify a supplier's new bank details; never whoever entered them"
    ),
    addSupplierAccount: dept(
      'procurement',
      'edit',
      'Another bank account; paid only once verified (decideSupplierAccount)'
    ),
    decideSupplierAccount: only(
      ['accountant', ...EXEC],
      "Maker-checker: Accounts or the GM / CEO verify a supplier's bank account; never whoever entered it"
    ),
    makeSupplierAccountPrimary: dept('procurement', 'edit', 'Only a verified account becomes the one paid'),
    removeSupplierAccount: dept('procurement', 'edit'),
    addSupplierDocument: dept('procurement', 'edit'),
    removeSupplierDocument: dept('procurement', 'edit'),
    setSupplierPrice: dept('procurement', 'edit', 'The price it replaces is kept in the history of the item'),
    createPurchaseRequest: dept(
      'procurement',
      'create',
      'Manual request, project optional; pending for the Procurement Manager (never own request)'
    ),
    updatePurchaseOrder: dept('procurement', 'edit', 'New expected delivery date'),
    cancelPurchaseOrder: dept('procurement', 'edit', 'Only before any receipt or supplier bill'),
    closePurchaseOrderShort: dept(
      'procurement',
      'edit',
      'Partly received order: cancels the rest, reason required; refused while more than what arrived is billed'
    ),
    setPurchaseOrderAllocations: dept(
      'procurement',
      'edit',
      'PRC-01: splits order lines across projects, cost centres and stock, adding up to each line; only before the line arrives'
    ),
    createRfq: dept('procurement', 'edit'),
    collectQuotes: dept('procurement', 'edit'),
    awardRfq: dept('procurement', 'edit'),
    splitAwardRfq: dept(
      'procurement',
      'edit',
      'One RFQ awarded to several suppliers, an order each; together exactly what is to buy'
    ),
    orderDirect: dept(
      'procurement',
      'edit',
      'Without an RFQ, reason required: direct up to the limit, or an emergency the GM or CEO approves'
    ),
    setDirectToSite: dept('procurement', 'edit'),
    confirmSiteReceipt: dept('technical', 'edit', 'Site team confirms physical receipt, no store rights'),
    decidePurchaseOrders: dept('procurement', 'approve'),
    decideMaterialApprovals: dept('technical', 'approve', 'Technical Manager approves delivered material')
  },
  store: {
    receive: only(
      STORE_KEEPING,
      'Storekeeper receives (never the procurement officer who ordered, nor whoever raised or approved the order)'
    ),
    allocate: only(STORE_KEEPING, 'Storekeeper issues received stock to its project'),
    stockOut: only(STORE_KEEPING, 'Not for a project: waits for the Procurement Manager'),
    createWarehouse: only(['procurementManager', ...EXEC]),
    updateWarehouse: only(['procurementManager', ...EXEC], 'Closed only when empty'),
    returnToStock: only(STORE_KEEPING, 'Creates a return request; the Procurement Manager approves it'),
    decideStockReturn: dept('procurement', 'approve', 'Procurement Manager approves stock returns'),
    createItem: dept('procurement', 'create'),
    updateItem: dept('procurement', 'edit', 'Details only; balances change by transfer or an approved count'),
    createItemFromMaterial: dept(
      'procurement',
      'create',
      'PRE-03: the store item of an unlinked catalog material, with its code and shared fields'
    ),
    transfer: only(STORE_KEEPING, 'Stock movement between warehouses'),
    receiveTransfer: only(
      STORE_KEEPING,
      'The target receives what arrived; a difference waits for approval as a count'
    ),
    startCount: only(STORE_KEEPING, 'Full, cycle (chosen items) or blind (books hidden until submitted)'),
    recordCount: only(STORE_KEEPING),
    submitCount: only(STORE_KEEPING, 'Each difference waits for approval'),
    scrapRemnant: only(STORE_KEEPING, 'A remnant too short to use; waits for approval as a count'),
    requestReservationMove: only([...PURCHASING, ...EXEC], "Reserved stock asked for another project's request"),
    decideReservationMove: only(['procurementManager', ...EXEC], 'Never own request; the first project buys it again'),
    pick: only(['storekeeper', ...EXEC], 'Reserved material picked, ready to hand over'),
    requestAdjustment: only(STORE_KEEPING, 'Stock count; nothing moves until approved'),
    decideAdjustment: dept(
      'procurement',
      'approve',
      'Procurement Manager approves stock counts (never own count); posts the gain or loss at unit cost'
    ),
    requestSupplierReturn: only(
      ['procurementOfficer', 'procurementManager', 'storekeeper', ...EXEC],
      'Received goods back to the supplier, reason required; nothing moves until approved'
    ),
    decideSupplierReturn: dept(
      'procurement',
      'approve',
      'Procurement Manager approves (never own request): stock and the order drop, a debit note lowers the bill'
    )
  },
  finance: {
    createInvoice: dept('finance', 'create'),
    shareInvoice: only(
      ['accountant', ...EXEC],
      'A link to one issued invoice, shared by hand on WhatsApp; nothing is sent'
    ),
    revokeInvoiceShare: only(['accountant', ...EXEC], 'Closes the invoice link at once'),
    decideInvoices: dept('finance', 'approve'),
    updateInvoice: dept('finance', 'edit', 'Draft invoices only (awaiting approval): due date and VAT treatment'),
    issueTaxInvoice: dept(
      'finance',
      'create',
      'The tax invoice of a proforma; waits for approval and posts nothing yet'
    ),
    issueCreditNote: dept(
      'finance',
      'approve',
      'Credit note on an issued invoice, with a reason; it waits for approval and changes nothing yet'
    ),
    decideCreditNote: dept(
      'finance',
      'approve',
      'Maker-checker: never the maker; approved, it lowers the invoice and posts a sale reversal'
    ),
    requestCreditNote: only(
      ['salesManager', 'salesEngineer', ...EXEC],
      "Sales ask Accounts for a credit note on their clients' invoices; nothing changes yet"
    ),
    answerCreditRequest: only(['accountant'], 'Accepting issues the credit note, which waits for its own approval'),
    submitEInvoice: only(
      ['accountant'],
      'INT-05: sends it to the e-invoicing service provider once, when ready and the integration is connected'
    ),
    voidInvoice: only(
      ['accountant'],
      'Issued invoice with nothing received or waiting, reason required; the ledger reverses the posting and it is kept'
    ),
    setRetention: dept(
      'finance',
      'edit',
      'Retention held by the client (up to 20% of the total) and its release date; not due or overdue until released'
    ),
    releaseRetention: dept('finance', 'edit', 'The held retention falls due and joins the balance owed now'),
    raiseDispute: dept(
      'finance',
      'edit',
      'Client dispute on an issued invoice, with a reason; shown apart in collections'
    ),
    resolveDispute: dept('finance', 'edit', 'Records how an open dispute was settled'),
    requestWriteOff: dept(
      'finance',
      'edit',
      'Write-off of the whole uncollectable balance, with a reason; it waits for another person and changes nothing yet'
    ),
    decideWriteOff: dept(
      'finance',
      'approve',
      'Maker-checker: never the requester; approved, the balance is settled to bad debts and the invoice is written off'
    ),
    setCreditTerms: only(
      ['accountant', ...EXEC],
      "ACC-07: a customer's credit limit and payment terms (empty: no limit, Settings terms)"
    ),
    setCreditHold: only(
      ['accountant', ...EXEC],
      'ACC-07: puts a customer on credit hold by hand, or takes it off, with a reason'
    ),
    overrideCreditHold: only(
      EXEC,
      'ACC-07: the GM lets one new contract or invoice through for a customer on hold (or, with amount, past its limit), with a reason'
    ),
    addPaymentPromise: only(
      ['accountant', ...EXEC],
      "ACC-07: the customer's promise to pay an overdue invoice (date, amount, note); kept or broken follows the receipts"
    ),
    postProvision: only(
      ['accountant', ...EXEC],
      "ACC-07: posts today's doubtful-debt provision; the one it replaces is reversed"
    ),
    reverseProvision: only(['accountant', ...EXEC], 'ACC-07: reverses a posted doubtful-debt provision, with a reason'),
    createBill: dept(
      'finance',
      'create',
      'Supplier invoice, for a purchase order or on its own, with its VAT treatment'
    ),
    acceptBillMatch: only(
      EXEC,
      'An invoice that does not match its order may be paid, with a reason; never whoever entered it'
    ),
    setBillLines: dept(
      'finance',
      'edit',
      'PRC-05: the invoice lines against its order lines, matched line by line; nothing paid or requested; an earlier acceptance lapses'
    ),
    updateBill: dept('finance', 'edit', 'Manual bills with nothing paid or requested; the ledger re-posts the bill'),
    voidBill: only(
      ['accountant'],
      'No executed or pending payment, reason required; the ledger reverses the posting and the bill is kept'
    ),
    recordPayment: dept('finance', 'create', 'Manual payment needs uploaded proof'),
    verifyPayment: dept('finance', 'approve', 'Confirms a manual payment; never whoever recorded it'),
    failPayment: dept('finance', 'approve'),
    allocatePayment: dept('finance', 'approve', 'Puts part of a customer advance on an issued invoice; no cash moves'),
    reverseAllocation: only(
      EXEC,
      'Takes part of an advance back off an invoice, with a reason; never who put it there'
    ),
    moveCheque: dept('finance', 'approve', 'A cheque was deposited or bounced'),
    refundPayment: dept(
      'finance',
      'approve',
      'Asks to refund a verified receipt, with a reason; it waits for the GM and changes nothing yet'
    ),
    decideRefund: only(
      EXEC,
      'Maker-checker: never the requester; approved, the receipt is refunded and the invoice balance reopens'
    ),
    requestBillPayment: dept('finance', 'create'),
    decidePayments: only(EXEC, 'GM approves every outgoing payment'),
    executePayment: only(['accountant'], 'Accounts executes an approved payment and attaches proof'),
    createPaymentFile: only(
      ['accountant'],
      'INT-03: Accounts exports approved supplier payments as a bank payment file'
    ),
    addPetty: dept('finance', 'create'),
    updatePetty: dept('finance', 'edit', 'Claims still waiting for approval'),
    decidePetty: dept('finance', 'approve'),
    requestAdvance: anyone(
      'ACC-06: a cash advance for oneself (Accounts, CEO and GM: for anyone); not while one of theirs is overdue'
    ),
    decideAdvances: dept('finance', 'approve', 'Never the employee or whoever asked for it; approval limits apply'),
    issueAdvance: only(
      ['accountant'],
      'Dr employee advances / Cr petty cash, cash or bank; not the employee, asker or approver'
    ),
    settleAdvance: anyone('Receipts and/or cash returned, up to what is outstanding: the employee or Accounts'),
    reviewSettlement: only(
      ['accountant'],
      'Accepting posts the expenses and the cash returned; never the employee or who entered it'
    ),
    closeAdvance: only(['accountant'], 'Clearance once nothing is outstanding'),
    submitClaim: anyone('ACC-06: a claim for what one paid, with the receipts (Accounts, CEO and GM: for anyone)'),
    decideClaims: dept('finance', 'approve', 'Never the employee or whoever entered it; approval limits apply'),
    payClaim: only(['accountant'], 'Reimburses an approved claim; not the employee, who entered it or the approver'),
    advancePayroll: only(
      ['hrManager', 'accountant', ...EXEC],
      'HR submits the payroll run, Accounts reviews it, then the GM / CEO approve it (never their own line)'
    ),
    returnPayroll: only(
      ['accountant', ...EXEC],
      'Sends a payroll run back to HR with the reason: Accounts while reviewing, the GM / CEO instead of approving'
    ),
    payPayroll: only(
      ['accountant'],
      'Accounts pays an approved run by WPS, bank transfer or manual, with date, reference and proof'
    ),
    addPayrollPayment: only(['accountant'], 'Pays what an approved run still owes by one method, with the proof'),
    clearPayrollCheque: only(['accountant'], 'A payroll cheque cleared or bounced'),
    closePayroll: only(EXEC, 'Closes a run paid in full; never who paid it')
  },
  accounting: {
    createAccount: only(['accountant']),
    renameAccount: only(['accountant']),
    setAccountActive: only(['accountant']),
    setAccountCorporateTax: only(
      ['accountant'],
      'UAE-02: share of an expense account that is not deductible for Corporate Tax (0-100%)'
    ),
    deleteAccount: only(['accountant']),
    createEntry: only(['accountant']),
    importEntries: only(
      ['accountant'],
      'Entries read from an Excel sheet, saved as drafts, all or none; one already in the books is refused'
    ),
    updateEntry: only(['accountant']),
    deleteEntry: only(['accountant'], 'Drafts only; posted entries are reversed'),
    postEntry: only(['accountant']),
    reverseEntry: only(['accountant']),
    requestPeriodClose: only(['accountant'], 'Asks to close a month, with a note on every open point'),
    closePeriod: only(EXEC, 'Closes the month the Accountant asked for, or sends it back; never who asked'),
    closeYear: only(EXEC, 'Moves a closed year to retained earnings, once'),
    setAccountStatement: only(['accountant'], 'Where an expense account shows on the profit and loss'),
    setAccountUsage: only(
      ['accountant'],
      'T-38: how an account the system never posts to is used (by journal) or why it stays unused'
    ),
    reopenPeriod: only(EXEC),
    importStatement: only(['accountant']),
    autoMatch: only(['accountant']),
    matchLine: only(['accountant']),
    unmatchLine: only(['accountant']),
    postBankItem: only(
      ['accountant'],
      'Bank charge, bank interest, or an unknown deposit, which waits on the suspense account'
    ),
    finalizeStatement: only(['accountant']),
    updateSettings: only(['accountant', 'gm']),
    addExchangeRate: only(
      ['accountant', 'gm'],
      'NFR-02: AED per unit of a foreign currency from a date; never edited, a newer rate takes over'
    ),
    setFixedAsset: only(
      ['accountant'],
      'Residual value, useful life and start of straight-line depreciation; the cost changes only by an approved addition or impairment'
    ),
    requestAssetChange: only(
      ['accountant'],
      'Addition to the cost or impairment, with a reason; it waits for management and posts nothing yet'
    ),
    decideAssetChange: only(EXEC, 'Maker-checker: never whoever asked; approved, it posts to the ledger'),
    runDepreciation: only(
      ['accountant'],
      'Monthly run: Dr depreciation / Cr accumulated depreciation, once per asset per month; refused in a closed period'
    ),
    registerFixedAsset: only(
      ['accountant'],
      'New asset: Dr asset (+ input VAT) / Cr bank, cash or a new supplier bill, or reclassifies an existing bill'
    ),
    disposeFixedAsset: only(
      ['accountant'],
      'Sale or write-off: removes cost and accumulated depreciation, posts proceeds (+ output VAT) and the gain or loss'
    ),
    createBankAccount: only(['accountant']),
    updateBankAccount: only(['accountant'], 'The main account stays in use; another closes only at a zero balance'),
    transferBetweenBanks: only(['accountant'], 'Between the company’s own accounts; never income'),
    topUpPettyCash: only(['accountant'], 'Dr petty cash / Cr bank or cash on hand'),
    deleteStatement: only(['accountant'], 'Open statements with no matched line only'),
    createBudget: only(
      ['accountant'],
      'ACC-01: a draft budget line, twelve monthly amounts or one annual amount split evenly; one per year, account and cost centre'
    ),
    updateBudget: only(
      ['accountant'],
      'ACC-01: corrects a draft or sent-back line (it becomes a draft again); an approved line is fixed'
    ),
    deleteBudget: only(['accountant'], 'ACC-01: drafts and sent-back lines only'),
    decideBudgets: only(
      EXEC,
      'ACC-01: maker-checker: the GM or CEO approves draft budget lines or sends them back with a reason, never a line they prepared'
    )
  },
  hr: {
    hire: only(['hrManager']),
    createDepartment: only(
      ['hrManager'],
      'ROL-02: a department or sub-department; a top one names the base department whose permissions apply'
    ),
    updateDepartment: only(
      ['hrManager'],
      'ROL-02: names, parent, head, open or closed; the ten base departments stay at the top and open; a department with staff is not closed'
    ),
    createJobTitle: only(['hrManager'], 'ROL-02: a job title in an open department, with an optional grade'),
    updateJobTitle: only(['hrManager'], 'ROL-02: names, department, grade, open or closed'),
    importAttendance: only(['hrManager'], 'Only HR records or corrects attendance'),
    correctAttendance: only(
      ['hrManager', ...EXEC],
      "HR corrects a recorded day with a reason (the GM / CEO for HR's own days); the original is kept and audited"
    ),
    decideAttendanceDeductions: only(
      ['hrManager', ...EXEC],
      "HR decides the pay deduction of late and absent days (the GM / CEO for HR's own days)"
    ),
    moveCandidate: only(['hrManager']),
    addCandidate: only(['hrManager']),
    updateCandidate: only(['hrManager'], 'Candidate details, rating and notes'),
    updateEmployee: only(['hrManager'], 'Personal and job data (not the salary account); audited'),
    setSalaryAccount: only(
      ['hrManager'],
      'The salary bank account (IBAN); recent sign-in; a change to one on file waits for Accounts'
    ),
    saveDocument: only(['hrManager'], 'Employee documents are HR only: add, renew or replace the scan'),
    issueLetter: only(
      ['hrManager'],
      'HR letters from the employee record (salary and experience certificates, NOC, warning, end-of-service settlement, leave and clearance forms); numbered and kept as issued'
    ),
    addTraining: only(['hrManager']),
    adjustPayroll: only(
      ['hrManager'],
      'Per-employee allowances, overtime and deductions on a draft payroll run, with a note; audited'
    ),
    requestLeave: only(STAFF_ROLES, 'Any employee, for themselves (HR may enter for anyone)'),
    decideLeave: only(
      [
        'hrManager',
        'accountant',
        'salesManager',
        'marketingManager',
        'technicalManager',
        'projectManager',
        'procurementManager',
        'maintenanceManager',
        ...EXEC
      ],
      'Department manager, then HR (final)'
    ),
    setSalary: only(['hrManager'], 'Proposes a salary change; the GM or CEO approves it'),
    setPayPolicy: only(['hrManager', ...EXEC], 'The pay rules; nothing here is the law, HR confirms them'),
    decideSalaryChange: only(EXEC, "Approves a salary change; never one's own or one they proposed"),
    setLeaving: only(['hrManager'], 'The last working day; the final settlement pays that month'),
    addDeduction: only(['hrManager'], 'With evidence; taken only once approved'),
    decideDeduction: only(EXEC, "Approves a deduction or answers a dispute; never one's own or one they recorded"),
    reverseDeduction: only(EXEC, 'What payroll already took is paid back in the next run'),
    addLoan: only(['hrManager'], 'For an employee, while loans are on'),
    decideLoan: only(EXEC, "Approves a loan or its new schedule; never one's own or one they asked for"),
    disburseLoan: only(['accountant'], 'Pays an approved loan out, once'),
    repayLoan: only(['accountant'], 'A repayment outside payroll'),
    rescheduleLoan: only(['hrManager'], 'Asks for a new monthly installment; approved like the loan'),
    answerDeduction: only(STAFF_ROLES, "One's own deduction: seen, or disputed with the reason"),
    requestLoan: only(STAFF_ROLES, 'For oneself, while loans are on'),
    createPayrollRun: only(['hrManager'], 'An exception, bonus, back-pay or final settlement run'),
    updatePayrollRun: only(['hrManager'], 'While a draft'),
    cancelPayrollRun: only(['hrManager'], 'While a draft'),
    setTimePolicy: only(
      ['hrManager', ...EXEC],
      'The attendance, leave and overtime rules; nothing here is the law, HR confirms them'
    ),
    setShift: only(['hrManager'], 'The shift an employee works, from a day on'),
    adjustLeaveBalance: only(['hrManager'], "Adds or takes leave days with the reason; never one's own"),
    requestAttendance: only(STAFF_ROLES, "One's own day: the times they were there"),
    decideAttendanceRequest: only(['hrManager', ...EXEC], "HR (the GM / CEO for HR's own days); never one's own"),
    requestOvertime: only(STAFF_ROLES, 'Any employee, for themselves (HR may enter for anyone)'),
    decideOvertime: only(['hrManager', ...EXEC], "HR (the GM / CEO for HR's own hours); never one's own"),
    saveVehicle: only(['hrManager'], 'Plate, licence, insurance, service and mileage'),
    handOverVehicle: only(['hrManager'], 'To a driver, with its mileage and condition'),
    takeBackVehicle: only(['hrManager'], 'From its driver, with its mileage and condition'),
    addViolation: only(['hrManager'], 'A fine or damage case, with its evidence'),
    decideViolation: only(EXEC, 'Who pays; never whoever recorded it nor its driver'),
    recoverViolation: only(['hrManager'], "Asks for the employee's part as a deduction, approved like any other; once"),
    payViolation: only(['hrManager', 'accountant'], 'What the company paid the authority'),
    completeEvaluation: only(['hrManager']),
    completeTraining: only(['hrManager']),
    assignAsset: only(['hrManager'], 'Not a retired asset'),
    returnAsset: only(['hrManager']),
    updateTraining: only(['hrManager'], 'Planned courses only; completed training stays as recorded'),
    deleteTraining: only(['hrManager'], 'Planned courses only'),
    addAsset: only(['hrManager'], 'Asset register: equipment handed to staff; serial numbers stay unique'),
    updateAsset: only(['hrManager'], 'Details only; holder changes by assign / return'),
    retireAsset: only(['hrManager'], 'Returned (unassigned) assets only, with a reason; kept in the register'),
    cancelLeave: only(
      STAFF_ROLES,
      'Own request only (HR for anyone): pending, or approved and not started; approved days go back to the balance'
    )
  },
  service: {
    replaceDevice: only(
      ['technicalManager', 'maintenanceManager', 'maintenanceEngineer', ...EXEC],
      'The old device keeps its history; the new one carries on the warranty'
    ),
    registerDevice: only(
      [
        'technicalManager',
        'projectManager',
        'technicalEngineer',
        'technician',
        'maintenanceEngineer',
        'maintenanceManager',
        ...EXEC
      ],
      'Confirmed installation, with the real serial number'
    ),
    createTicket: dept('maintenance', 'create', 'Customer Service / maintenance staff open tickets manually'),
    assignTicket: only(['maintenanceManager'], 'Maintenance Manager sets priority and assigns'),
    startVisit: dept('maintenance', 'edit'),
    closeTicket: dept('maintenance', 'edit', 'Technician marks resolved; it is not closed yet'),
    confirmTicketClosure: only(
      ['customerServiceAgent', 'maintenanceManager'],
      'Customer Service confirms with the customer, then closes'
    ),
    createTicketFromCall: only(['customerServiceAgent', 'maintenanceManager', ...EXEC], 'Approved AI call review'),
    rateTicket: dept('maintenance', 'edit'),
    createAmc: dept('maintenance', 'create'),
    renewAmc: dept('maintenance', 'edit'),
    updateTicket: dept('maintenance', 'edit', 'Before it is resolved; only the Maintenance Manager changes priority'),
    addTicketNote: dept(
      'maintenance',
      'edit',
      'Comments; a visit report only by the assigned technician or the Maintenance Manager'
    ),
    updateAmc: dept('maintenance', 'edit', 'Current term before renewal; value only while its invoice awaits approval'),
    schedulePreventiveVisit: dept('maintenance', 'edit', 'Inside an AMC term, today or later'),
    reschedulePreventiveVisit: dept('maintenance', 'edit', 'Scheduled visits only; a new day needs a reason'),
    createWarrantyClaim: dept('maintenance', 'edit', 'Device still under the manufacturer warranty'),
    decideWarrantyClaim: only(['maintenanceManager'], 'Records the supplier answer on a warranty claim'),
    completeVisit: dept('maintenance', 'edit', 'With the visit report and the customer’s signature'),
    reviewVisitReport: only(
      ['maintenanceManager', ...EXEC],
      "Approves a visit report or returns it with a reason; never one's own"
    ),
    setTicketQuote: only(
      ['customerServiceAgent', 'maintenanceManager', ...EXEC],
      'The price of work no warranty or contract covers'
    ),
    decideTicketQuote: only(EXEC, 'Approves the price of uncovered work; never whoever prepared it'),
    answerTicketQuote: only(
      ['customerServiceAgent', 'maintenanceManager'],
      "The customer's answer and how it was given; accepting raises the invoice"
    ),
    waiveTicketQuote: only(['maintenanceManager', ...EXEC], 'Not charging for uncovered work, with the reason'),
    cancelTicket: only(
      ['customerServiceAgent', 'maintenanceManager'],
      'Before it is resolved, with a reason; closes without a fix'
    ),
    reopenTicket: only(
      ['customerServiceAgent', 'maintenanceManager'],
      'Resolved or closed tickets, with a reason; the SLA restarts'
    ),
    cancelAmc: only(
      ['maintenanceManager', ...EXEC],
      'With a reason and an effective date (today or later, in the current term); later visits are dropped'
    ),
    requestParts: only(
      ['maintenanceEngineer', 'maintenanceManager'],
      'The assigned engineer or the Maintenance Manager, on open work'
    ),
    decideParts: only(
      ['maintenanceManager', ...EXEC],
      "Approves parts for a ticket or a visit; never one's own request"
    ),
    confirmParts: only(
      ['maintenanceEngineer', 'maintenanceManager'],
      'Confirms the parts the store handed over; a shortage needs a note'
    ),
    addCost: only(['maintenanceManager', ...EXEC], 'Labour or transport spent on a ticket or a visit'),
    removeCost: only(['maintenanceManager', ...EXEC], 'A cost recorded by mistake')
  },
  insights: {
    saveReport: only([...EXEC, 'systemAdmin']),
    logExport: only(
      STAFF_ROLES,
      'SEC-05: every export (table, dashboard, printed document) is logged for whoever made it'
    ),
    setNotificationPrefs: only(
      STAFF_ROLES,
      'Own account only: kinds shown in the app (approvals cannot be muted) and kinds also emailed'
    ),
    markNotificationsRead: anyone('Own notifications'),
    subscribePush: only(STAFF_ROLES, "INT-01: own account only: this browser's push subscription"),
    unsubscribePush: only(STAFF_ROLES, 'INT-01: own browsers only'),
    reportError: anyone('T-06: a page that failed in the browser, for the log'),
    updateReport: only([...EXEC, 'systemAdmin'], 'Rename a saved report or replace its layout'),
    deleteReport: only([...EXEC, 'systemAdmin']),
    saveReportSchedule: anyone('A report the person may read, to staff who may read it'),
    updateReportSchedule: anyone('Own schedules; CEO / GM any'),
    deleteReportSchedule: anyone('Own schedules; CEO / GM any'),
    dryRunImport: only(
      IMPORTERS,
      'Legacy data migration (System Admin), or adding rows to a table from its page: the Sales Manager customers and contractors / consultants, Procurement suppliers and items, HR employees, vehicles and leave balances, Marketing campaigns, Maintenance AMC contracts and closed tickets, the Project Manager projects, Estimation the catalog price list (updates prices), Procurement opening stock, the Accountant the chart, trial balance, open invoices and bills, fixed assets, payment schedules and opening balances (another Accountant approves); preview, dedupe and reject report'
    ),
    applyImport: only(
      IMPORTERS,
      'Applies a saved preview once; whoever is not the System Admin only adds records; opening balances only go to the Accountant for approval'
    ),
    setSequencePrefix: only(
      ['systemAdmin', ...EXEC, 'accountant'],
      'Prefix, digits and yearly reset of a document sequence; prefixes unique; numbers carry on'
    ),
    setTaxRate: only(['systemAdmin', ...EXEC]),
    setAppSettings: only(
      ['systemAdmin', ...EXEC],
      'Business hours, UAE working days, SLA hours, public holidays and the AMC visit default'
    ),
    setFeatureToggles: only(
      ['systemAdmin', ...EXEC],
      'Settings › Features: switches for the features the approved requirements keep off (branches, gateway, SMS, devices, maps…)'
    ),
    setPaymentSchedule: only(
      ['systemAdmin', ...EXEC],
      'Default installments of new quotations, each above 0%, totalling 100%'
    ),
    setAutomation: only(
      ['systemAdmin', ...EXEC],
      'Reminder, escalation, expiry-alert and link timings read by the scheduled checks'
    ),
    setLeadScoring: only(['systemAdmin', ...EXEC, 'salesManager'], 'Lead scoring weights, grades and response time'),
    setProjectTemplates: only(['systemAdmin', ...EXEC, 'technicalManager'], 'The phases new projects start from'),
    setFinanceSettings: only(
      ['systemAdmin', ...EXEC, 'accountant'],
      'Accepted payment methods (an off method is refused on new manual receipts), receipt accounts, invoice due days'
    ),
    saveIntegration: only(['systemAdmin', ...EXEC], 'Integration fields; secrets are kept masked, never returned'),
    testIntegration: only(['systemAdmin', ...EXEC], 'Mock connection test until the backend connects the provider'),
    addListItem: only(['systemAdmin', ...EXEC], 'Fixed lists that take new items only; names unique in the list'),
    updateListItem: only(
      ['systemAdmin', ...EXEC],
      'Rename, recolour, probability, (de)activate; required built-in items stay active and keep their kind'
    ),
    reorderList: only(['systemAdmin', ...EXEC]),
    removeListItem: only(['systemAdmin', ...EXEC], 'Added items only; built-in items are never deleted'),
    createTemplate: only(
      ['systemAdmin', ...EXEC],
      'Email, SMS and document templates; one default per channel and use'
    ),
    updateTemplate: only(['systemAdmin', ...EXEC]),
    sendTestTemplate: only(['systemAdmin', ...EXEC], 'To the caller’s own email or phone only'),
    setDefaultTargets: only(['systemAdmin', ...EXEC], 'Monthly targets for every engineer and month without their own'),
    setEngineerTargets: only(['systemAdmin', ...EXEC], 'One engineer’s targets for one month'),
    resetEngineerTargets: only(['systemAdmin', ...EXEC], 'The month goes back to the default targets'),
    setCompanyProfile: only(
      ['systemAdmin', ...EXEC],
      'Legal name, licence, TRN (shared with the VAT settings), contacts, logo and bank details on documents; audit-logged'
    ),
    proposeDocumentTemplate: only(
      ['systemAdmin', ...EXEC],
      'INT-03: waits for the CEO or GM; an issued document keeps the version it was issued with'
    ),
    previewDocumentTemplate: only(
      ['systemAdmin', ...EXEC],
      'INT-03: a draft or the version waiting for approval, laid out with sample data and a PREVIEW watermark; nothing is kept'
    ),
    setLegalText: only(
      ['systemAdmin', ...EXEC],
      'A new version of the portal Terms or Privacy Policy waits for the CEO or GM other than the editor (sensitive change legalText) before the portal shows it; the email signature is published at once; audit-logged'
    ),
    setDocumentAsset: only(
      ['systemAdmin', ...EXEC],
      'INT-03: PNG or JPG, 300 KB at most; printed only once a template version with it is approved; audit-logged'
    ),
    setSecuritySettings: only(
      ['systemAdmin', ...EXEC],
      'Session timeout, password policy, sign-in lockout and backup frequency; audit-logged'
    ),
    signOutOtherSessions: only(STAFF_ROLES, 'Own sessions only, except the one making the request'),
    endSession: only(['systemAdmin', ...EXEC], 'Any user’s session except the caller’s current one; audit-logged'),
    runBackup: only(['systemAdmin', ...EXEC], 'Starts an encrypted backup now; audit-logged')
  },
  migration: {
    approveOpeningBalances: only(
      ['accountant'],
      'Posts the opening journal entry; not the uploader; refused in a closed period or when one exists'
    ),
    rejectOpeningBalances: only(['accountant'], 'With a reason')
  },
  security: {
    setUserRoles: only(
      ['systemAdmin'],
      'The roles held besides the main one; not their own, never roles that check each other; audit-logged'
    ),
    createDelegation: only(GRANTORS, 'Their own approvals only, between two times; the CEO or GM approves it'),
    decideDelegation: only(EXEC, 'Never whoever gives or gets it'),
    revokeDelegation: only([...GRANTORS, 'systemAdmin'], 'Whoever gave it, or the CEO, GM or System Administrator'),
    proposeApprovalLimits: only(EXEC, 'The other of the CEO and GM approves the change'),
    decideApprovalLimits: only(EXEC, 'Never whoever proposed it'),
    simulateApprovalPolicy: only(
      [...EXEC, 'systemAdmin'],
      'ROL-06: the approval chain a request would get (kind, amount, project, supplier), with the policy in force or a draft; creates nothing'
    ),
    requestBreakGlass: only(
      ['systemAdmin'],
      'Break-glass: specific roles or operations for at most 8 hours, with the reason; the CEO or GM approves it'
    ),
    decideBreakGlass: only(EXEC, 'Never the requester; starts at once and ends by itself; re-authentication'),
    revokeBreakGlass: only(['systemAdmin', ...EXEC], 'The requester (their own grant), the CEO or GM'),
    decideSensitiveChange: only(
      [...EXEC, 'accountant'],
      'Never whoever proposed it; company and roles: CEO or GM, salary IBAN: Accounts'
    ),
    startTwoFactorSetup: only(STAFF_ROLES, 'Own account only'),
    enableTwoFactor: only(STAFF_ROLES, 'Own account only, with a valid authenticator code'),
    disableTwoFactor: only(
      STAFF_ROLES,
      'Own account only; refused for the sensitive roles (SENSITIVE_TWO_FACTOR_ROLES)'
    ),
    resetTwoFactor: only(['systemAdmin'], 'Lost device: the user enrols again at the next sign-in; audit-logged'),
    assignRole: only(
      ['systemAdmin'],
      'Gives an employee an account with a role or changes it; not their own, never the last active System Administrator; audit-logged'
    ),
    setUserActive: only(
      ['systemAdmin'],
      'Deactivates (no sign-in, session ends) or reactivates an account; not their own, never the last active System Administrator; audit-logged'
    ),
    setAuditorGrant: only(
      ['systemAdmin'],
      'ROL-02: the period an external auditor reads and the last day of the grant; recent sign-in; audit-logged'
    ),
    setLegalHold: only(
      ['ceo'],
      'Event integrity: keeps a record or a range of days out of the tidy and the audit archive; with a reason; recent sign-in'
    ),
    releaseLegalHold: only(['ceo'], 'Event integrity: ends a hold, with a reason; recent sign-in')
  },
  workspace: {
    createEvent: only(
      STAFF_ROLES,
      'Any staff member adds a calendar event; seen by its creator, attendees, CEO and GM'
    ),
    updateEvent: only(STAFF_ROLES, 'Creator, CEO or GM only (engine)'),
    deleteEvent: only(STAFF_ROLES, 'Creator, CEO or GM only (engine)'),
    decideAdmin: only(
      ['accountant', 'hrManager', 'salesManager', 'technicalManager', 'projectManager', ...EXEC],
      'Each item kind is checked again by its own rule'
    )
  },
  ai: {
    askAssistant: only(
      EXEC,
      'Read-only CEO AI assistant (POST for the question text; changes no record); financial facts follow the AI rules'
    ),
    recordPredictionFeedback: only(
      PREDICTION_ROLES,
      'AI-03 / AI-06: confirm an alert, mark it a false alarm or dismiss it with a reason, on the kinds the role sees; changes no business record'
    ),
    proposeThresholds: only(
      EXEC,
      'AI-06: propose new alert thresholds with the reason; they wait for a second approval'
    ),
    decideThresholds: only(EXEC, 'AI-06: the other executive approves or rejects a proposed threshold change')
  },
  /** Payment certificates (IPCs), subcontractors and their certificates, letters of guarantee (src/features/contracting). */
  contracting: {
    createIpc: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'A draft payment certificate for a project and period, one open per project; a Project Manager on the projects he manages'
    ),
    updateIpc: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'While a draft: the period, retention and advance recovery percents, measured quantities (within the approved ones) and deductions'
    ),
    submitIpc: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'Sends the draft to the consultant; its figures are frozen from then on'
    ),
    certifyIpc: only(
      ['projectManager', 'technicalManager', ...EXEC],
      "Records the consultant's certificate (reference, date, net certified up to the claim); never by whoever prepared or changed it"
    ),
    rejectIpc: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'The consultant returned it, with the reason; never by whoever prepared or changed it'
    ),
    reopenIpc: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'A returned certificate back to draft, unless the project has an open or a later one'
    ),
    invoiceIpc: only(
      ['accountant', ...EXEC],
      'The customer invoice for the certified net, against the payment schedule; it waits for approval like any other'
    ),
    createSubcontractor: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'Name, trades, contact, trade licence (unique) and insurance, rating; optional supplier account in AED for its bills'
    ),
    updateSubcontractor: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'The same details, or inactive (no new agreements)'
    ),
    createSubcontract: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'A draft agreement with an active subcontractor: scope, trades, value, retention and advance; a Project Manager on the projects he manages'
    ),
    updateSubcontract: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'Its terms, while a draft'
    ),
    setSubcontractStatus: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'Signed (licence and insurance not expired), then completed or terminated with the reason; not while a certificate waits'
    ),
    createSubcontractCertificate: only(
      ['projectManager', 'technicalManager'],
      'A draft certificate on an active agreement, one at a time: work to date (amount or percent) and back-charges'
    ),
    updateSubcontractCertificate: only(['projectManager', 'technicalManager'], 'While a draft'),
    approveSubcontractCertificate: only(
      ['technicalManager', ...EXEC],
      'Never by whoever prepared or changed it; with an amount to pay'
    ),
    rejectSubcontractCertificate: only(
      ['technicalManager', ...EXEC],
      'With the reason; never by whoever prepared or changed it'
    ),
    billSubcontractCertificate: only(
      ['accountant'],
      "An approved certificate becomes a bill on the subcontractor's supplier account (total with VAT, due in 30 days)"
    ),
    registerGuarantee: only(
      ['accountant', ...EXEC],
      'A letter of guarantee the bank issued: kind, bank and reference (once), beneficiary, project or tender, amount, dates, margin'
    ),
    extendGuarantee: only(['accountant', ...EXEC], "The bank's amendment to a later expiry; kept in its history"),
    releaseGuarantee: only(['accountant', ...EXEC], 'Handed back by the beneficiary: the margin comes back'),
    claimGuarantee: only(
      ['accountant', ...EXEC],
      'Called by the beneficiary while valid, up to its amount; management is told'
    ),
    cancelGuarantee: only(['accountant', ...EXEC], 'Withdrawn before it was used, with the reason')
  },
  /** Equipment and plant, daily site reports, HSE, inspection requests and NCRs (src/features/site). */
  site: {
    createEquipment: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'Owned or hired plant, in the yard or straight on a project; the plate or serial is unique'
    ),
    updateEquipment: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'The register details; the hour meter never runs back; off-hired and retired plant is read-only'
    ),
    moveEquipment: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'Allocate to a project, return to the yard, maintenance, off-hire (rented) or retire (owned, with the reason); kept as history'
    ),
    addEquipmentLog: only(
      DELIVERY,
      'Plant on that project now, one log per piece of plant and day; cost = daily rate × hours worked ÷ 8, at least half a day'
    ),
    createDailyReport: only(
      ['technicalEngineer', 'technician', 'projectManager'],
      'One report per project and day, today or earlier; register plant must be on that project that day'
    ),
    updateDailyReport: only(
      ['technicalEngineer', 'technician', 'projectManager'],
      'Its author only, while it is a draft or returned'
    ),
    submitDailyReport: only(
      ['technicalEngineer', 'technician', 'projectManager'],
      'Its author only; with the workers on site and an activity, unless the whole day was stopped'
    ),
    reviewDailyReport: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'Approve, or return with the reason; a submitted report, never your own'
    ),
    reportIncident: only(
      [...DELIVERY, 'hrManager'],
      'Near misses too; not in the future; injuries name the people hurt; lost days only for a lost-time injury'
    ),
    updateIncident: only(
      [...DELIVERY, 'hrManager'],
      'The report and its investigation (root cause, corrective action) until it is closed'
    ),
    closeIncident: only(['projectManager', 'technicalManager', ...EXEC], 'Needs the corrective action'),
    recordToolboxTalk: only([...DELIVERY, 'hrManager'], 'Today or earlier, on a project that is not completed'),
    requestPermit: only([...DELIVERY, 'hrManager'], 'A window of at most seven days that has not ended'),
    decidePermit: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'Approve, or reject with the reason; never your own request, never after its window ended'
    ),
    closePermit: only(['projectManager', 'technicalManager', ...EXEC], 'An approved permit, once the work is done'),
    createInspection: only(
      ['technicalEngineer', 'projectManager', 'technicalManager', ...EXEC],
      'Work or material, for a day; a re-inspection follows a rejected request of the same project, once'
    ),
    decideInspection: only(
      ['technicalEngineer', 'projectManager', 'technicalManager', ...EXEC],
      "Records the consultant's decision on a pending request; comments with a rejection or approval with comments"
    ),
    cancelInspection: only(
      ['technicalEngineer', 'projectManager', 'technicalManager', ...EXEC],
      'A pending request, with the reason'
    ),
    createNcr: only(
      ['technicalEngineer', 'projectManager', 'technicalManager', ...EXEC],
      'Due today or later; a linked inspection request must be on the same project'
    ),
    updateNcr: only(
      ['technicalEngineer', 'projectManager', 'technicalManager', ...EXEC],
      'Details, root cause and corrective action, until it is closed'
    ),
    closeNcr: only(['technicalEngineer', 'projectManager', 'technicalManager', ...EXEC], 'Needs the corrective action')
  }
} satisfies Record<string, Record<string, AccessRule>>;

/**
 * Who may read each endpoint. Every read is listed (ROL-03): one that is not listed is refused, like a write, so new
 * data is never open to the whole company by mistake. Which rows and fields come back is `rowScopePolicy` below.
 * The screens ask `mayCall` before they read (src/lib/api/setup.ts): a lookup the role may not make stays empty and
 * is never sent, so a page that shows a name from another department keeps working without it.
 */
export const readPolicy = {
  sales: {
    listLeads: only([...SALES, 'marketingManager', 'presalesEngineer', 'technicalManager', ...EXEC]),
    listDeals: only([...SALES, 'presalesEngineer', 'technicalManager', ...EXEC]),
    listQuotations: only(
      [...SALES, 'presalesEngineer', 'accountant', ...EXEC],
      'Accounts reviews the payment schedule'
    ),
    listApprovals: only([...SALES, 'presalesEngineer', 'accountant', ...EXEC]),
    listContracts: only([...SALES, 'presalesEngineer', 'accountant', ...EXEC]),
    quotationPdf: only(
      [...SALES, 'presalesEngineer', 'accountant', ...EXEC],
      'INT-03: the PDF as approved; whoever sees the quotation in the list'
    ),
    contractPdf: only(
      [...SALES, 'presalesEngineer', 'accountant', ...EXEC],
      'INT-03: the PDF; whoever sees the contract in the list'
    ),
    listHandoffs: only([...SALES, ...EXEC]),
    listPartners: only(
      [...SALES, 'presalesEngineer', 'technicalManager', 'technicalEngineer', 'projectManager', 'accountant', ...EXEC],
      'Consultants and main contractors named on submittals and projects'
    ),
    listFollowUps: only([...SALES, 'presalesEngineer', ...EXEC]),
    listTeam: only([...SALES, 'marketingManager', 'presalesEngineer', ...EXEC])
  },
  presales: {
    listSurveys: dept('presales', 'view'),
    listBoqs: dept('presales', 'view', 'Cost and margin only for roles that see cost'),
    getBoq: dept('presales', 'view', 'Cost and margin only for roles that see cost'),
    listSubmittals: dept('presales', 'view'),
    listMaterials: dept('presales', 'view', 'Cost only for roles that see cost'),
    materialPriceHistory: only(
      ['salesManager', 'presalesEngineer', 'technicalManager', ...EXEC],
      'PRE-02: every price change of a catalog item (who, when, old and new, effective date); roles that see costs'
    ),
    listItemLinks: only(
      ['presalesEngineer', 'technicalManager', 'procurementOfficer', 'procurementManager', 'storekeeper', ...EXEC],
      'PRE-03: catalog materials and store items not linked yet, with the pairs of the same model'
    ),
    traceItem: only(
      [
        'salesManager',
        'presalesEngineer',
        'technicalManager',
        'projectManager',
        'procurementOfficer',
        'procurementManager',
        ...EXEC
      ],
      'PRE-03: one item code end to end: BOQs, quotations, projects, material requests and purchase orders'
    )
  },
  marketing: {
    listCampaigns: only(
      [...SALES, 'marketingManager', 'presalesEngineer', ...EXEC],
      'The campaign a lead came from; budgets on the Marketing pages'
    ),
    listContent: dept('marketing', 'view'),
    listDesignRequests: dept('marketing', 'view'),
    listSeoKeywords: dept('marketing', 'view'),
    listAdsIntegrations: only(
      ['marketingManager', 'systemAdmin', ...EXEC],
      'Ads account settings: Marketing Manager and System Admin configure, CEO / GM view'
    )
  },
  clients: {
    list: only(
      [
        ...SALES,
        'marketingManager',
        'presalesEngineer',
        'accountant',
        ...DELIVERY,
        ...PURCHASING,
        ...MAINTENANCE,
        ...EXEC
      ],
      'Sales, Estimation, Marketing and Accounts see the client file; the rest the name, the site and the contact on site'
    ),
    get360: only([...SALES, 'presalesEngineer', ...EXEC])
  },
  workflow: {
    listCases: only(CASE_ROLES, 'Roles with a step in the chain from inquiry to AMC'),
    getFacts: only(CASE_ROLES, 'Roles with a step in the chain from inquiry to AMC')
  },
  projects: {
    list: only(
      [...SALES, 'presalesEngineer', 'accountant', ...DELIVERY, ...PURCHASING, ...MAINTENANCE, ...EXEC],
      'Value, budget, costs and payment terms only for roles that see cost'
    ),
    get: dept('projects', 'view', 'Value, budget, costs and payment terms only for roles that see cost'),
    listUnregistered: only(
      ['projectManager', 'technicalManager', 'accountant', ...EXEC],
      'Signed contracts waiting to be registered as projects'
    ),
    availability: only(
      ['projectManager', 'technicalManager', ...EXEC],
      'Leave dates and load from HR, read-only, for picking a project team'
    ),
    profitability: only(['projectManager', 'technicalManager', 'accountant', ...EXEC], 'Budget, cost and margin'),
    materialReconciliation: only(
      ['projectManager', 'technicalManager', 'procurementManager', ...EXEC],
      'PRJ-06: planned with waste allowance vs issued, returned, consumed and installed; no prices'
    ),
    history: dept('projects', 'view'),
    listLabor: only(
      ['projectManager', 'technicalManager', 'technicalEngineer', 'accountant', ...EXEC],
      'Labour timesheets with hourly cost rates'
    ),
    laborRates: only(
      ['projectManager', 'technicalManager', 'technicalEngineer', 'accountant', ...EXEC],
      'Hourly cost rates derived from HR salaries'
    )
  },
  technical: {
    listTasks: only(
      ['accountant', ...DELIVERY, ...PURCHASING, ...EXEC],
      'Accounts and Procurement for delays and dates'
    ),
    listReports: only(['accountant', ...DELIVERY, ...EXEC]),
    siteReportPdf: only(
      ['accountant', ...DELIVERY, ...EXEC],
      'SRV-02: an approved site report; Site Foreman: his own and those of the sites he works on'
    ),
    listChecklists: only([...DELIVERY, ...EXEC]),
    listSnags: only([...DELIVERY, ...EXEC]),
    listVisits: only([...DELIVERY, ...EXEC], 'Site check-in and location of the crew'),
    listMaterialKits: only(
      ['technicalManager', 'projectManager', 'technicalEngineer', 'procurementManager', ...EXEC],
      'Ready lists a material request is filled from'
    ),
    listWastePercents: only(
      ['technicalManager', 'projectManager', 'technicalEngineer', 'procurementManager', ...EXEC],
      'PRJ-06: each model’s own waste percent, for the over-BOQ preview; nothing about stock'
    ),
    listSrfForms: only(
      ['technicalManager', 'projectManager', 'technicalEngineer', 'procurementManager', ...EXEC],
      'SRF-03: the questions a material request asks for each system'
    ),
    listMaterialIssues: only(
      ['technicalManager', 'projectManager', 'technicalEngineer', 'technician', ...EXEC],
      'Material issued to the site, without prices; the site team: their own projects'
    )
  },
  procurement: {
    listSuppliers: only(
      ['presalesEngineer', 'technicalManager', 'projectManager', 'accountant', ...PURCHASING, ...EXEC],
      'Bank details only for Purchasing, Accounts and management'
    ),
    listMaterialRequests: only(['accountant', ...DELIVERY, ...PURCHASING, ...EXEC]),
    listItemAlternatives: only(
      [
        'technicalManager',
        'projectManager',
        'technicalEngineer',
        'maintenanceManager',
        'maintenanceEngineer',
        'storekeeper',
        'procurementOfficer',
        'procurementManager',
        ...EXEC
      ],
      'PRE-03: the approved alternatives the store keeps, suggested first for a material request substitute'
    ),
    listPurchaseRequests: only(['technicalManager', 'projectManager', 'accountant', ...PURCHASING, ...EXEC]),
    listConsolidationLines: only(
      ['procurementOfficer', 'procurementManager', 'storekeeper', ...EXEC],
      'PRJ-05: approved lines still to buy, by item'
    ),
    listRfqs: only(['projectManager', 'accountant', ...BUYERS, ...EXEC], 'Supplier prices: never the storekeeper'),
    rfqPdf: only(
      ['projectManager', 'accountant', ...BUYERS, ...EXEC],
      'The RFQ as one invited supplier receives it: lines and quantities, the reply deadline and the RFQ terms of its template; never our costs'
    ),
    listPurchaseOrders: only(
      ['accountant', ...DELIVERY, ...PURCHASING, ...EXEC],
      'The site team: orders delivered to site, without prices'
    ),
    purchaseOrderPdf: only(
      ['accountant', 'technicalManager', 'projectManager', ...PURCHASING, ...EXEC],
      'INT-03: an approved purchase order with the PO terms of its template; priced, so not for the site team'
    ),
    materialRequestPdf: only(
      ['accountant', ...DELIVERY, ...PURCHASING, ...EXEC],
      'SRF-03: the material request as raised, with its form answers; quantities only'
    ),
    rfqScores: only(['projectManager', 'accountant', ...BUYERS, ...EXEC], 'Supplier prices: never the storekeeper')
  },
  store: {
    listInventory: only(
      [...PURCHASING, ...EXEC],
      'Stock balances: Procurement only (proposal p.13). PM sees shortages, Accounts sees cost in the books; never engineers'
    ),
    itemLabels: only(
      [...PURCHASING, ...EXEC],
      'STR-04: barcode / QR labels of items (?ids, ?serials=1 one per serial in stock, ?copies)'
    ),
    lookupSerial: only(
      [...PURCHASING, ...EXEC],
      'STR-04: where a scanned serial number is: item, status, store, project, receipt'
    ),
    listMovements: only([...PURCHASING, ...EXEC]),
    listReceipts: only(['technicalManager', 'projectManager', 'accountant', ...PURCHASING, ...EXEC]),
    listAllocations: only(['technicalManager', 'projectManager', 'accountant', ...PURCHASING, ...EXEC]),
    listCostPostings: only(
      ['technicalManager', 'projectManager', 'accountant', ...BUYERS, ...EXEC],
      'Cost of issued stock'
    ),
    listAllocatable: only([...PURCHASING, ...EXEC]),
    listWarehouses: dept('procurement', 'view'),
    listReturns: only([...PURCHASING, ...EXEC]),
    listAdjustments: only([...PURCHASING, ...EXEC]),
    listTransfers: only([...PURCHASING, ...EXEC]),
    listCounts: only([...PURCHASING, ...EXEC]),
    listSupplierReturns: only([...PURCHASING, ...EXEC]),
    listReservations: only(
      [...PURCHASING, ...EXEC],
      'Stock set aside for projects, and the requests that could take it'
    ),
    listReservationMoves: only([...PURCHASING, ...EXEC])
  },
  finance: {
    listInvoices: only(
      [...SALES, 'technicalManager', 'projectManager', 'accountant', ...EXEC],
      'Sales: their clients; project managers: their projects'
    ),
    listPayments: only(
      [...SALES, 'accountant', ...EXEC],
      'Sales: receipts of their clients only, never supplier payments'
    ),
    invoicePdf: only(
      [...SALES, 'technicalManager', 'projectManager', 'accountant', ...EXEC],
      'INT-03: the PDF as issued; whoever sees the invoice in the list'
    ),
    creditNotePdf: only(
      [...SALES, 'technicalManager', 'projectManager', 'accountant', ...EXEC],
      'FIN-05: an approved credit note as its own document; whoever sees the invoice in the list'
    ),
    voucherPdf: only(
      [...SALES, 'accountant', ...EXEC],
      'FIN-05: the receipt voucher (verified receipt) or payment voucher (recorded supplier payment) as issued; whoever sees the payment in the list'
    ),
    refundVoucherPdf: only(
      [...SALES, 'accountant', ...EXEC],
      'FIN-05: the refund voucher of an approved refund, as issued; whoever sees the payment in the list'
    ),
    listBills: only(['accountant', ...EXEC]),
    listPetty: only(['accountant', ...EXEC]),
    listAdvances: anyone('ACC-06: Accounts, CEO and GM see all; everyone else their own'),
    listClaims: anyone('ACC-06: Accounts, CEO and GM see all; everyone else their own'),
    listPayroll: only(
      ['hrManager', 'accountant', ...EXEC],
      "Payroll runs: HR prepares, Accounts reviews and pays; the GM / CEO approve and see totals, not each employee's pay"
    ),
    payrollLines: only(
      ['hrManager', 'accountant'],
      'Payroll lines: HR prepares, Accounts pays; payslips print for HR only'
    ),
    billableTerms: only(['accountant', ...EXEC]),
    boqBillingStatus: only(
      ['accountant', ...EXEC],
      'FIN-03-EXT-01: each BOQ line of a project, contract and approved quantity and amount, billed and left to bill'
    ),
    creditControl: only(
      [...SALES, 'accountant', ...EXEC],
      "ACC-07: each customer's credit limit, payment terms, exposure, overdue days and credit hold (Sales: their own customers)"
    ),
    listProvisions: only(
      ['accountant', ...EXEC],
      'ACC-07: the doubtful-debt (ECL) provision the aging calls for, and those posted'
    ),
    eInvoice: only(
      ['ceo', 'gm', 'accountant'],
      'UAE-03: the PINT AE (UBL 2.1) document of an issued invoice or credit note, and its sends'
    )
  },
  accounting: {
    listAccounts: AUDITED_BOOKS,
    listEntries: AUDITED_BOOKS,
    listPeriods: AUDITED_BOOKS,
    periodChecklist: BOOKS,
    settings: AUDITED_BOOKS,
    listExchangeRates: BOOKS,
    ledger: AUDITED_BOOKS,
    ledgerPdf: BOOKS,
    trialBalance: AUDITED_BOOKS,
    balanceSheet: AUDITED_BOOKS,
    profitAndLoss: AUDITED_BOOKS,
    profitAndLossPdf: BOOKS,
    vatReturn: AUDITED_BOOKS,
    corporateTax: AUDITED_BOOKS,
    cashFlow: AUDITED_BOOKS,
    profitability: BOOKS,
    pnlComparison: BOOKS,
    costCentreReport: BOOKS,
    customerStatement: BOOKS,
    listStatements: BOOKS,
    bookItems: BOOKS,
    listBankAccounts: BOOKS,
    auditTrail: BOOKS,
    listFixedAssets: BOOKS,
    listBudgets: BOOKS
  },
  hr: {
    listEmployees: anyone('The staff directory: name, job, department and work contacts'),
    listProfiles: anyone(
      'HR and management: everyone; salary, bank and identity for HR and Accounts only; others their own'
    ),
    listAttendance: anyone('HR and management: everyone; others their own and their direct reports'),
    listLeave: anyone('HR and management: everyone; others their own requests and their direct reports'),
    listCandidates: only(['hrManager', ...EXEC]),
    payPolicy: only(
      ['hrManager', 'accountant', ...EXEC],
      'The pay rules: deduction types and cap, loans, end of service'
    ),
    listSalaryChanges: only(['hrManager', 'accountant', ...EXEC], "Salary changes, never one's own"),
    settlement: only(['hrManager'], 'What a final settlement starts from'),
    listDeductions: only(['hrManager', 'accountant', ...EXEC], 'Deductions from pay with their evidence'),
    listLoans: only(['hrManager', 'accountant', ...EXEC], 'Employee loans and what is left of each'),
    timePolicy: anyone('The attendance, leave and overtime rules'),
    listAttendanceRequests: anyone('HR and management: everyone; others their own and their direct reports'),
    listOvertime: anyone(
      'HR and management: everyone; others their own and their direct reports; the pay shows to HR and whom it pays'
    ),
    listVehicles: anyone('HR, Accounts and management: every vehicle; others the one they hold'),
    listViolations: anyone('HR, Accounts and management: every case; others what they were charged'),
    fleetCosts: only(
      ['hrManager', 'accountant', ...EXEC],
      'HR-06: the company share of vehicle cases, allocated by department or project'
    ),
    myPay: anyone("One's own payslips once paid in full, deductions and loans"),
    payslipPdf: anyone('HR-11: a payslip of a run paid in full; one’s own only, HR anyone’s'),
    listPayrollHistory: only(
      ['hrManager', 'accountant'],
      'Payslips imported from the old system: read-only, HR and Accounts only, like the payroll lines'
    ),
    listEvaluations: anyone('HR and management: everyone; others their own and their direct reports'),
    listDocuments: only(['hrManager'], 'Employee documents and payslips are HR only'),
    listLetters: only(['hrManager'], 'The HR letters issued to an employee'),
    letterPdf: only(['hrManager'], 'An issued HR letter again: the same stored file'),
    listTraining: anyone('HR and management: everyone; others their own and their direct reports'),
    listAssets: anyone('HR, Accounts and management: every asset; others what they hold'),
    payrollCost: only(
      ['hrManager', ...EXEC],
      'HR reports: payroll cost per month and department, totals only (no salary per person)'
    ),
    teams: only(['accountant', ...DELIVERY, ...MAINTENANCE, ...EXEC], 'Who is on the field and maintenance teams'),
    listDepartments: anyone('ROL-02: departments and sub-departments, their base department and head'),
    listJobTitles: anyone('ROL-02: job titles with their department and grade')
  },
  service: {
    listTickets: only(
      [...SALES, 'presalesEngineer', 'technicalManager', 'technicalEngineer', 'technician', ...MAINTENANCE, ...EXEC],
      'Sales: tickets of their clients; site staff: tickets assigned to them'
    ),
    listAmc: only([...SALES, 'presalesEngineer', ...MAINTENANCE, ...EXEC], 'Sales: their clients'),
    amcPdf: only(
      [...SALES, 'presalesEngineer', ...MAINTENANCE, ...EXEC],
      'The AMC contract with the AMC terms of its template; Sales: their clients'
    ),
    listAmcReady: dept('maintenance', 'view'),
    listPreventive: dept('maintenance', 'view'),
    listDevices: dept('maintenance', 'view'),
    warrantyCertificatePdf: dept(
      'maintenance',
      'view',
      'Once the handover is signed: the installed devices with serials and warranty dates, and the warranty terms (exclusions) of its template'
    ),
    suggestions: dept('maintenance', 'view'),
    listParts: only(
      [...MAINTENANCE, ...EXEC],
      'Parts requested for tickets and visits; their cost only for roles that see cost'
    ),
    listCosts: only(
      ['accountant', 'maintenanceManager', ...EXEC],
      'Labour and transport costs, and the profit of contracts and tickets'
    )
  },
  insights: {
    dashboard: only(EXEC, 'Management dashboard'),
    figures: only(['accountant', 'salesManager', ...EXEC], 'Sales Manager: monthly sales against target only'),
    calendar: anyone('Own department and own entries'),
    notifications: anyone('Own notifications'),
    notificationPrefs: anyone('Own preferences'),
    pushDevices: anyone('INT-01: own browsers with push on, and the VAPID public key'),
    budgetReport: only(
      ['accountant', ...EXEC],
      'The period against the one before, and projects against their budgets'
    ),
    budgetReportPdf: only(['accountant', ...EXEC], 'RPT-01: the same as a bilingual PDF; logged as an export'),
    alertsLog: only(
      ['technicalManager', 'technicalEngineer', 'projectManager', 'accountant', 'systemAdmin', ...EXEC],
      'Project delay alerts and who acknowledged them'
    ),
    listAuditLog: only(['systemAdmin', ...EXEC], 'Who changed what, across the modules'),
    dataAccessLog: only(
      ['ceo', 'gm', 'systemAdmin'],
      'Event integrity: who viewed or exported sensitive data, and every read of the external auditor'
    ),
    settings: everyone('Working days, VAT, reminders and other rules the screens follow; no secrets'),
    listReports: only([...EXEC, 'systemAdmin']),
    listReportSchedules: anyone('Own schedules and those sent to the person; CEO / GM all'),
    integrations: only(
      ['systemAdmin', ...EXEC],
      'Payment gateway, SMS, email, PBX and biometric settings; secrets come back masked'
    ),
    companyProfile: everyone('Company name, address and logo printed on documents'),
    documentTemplates: only(
      ['systemAdmin', ...EXEC],
      'INT-03: header, footer, terms and optional parts of each official PDF, with its versions'
    ),
    documentAssets: only(['systemAdmin', ...EXEC], 'INT-03: the company stamp and authorised signature images on file'),
    legalTexts: only(
      ['systemAdmin', ...EXEC],
      'The portal Terms of Use and Privacy Policy and the email signature, with their versions; empty until set'
    ),
    securitySettings: everyone('Idle sign-out and password rules'),
    listSessions: only(['systemAdmin', ...EXEC], 'Signed-in sessions of every user (device, IP, last activity)'),
    listBackups: only(['systemAdmin', ...EXEC], 'Backup history and restore tests'),
    fixedLists: everyone('Dropdown lists'),
    templates: only(['systemAdmin', ...EXEC]),
    templateSamples: only(['systemAdmin', ...EXEC]),
    salesTargets: only([...SALES, 'systemAdmin', ...EXEC])
  },
  workspace: {
    listEvents: anyone('Entries the person created or is invited to'),
    myDay: anyone('Own work, from the lists the role may read'),
    scan: anyone('The record behind a scanned code, of the lists the role may read')
  },
  ai: {
    predictions: only(
      PREDICTION_ROLES,
      'Predictive risk signals, read-only: CEO / GM all; PM project risks; Procurement and the store stock; Accountant cash flow'
    ),
    predictionFeedback: only(
      PREDICTION_ROLES,
      'AI-03: feedback on the alerts and the accuracy per month, for the kinds the role sees'
    ),
    thresholds: only(EXEC, 'AI-06: the alert thresholds, their changes and the feedback to review them against')
  },
  security: {
    listTwoFactorUsers: only(['systemAdmin', ...EXEC], 'Who is enrolled in 2FA; CEO / GM view only'),
    listUserAccounts: only(['systemAdmin', ...EXEC], 'User accounts, roles and status; CEO / GM view only'),
    listLegalHolds: only(['ceo', 'gm', 'systemAdmin'], 'Event integrity: legal holds in force and released'),
    listDelegations: anyone('Those they gave or were given; CEO, GM and the System Administrator see all'),
    delegationPending: anyone(
      'ROL-04: what already waits for the grantor that the delegate may decide now; the delegate, the grantor, CEO, GM and System Administrator'
    ),
    approvalLimits: only([...EXEC, 'systemAdmin'], 'Amounts above which the GM or CEO approves; empty until set'),
    approvalChains: only(
      [...GRANTORS, 'procurementOfficer', 'salesManager', 'systemAdmin'],
      "ROL-06: a record's approval chain for the inbox: the current and remaining steps and the decisions taken; no amounts"
    ),
    listBreakGlass: only(
      ['systemAdmin', ...EXEC],
      'Break-glass grants and every call made with them: the System Administrator their own, CEO / GM all'
    ),
    listSensitiveChanges: only(
      [...EXEC, 'accountant', 'hrManager', 'systemAdmin'],
      'Changes waiting for a second person (company IBAN/TRN/legal name, salary IBAN, sensitive roles): those the reader decides or proposed'
    ),
    myTwoFactor: everyone('Own enrolment')
  },
  migration: {
    listOpeningBalances: only(['systemAdmin', 'accountant'], 'Migrated opening balances and their approval')
  },
  /** Payment certificates (IPCs), subcontractors and their certificates, letters of guarantee (src/features/contracting). */
  contracting: {
    listIpcs: only(
      ['projectManager', 'technicalManager', 'accountant', ...EXEC],
      'Payment certificates with their figures and invoice; a Project Manager those of the projects he manages'
    ),
    listSubcontractors: only(
      ['projectManager', 'technicalManager', 'procurementManager', 'procurementOfficer', 'accountant', ...EXEC],
      'The subcontractor register with licence and insurance expiries'
    ),
    listSubcontracts: only(
      ['projectManager', 'technicalManager', 'procurementManager', 'procurementOfficer', 'accountant', ...EXEC],
      'Agreements with the work certified on them; a Project Manager those on the projects he manages'
    ),
    listSubcontractCertificates: only(
      ['projectManager', 'technicalManager', 'procurementManager', 'procurementOfficer', 'accountant', ...EXEC],
      'Certificates with their figures and bill; a Project Manager those on the projects he manages'
    ),
    listGuarantees: only(
      ['accountant', 'projectManager', 'technicalManager', 'salesManager', ...EXEC],
      'Letters of guarantee with their expiry and margin; a Project Manager those of the projects he manages'
    ),
    listTenders: only(['accountant', ...EXEC], 'Open tenders (code and title) a bid bond is registered for')
  },
  /** Equipment and plant, daily site reports, HSE, inspection requests and NCRs (src/features/site). */
  site: {
    listSiteProjects: only(
      [...DELIVERY, ...BUYERS, 'accountant', 'hrManager', ...EXEC],
      'Project codes and names for the site screens; no money'
    ),
    listEquipment: only([...DELIVERY, ...BUYERS, 'accountant', ...EXEC], 'The daily rate only for roles that see cost'),
    listEquipmentLogs: only(
      [...DELIVERY, ...BUYERS, 'accountant', ...EXEC],
      'The rate and cost only for roles that see cost'
    ),
    equipmentCosts: only(
      ['projectManager', 'technicalManager', ...BUYERS, 'accountant', ...EXEC],
      'Logged plant cost and hours per project and per piece of plant: the roles that see cost'
    ),
    listDailyReports: only([...DELIVERY, ...EXEC], 'The delivery team and the executives'),
    listIncidents: only([...DELIVERY, 'hrManager', ...EXEC], 'The delivery team, HSE (HR manager) and the executives'),
    listToolboxTalks: only(
      [...DELIVERY, 'hrManager', ...EXEC],
      'The delivery team, HSE (HR manager) and the executives'
    ),
    listPermits: only([...DELIVERY, 'hrManager', ...EXEC], 'The delivery team, HSE (HR manager) and the executives'),
    listInspections: only([...DELIVERY, ...EXEC], 'The delivery team and the executives'),
    listNcrs: only([...DELIVERY, ...EXEC], 'The delivery team and the executives')
  }
} satisfies Record<string, Record<string, AccessRule>>;

/**
 * Row-level scope ("which records"), applied after the endpoint rule above. Proposal p.8: a Sales Engineer sees
 * his own opportunities and his manager sees the team. Roles not listed here see every row the endpoint returns.
 */
export type RowScopeKind = 'own' | 'team' | 'marketing' | 'all';

const rowScopeByRole: Partial<Record<RoleId, Exclude<RowScopeKind, 'all'>>> = {
  salesEngineer: 'own',
  salesManager: 'team',
  marketingManager: 'marketing'
};

export const rowScopeKind = (role: RoleId): RowScopeKind => rowScopeByRole[role] ?? 'all';

const rowScopeRules: Record<RowScopeKind, string> = {
  own: 'Records he owns (`ownerId` is his employee id).',
  team: 'Records owned by his team: the sales staff whose HR profile reports to him (`EmployeeProfile.managerId`), plus his own, unassigned records and leads he entered.',
  marketing:
    'Leads entered by Marketing staff and inbound leads not yet handed to Sales (status `new`), the clients of those leads, workflow cases still at the lead stage, and campaign-level aggregates (`marketing.listCampaigns`). No deals, quotations, contracts or follow-ups; the sales team list only to hand a lead to an engineer.',
  all: 'Every row. CEO and GM; Estimation too, because one estimation team surveys and prices every deal and needs the lead, deal and quotation behind each survey and BOQ; and the back-office roles (Accounts, Projects, Technical, Procurement) that pick up records from every sales engineer. Delivery records are narrowed separately: a Project Manager sees only the projects he manages and a Site Foreman only the site tasks assigned to him.'
};

/**
 * Endpoints that apply the row scope, with the record that decides. Reads drop rows outside the scope (a single
 * record answers 403); writes answer 403 when any target record is outside it. Implemented in `src/mocks/rowScope.ts`.
 */
export const rowScopePolicy = {
  sales: {
    listLeads: 'lead',
    listDeals: 'deal',
    listQuotations: 'quotation; its cost only for roles that see cost',
    listApprovals: 'quotation of the approval',
    listContracts: 'contract',
    quotationPdf: 'quotation',
    contractPdf: 'contract',
    listHandoffs: 'handoff',
    listFollowUps: 'follow-up',
    listTeam: 'sales employee (Marketing sees the list to hand leads over)',
    createLead: 'new owner',
    assignLeads: 'leads and the new owner',
    convertLeads: 'leads',
    disqualifyLeads: 'leads',
    setLeadFollowUp: 'lead',
    rateLead: 'lead',
    moveDeal: 'deal',
    reopenDeal: 'deal',
    requestLost: 'deal',
    decideLost: 'deal',
    cancelQuotation: 'quotation',
    updateDiscount: 'quotation',
    submitQuotations: 'quotations',
    reviewPaymentSchedule: 'quotation',
    proposeScheduleChange: 'quotation',
    reviewScheduleChange: 'quotation',
    recordScheduleChangeConsent: 'quotation',
    reviseQuotation: 'quotation',
    approveQuotations: 'quotations',
    rejectQuotation: 'quotation',
    sendContractLink: 'contract',
    revokeContractLink: 'contract',
    logVerbalAcceptance: 'contract',
    requestStartException: 'contract',
    convertToProject: 'contract',
    createFollowUp: 'client and the follow-up owner',
    completeFollowUps: 'follow-ups',
    updateFollowUp: 'follow-up',
    closeFollowUp: 'follow-up',
    setTarget: 'sales employee',
    reassignClients: 'clients and the new owner'
  },
  presales: {
    listSurveys: 'survey (deal owner)',
    listBoqs: 'BOQ (deal owner); selling prices only, without cost and margin, for roles that do not see cost',
    getBoq: 'BOQ (deal owner); selling prices only, without cost and margin, for roles that do not see cost',
    listMaterials: 'cost only for roles that see cost',
    generateQuotation: 'BOQ (deal owner)',
    requestSurvey: 'deal owner',
    startBoq: 'survey (deal owner)'
  },
  clients: {
    list: 'client owner; value, balance, tax number, credit limit and terms only for Sales, Estimation, Accounts and management',
    get360: 'client owner',
    update: 'client owner'
  },
  workflow: {
    listCases: 'sales owner of the case; its value only for Sales and roles that see cost',
    getFacts: 'sales owner of the case; each record behind a step only for roles that may read its list'
  },
  insights: {
    calendar:
      'owner of sales entries (surveys, follow-ups, quotation expiry, contracts); entries of a department only for roles that see it',
    figures: 'Sales Manager: monthly sales and target only',
    alertsLog: 'reminders, exports and refused calls only for CEO / GM and the System Administrator'
  },
  projects: {
    list: 'project (Project Manager: projects he manages, `pmId`; Sales: their projects); money only for roles that see cost',
    get: 'project (Project Manager: projects he manages); money only for roles that see cost',
    profitability: 'project (Project Manager: projects he manages)',
    materialReconciliation: 'project (Project Manager: projects he manages)',
    history: 'project (Project Manager: projects he manages)'
  },
  technical: {
    listTasks: 'site task (Technician: tasks assigned to him, `assigneeId`)',
    listReports: 'site report (Technician: his own and those of the sites he works on)',
    siteReportPdf: 'site report (Technician: his own and those of the sites he works on)',
    listChecklists: 'checklist (Technician: the sites he works on)',
    listSnags: 'snag (Technician: the sites he works on)',
    listVisits: 'site visit (Technician: his own)',
    moveTask: 'site task (Technician: tasks assigned to him)',
    updateTask: 'site task (Technician: tasks assigned to him)'
  },
  procurement: {
    listSuppliers: 'bank details only for Purchasing, Accounts and management',
    listMaterialRequests: 'line costs left out for the site team',
    listPurchaseOrders: 'the site team: orders delivered straight to site, without prices'
  },
  finance: {
    listInvoices: 'client owner (Sales); project (Project Manager: projects he manages)',
    listPayments: 'client owner (Sales: receipts of their clients, never supplier payments)',
    invoicePdf: 'invoice: client owner (Sales); project (Project Manager: projects he manages)',
    creditNotePdf: 'invoice: client owner (Sales); project (Project Manager: projects he manages)',
    voucherPdf: 'payment: client owner (Sales: receipts of their clients, never supplier payments)',
    refundVoucherPdf: 'payment: client owner (Sales: receipts of their clients)',
    creditControl: 'client owner (Sales: their own customers)'
  },
  hr: {
    listProfiles: 'employee (HR, management and Accounts: everyone; others: themselves and their direct reports)',
    listLeave: 'employee (HR and management: everyone; others: themselves and their direct reports)',
    listAttendance: 'employee (HR and management: everyone; others: themselves and their direct reports)',
    listAttendanceRequests: 'employee (HR and management: everyone; others: themselves and their direct reports)',
    listOvertime: 'employee (HR and management: everyone; others: themselves and their direct reports)',
    listEvaluations: 'employee (HR and management: everyone; others: themselves and their direct reports)',
    listTraining: 'employee (HR and management: everyone; others: themselves and their direct reports)',
    listAssets: 'holder (HR, Accounts and management: every asset; others: what they hold)'
  },
  service: {
    listTickets: 'client owner (Sales); ticket (Site Foreman and Site Engineer: assigned to them)',
    listAmc: 'client owner (Sales)',
    amcPdf: 'AMC: client owner (Sales)',
    listAmcReady: 'money only for roles that see cost',
    listPreventive: 'visit (Maintenance Engineer, Site Foreman, Site Engineer: assigned to them)'
  }
} satisfies Record<string, Record<string, string>>;

function lookup(table: Record<string, Record<string, AccessRule>>, domain: string, operation: string) {
  return table[domain]?.[operation];
}

export function ruleFor(domain: string, operation: string, isRead: boolean): AccessRule | undefined {
  return lookup(isRead ? readPolicy : writePolicy, domain, operation);
}

export function allowedRoles(rule: AccessRule): RoleId[] {
  if ('roles' in rule) return [...rule.roles];
  return roles.filter((r) => can(r.id, rule.dept, rule.action)).map((r) => r.id);
}

/**
 * Whether a role may call an operation. An operation that is not listed is refused.
 */
export function roleMayCall(role: RoleId, domain: string, operation: string, isRead: boolean): boolean {
  const rule = ruleFor(domain, operation, isRead);
  if (!rule) return false;
  return allowedRoles(rule).includes(role);
}

/** The same for the person at the screen: acting for someone else, only what they delegated (ROL-04). */
export function mayCall(role: RoleId, domain: string, operation: string, isRead: boolean): boolean {
  if (!roleMayCall(role, domain, operation, isRead)) return false;
  const areas = delegatedAreas();
  if (!areas) return true;
  const open = isRead && allowedRoles(ruleFor(domain, operation, isRead)!).length >= STAFF_ROLES.length;
  return areasCover(areas, `${domain}.${operation}`, open);
}

/** Stock balances (and how much of a request the store covered) follow the inventory read rule: never engineers. */
export function seesStockBalances(role: RoleId): boolean {
  return mayCall(role, 'store', 'listInventory', true);
}

/** The role × endpoint table written to docs/permissions-matrix.md. */
export function renderPermissionsMatrix(): string {
  const ids = roles.map((r) => r.id);
  const header = `| Endpoint | Rule | ${ids.join(' | ')} |`;
  const divider = `| --- | --- | ${ids.map(() => ':-:').join(' | ')} |`;
  const section = (title: string, table: Record<string, Record<string, AccessRule>>) =>
    Object.entries(table)
      .filter(([, ops]) => Object.keys(ops).length > 0)
      .map(([domain, ops]) => {
        const rows = Object.entries(ops).map(([op, rule]) => {
          const allowed = new Set(allowedRoles(rule));
          const source = 'roles' in rule ? 'roles' : `${rule.dept}:${rule.action}`;
          const note = rule.note ? ` — ${rule.note}` : '';
          return `| \`${domain}.${op}\` | ${source}${note} | ${ids.map((id) => (allowed.has(id) ? '✔' : '')).join(' | ')} |`;
        });
        return [`### ${title}: ${domain}`, '', header, divider, ...rows, ''].join('\n');
      })
      .join('\n');
  const legend = roles.map((r) => `- \`${r.id}\` — ${r.label.en}`).join('\n');
  return [
    '# Permissions matrix',
    '',
    'Generated from `src/lib/accessPolicy.ts` by `npm run docs:permissions`. Do not edit by hand.',
    '',
    'Every endpoint not listed is refused (403).',
    'Record-level rules (segregation of duties, such as "nobody approves their own request") are enforced',
    'by the engines and are noted in the Rule column where they apply.',
    '',
    '## Roles',
    '',
    legend,
    '',
    '## Writes',
    '',
    section('Writes', writePolicy),
    '## Reads',
    '',
    section('Reads', readPolicy),
    renderRowScope()
  ].join('\n');
}

function renderRowScope(): string {
  const byKind = (kind: RowScopeKind) =>
    kind === 'all'
      ? 'every other role'
      : roles
          .filter((r) => rowScopeKind(r.id) === kind)
          .map((r) => `\`${r.id}\``)
          .join(', ');
  const kinds: RowScopeKind[] = ['own', 'team', 'marketing', 'all'];
  const endpoints = Object.entries(rowScopePolicy).flatMap(([domain, ops]) =>
    Object.entries(ops).map(([op, decides]) => `| \`${domain}.${op}\` | ${decides} |`)
  );
  return [
    '## Row-level scope',
    '',
    'Applied after the endpoint rule. Reads drop rows outside the caller’s scope (a single record answers 403);',
    'writes answer 403 when any target record is outside it.',
    '',
    '| Scope | Roles | Sees and changes |',
    '| --- | --- | --- |',
    ...kinds.map((kind) => `| ${kind} | ${byKind(kind)} | ${rowScopeRules[kind]} |`),
    '',
    '| Endpoint | Decided by |',
    '| --- | --- |',
    ...endpoints,
    ''
  ].join('\n');
}
