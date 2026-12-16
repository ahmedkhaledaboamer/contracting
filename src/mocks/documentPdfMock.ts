import type { MockImplementation } from '../lib/api/contract';
import type { salesContract } from '../features/sales/repository';
import type { financeContract } from '../features/finance/repository';
import type { payContract } from '../features/hr/payContract';
import type { procurementContract } from '../features/procurement/repository';
import type { technicalContract } from '../features/technical/repository';
import type { insightsContract } from '../features/insights/repository';
import type { serviceContract } from '../features/service/repository';
import type { lettersContract } from '../features/hr/lettersContract';
import { contracts, quotations } from '../data/chain';
import { amcContracts, invoices, payments, payrollRuns } from '../data/finance';
import { materialRequests, purchaseOrders, rfqs } from '../data/procurement';
import { projects, siteReports } from '../data/projects';
import { suppliers } from '../data/suppliers';
import { issueLetter, letterPdf, letterProblem, listLetters } from '../features/hr/hrLetters';
import { exportLog } from '../features/alerts/engine';
import { linesOf } from '../features/hr/payLines';
import { roleOfUser } from '../lib/permissions';
import {
  DocumentError,
  amcPdf,
  contractPdf,
  creditNotePdf,
  invoicePdf,
  materialRequestPdf,
  onePagePdf,
  payslipPdf,
  purchaseOrderPdf,
  quotationPdf,
  refundVoucherPdf,
  rfqPdf,
  siteReportPdf,
  voucherPdf,
  warrantyCertificatePdf,
  type IssuedPdf
} from '../features/documents/issuedPdf';
import { MockHttpError } from './createHandlers';

/**
 * INT-03 (FIN-05, SRF-03, SRV-02, HR-11): the server PDFs of the official documents, as the API's DocumentController.
 * Which roles may call each is the access policy, which records the row scope (src/mocks/rowScope.ts); when each is
 * official and who sees a payslip, features/documents/issuedPdf.ts. The file is a one-page stand-in; the screens keep
 * printing in the browser.
 */
const answer = <T = IssuedPdf>(make: () => T): T => {
  try {
    return make();
  } catch (error) {
    if (error instanceof DocumentError) throw new MockHttpError(error.status, error.message);
    throw error;
  }
};

export const salesPdfMock: Pick<MockImplementation<typeof salesContract>, 'quotationPdf' | 'contractPdf'> = {
  quotationPdf: ({ id }) => answer(() => quotationPdf(quotations.find((q) => q.id === id))),
  contractPdf: ({ id }) => answer(() => contractPdf(contracts.find((c) => c.id === id)))
};

export const financePdfMock: Pick<
  MockImplementation<typeof financeContract>,
  'invoicePdf' | 'creditNotePdf' | 'voucherPdf' | 'refundVoucherPdf'
> = {
  invoicePdf: ({ id }) => answer(() => invoicePdf(invoices.find((i) => i.id === id))),
  creditNotePdf: ({ id, noteId }) =>
    answer(() =>
      creditNotePdf(
        invoices.find((i) => i.id === id),
        noteId
      )
    ),
  voucherPdf: ({ id }) => answer(() => voucherPdf(payments.find((p) => p.id === id))),
  refundVoucherPdf: ({ id, code }) =>
    answer(() =>
      refundVoucherPdf(
        payments.find((p) => p.id === id),
        code
      )
    )
};

export const procurementPdfMock: Pick<
  MockImplementation<typeof procurementContract>,
  'purchaseOrderPdf' | 'materialRequestPdf' | 'rfqPdf'
> = {
  rfqPdf: ({ id, supplierId }) =>
    answer(() =>
      rfqPdf(
        rfqs.find((r) => r.id === id),
        supplierId,
        suppliers.find((s) => s.id === supplierId)?.code
      )
    ),
  purchaseOrderPdf: ({ id }) => answer(() => purchaseOrderPdf(purchaseOrders.find((p) => p.id === id))),
  materialRequestPdf: ({ id }) => answer(() => materialRequestPdf(materialRequests.find((m) => m.id === id)))
};

/** SRV: the AMC contract (Sales: their clients, by the row scope) and the warranty certificate of a project. */
export const servicePdfMock: Pick<MockImplementation<typeof serviceContract>, 'amcPdf' | 'warrantyCertificatePdf'> = {
  amcPdf: ({ id }) => answer(() => amcPdf(amcContracts.find((a) => a.id === id))),
  warrantyCertificatePdf: ({ id }) => answer(() => warrantyCertificatePdf(projects.find((p) => p.id === id)))
};

/** HR letters from the employee record: HR only (the access policy). */
export const lettersMock: MockImplementation<typeof lettersContract> = {
  issueLetter: ({ id, ...input }, { actorId }) => {
    const problem = letterProblem(id, input);
    if (problem) throw new MockHttpError(422, problem.key, { [problem.field]: problem.key });
    return answer(() => issueLetter(id, input, actorId));
  },
  listLetters: ({ id }) => answer(() => listLetters(id)),
  letterPdf: ({ letterId }) => answer(() => letterPdf(letterId))
};

export const technicalPdfMock: Pick<MockImplementation<typeof technicalContract>, 'siteReportPdf'> = {
  siteReportPdf: ({ id }) => answer(() => siteReportPdf(siteReports.find((r) => r.id === id)))
};

export const hrPdfMock: Pick<MockImplementation<typeof payContract>, 'payslipPdf'> = {
  payslipPdf: ({ runId, employeeId }, { actorId }) =>
    answer(() => {
      const run = payrollRuns.find((r) => r.id === runId);
      const ids = run ? linesOf(run).map((l) => l.employeeId) : [];
      return payslipPdf(run, ids, employeeId, roleOfUser(actorId), actorId);
    })
};

/** A report PDF is an export: it is logged (SEC-05), like the API's BudgetReport / AccountingReportPdf. */
export function reportPdf(actorId: string, name: string, title: string, rows: number): IssuedPdf {
  exportLog.unshift({ at: new Date().toISOString(), actorId, name: title, format: 'print', rows });
  return { name, url: onePagePdf(title) };
}

export const insightsPdfMock: Pick<MockImplementation<typeof insightsContract>, 'budgetReportPdf'> = {
  budgetReportPdf: ({ from, to }, { actorId }) =>
    reportPdf(actorId, `budget-${from}-${to}.pdf`, `Budget comparison ${from} - ${to}`, 0)
};
