import type {
  Guarantee,
  PaymentCertificate,
  SubcontractAgreement,
  SubcontractCertificate,
  Subcontractor
} from '../types/contracting';

/*
 * Records of the Contracting module (src/features/contracting). Projects, clients, suppliers and opportunities are
 * referenced by id. The demo records are made through the engine's own steps (the end of
 * src/features/contracting/engine.ts), so their figures, links and history are worked out exactly as a new one's
 * would be.
 */

/** Client payment certificates (IPCs), oldest first. */
export const paymentCertificates: PaymentCertificate[] = [];

/** The subcontractor register. */
export const subcontractors: Subcontractor[] = [];

/** Subcontract agreements, one per subcontractor and scope on a project. */
export const subcontracts: SubcontractAgreement[] = [];

/** Subcontractor certificates (their monthly valuations), oldest first. */
export const subcontractCertificates: SubcontractCertificate[] = [];

/** Letters of guarantee issued by the banks on the company's behalf. */
export const guarantees: Guarantee[] = [];
