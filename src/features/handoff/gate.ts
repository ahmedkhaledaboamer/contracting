import type { Contract, ProjectGate } from '../../types/records';
import type { Invoice } from '../../types/backoffice';
import { invoices } from '../../data/finance';
import { projects } from '../../data/projects';

/**
 * The project-creation gate. A contract becomes a project only when (a) every page is signed and
 * (b) the first installment is fully covered by payments Finance has verified, or the GM / CEO allowed the start
 * without it (SAL-03). Kept in its own module
 * so the hand-off and operations engines can both check it without importing each other.
 */

/** The first-installment proforma (later its tax invoice): raised from the contract, or the project's advance invoice for older records. */
export function advanceInvoiceOf(contract: Pick<Contract, 'id' | 'projectCode'>): Invoice | undefined {
  const fromContract = invoices.find(
    (i) => i.contractId === contract.id && i.kind === 'advance' && i.status !== 'rejected' && i.status !== 'void'
  );
  if (fromContract) return fromContract;
  const project = contract.projectCode ? projects.find((p) => p.code === contract.projectCode) : undefined;
  return project ? invoices.find((i) => i.projectId === project.id && i.kind === 'advance') : undefined;
}

export function projectGate(contract: Contract): ProjectGate {
  const pagesTotal = contract.pages.length;
  const pagesSigned = contract.pages.filter((p) => p.signedAt).length;
  const invoice = advanceInvoiceOf(contract);
  const firstPaymentVerified = invoice ? invoice.paid >= invoice.total : false;
  return {
    pagesSigned,
    pagesTotal,
    firstPaymentVerified,
    advanceInvoiceId: invoice?.id,
    exception: contract.startException,
    ready:
      pagesTotal > 0 &&
      pagesSigned === pagesTotal &&
      (firstPaymentVerified || contract.startException?.status === 'approved')
  };
}

/** The first reason the gate is closed, as a translation key, or undefined when it is open. */
export function gateBlocker(gate: ProjectGate): string | undefined {
  if (gate.pagesTotal === 0 || gate.pagesSigned < gate.pagesTotal) return 'contracts.blocked.pages';
  if (!gate.firstPaymentVerified && gate.exception?.status !== 'approved') return 'contracts.blocked.payment';
  return undefined;
}
