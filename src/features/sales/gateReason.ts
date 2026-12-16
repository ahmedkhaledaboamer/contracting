import type { ProjectGate } from '../../types/records';

/** The translation key for why a contract cannot become a project yet, or undefined when it can. */
export function gateReason(gate: ProjectGate | undefined): string | undefined {
  if (!gate) return undefined;
  if (gate.pagesSigned < gate.pagesTotal) return 'contracts.blocked.pages';
  if (!gate.firstPaymentVerified && gate.exception?.status !== 'approved') return 'contracts.blocked.payment';
  return undefined;
}
