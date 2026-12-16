/**
 * SEC-04: sensitive actions need a recent sign-in. The API refuses such a call with 428 when the session's last
 * password check is older than Settings › Security › reauthMinutes; the client then asks for the password again
 * (and the authenticator code when 2FA is on) and sends the call once more.
 */
export const REAUTH_STATUS = 428;
export const REAUTH_MESSAGE = 'auth.reauth.required';

/**
 * The calls that need a recent sign-in, as `domain.operation`: access and roles, two-factor resets, security and
 * finance settings, provider secrets, period close, money leaving the company and salary changes. The API keeps the
 * same list (config/security.php `reauth_operations`).
 */
export const REAUTH_OPERATIONS = [
  'security.assignRole',
  'security.setUserRoles',
  'security.setUserActive',
  'security.disableTwoFactor',
  'security.resetTwoFactor',
  'insights.setSecuritySettings',
  'insights.saveIntegration',
  'insights.testIntegration',
  'insights.setCompanyProfile',
  'insights.setDocumentAsset',
  'security.decideSensitiveChange',
  // S-6: the salary bank account (the employee record no longer carries it).
  'hr.setSalaryAccount',
  'insights.setFinanceSettings',
  'insights.setTaxRate',
  'insights.applyImport',
  'accounting.closePeriod',
  'accounting.reopenPeriod',
  'accounting.closeYear',
  'accounting.updateSettings',
  'finance.executePayment',
  // ACC-07: the GM's credit hold override and the doubtful-debt provision postings.
  'finance.overrideCreditHold',
  'finance.postProvision',
  'finance.reverseProvision',
  'finance.refundPayment',
  'finance.decideRefund',
  'finance.voidInvoice',
  'finance.decideWriteOff',
  'finance.payPayroll',
  'procurement.decideSupplierBank',
  'procurement.decideSupplierAccount',
  'hr.setSalary',
  'migration.approveOpeningBalances',
  'finance.addPayrollPayment',
  'hr.decideSalaryChange',
  'hr.disburseLoan',
  'finance.issueAdvance',
  'finance.payClaim',
  'security.decideDelegation',
  'security.decideApprovalLimits',
  // ROL-06: proposing approval limits or chains.
  'security.proposeApprovalLimits',
  'security.decideBreakGlass',
  'accounting.transferBetweenBanks',
  // ACC-01: the GM / CEO approving the P&L budget.
  'accounting.decideBudgets',
  // ROL-02: the external auditor's period; 08 Event integrity: legal holds (the CEO sets and releases them).
  'security.setAuditorGrant',
  'security.setLegalHold',
  'security.releaseLegalHold'
] as const;

export const needsRecentSignIn = (endpoint: string) => (REAUTH_OPERATIONS as readonly string[]).includes(endpoint);

/** Whether a password check at `authenticatedAt` (ms) still covers a sensitive action at `now`. */
export const signedInRecently = (authenticatedAt: number | null, minutes: number, now = Date.now()) =>
  authenticatedAt !== null && now - authenticatedAt <= minutes * 60_000;

/* ---------- the prompt: one open request, however many calls were refused ---------- */

let pending: Promise<boolean> | null = null;
let settle: ((confirmed: boolean) => void) | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Opens the password prompt and resolves true once the user confirmed, false when they cancelled. */
export function requestReauth(): Promise<boolean> {
  if (pending) return pending;
  pending = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  notify();
  return pending;
}

/** Closes the prompt; every call waiting on it is retried (confirmed) or fails with the 428 (cancelled). */
export function finishReauth(confirmed: boolean) {
  const resolve = settle;
  pending = null;
  settle = null;
  notify();
  resolve?.(confirmed);
}

export const isReauthOpen = () => pending !== null;

export function onReauthChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
