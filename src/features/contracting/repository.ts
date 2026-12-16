import type {
  GuaranteeCancelInput,
  GuaranteeClaimInput,
  GuaranteeExtendInput,
  GuaranteeInput,
  GuaranteeReleaseInput,
  GuaranteeView,
  IpcCertifyInput,
  IpcCreateInput,
  IpcUpdateInput,
  IpcView,
  SubcontractCertificateInput,
  SubcontractCertificateView,
  SubcontractInput,
  Subcontractor,
  SubcontractorInput,
  SubcontractStatusInput,
  SubcontractView,
  TenderOption
} from '../../types/contracting';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  accountingKeys,
  billKeys,
  guaranteeKeys,
  invoiceKeys,
  ipcKeys,
  projectKeys,
  subcontractKeys,
  subcontractorKeys,
  summaryKeys
} from '../../lib/api/queryKeys';

const certificates = [ipcKeys.all];
/** Agreements show the work certified on them, so a certificate's change refreshes both lists. */
const subcontracts = [subcontractKeys.all];
const letters = [guaranteeKeys.all];

/**
 * The Contracting API: payment certificates, subcontractors, subcontract certificates, letters of guarantee. Who may
 * call each endpoint: the `contracting` blocks of src/lib/accessPolicy.ts.
 */
export const contractingContract = {
  /* Client payment certificates (IPCs): the project team prepares and submits them, records the consultant's
     decision; Accounts invoices them. */
  listIpcs: read<IpcView[]>('/contracting/certificates'),
  createIpc: write<IpcView, IpcCreateInput>('POST', '/contracting/certificates', certificates),
  updateIpc: write<IpcView, IpcUpdateInput>('PUT', '/contracting/certificates/:id', certificates),
  submitIpc: write<IpcView, { id: string }>('POST', '/contracting/certificates/:id/submit', certificates),
  certifyIpc: write<IpcView, IpcCertifyInput>('POST', '/contracting/certificates/:id/certify', certificates),
  rejectIpc: write<IpcView, { id: string; reason: string }>(
    'POST',
    '/contracting/certificates/:id/reject',
    certificates
  ),
  reopenIpc: write<IpcView, { id: string }>('POST', '/contracting/certificates/:id/reopen', certificates),
  invoiceIpc: write<IpcView, { id: string }>('POST', '/contracting/certificates/:id/invoice', [
    ipcKeys.all,
    invoiceKeys.all,
    accountingKeys.all,
    projectKeys.all,
    ...summaryKeys
  ]),

  /* Subcontractors, their agreements and their certificates; Accounts bills the approved certificates. */
  listSubcontractors: read<Subcontractor[]>('/contracting/subcontractors'),
  createSubcontractor: write<Subcontractor, SubcontractorInput>('POST', '/contracting/subcontractors', [
    subcontractorKeys.all
  ]),
  updateSubcontractor: write<Subcontractor, SubcontractorInput & { id: string }>(
    'PUT',
    '/contracting/subcontractors/:id',
    [subcontractorKeys.all]
  ),
  listSubcontracts: read<SubcontractView[]>('/contracting/subcontracts'),
  createSubcontract: write<SubcontractView, SubcontractInput>('POST', '/contracting/subcontracts', subcontracts),
  updateSubcontract: write<SubcontractView, SubcontractInput & { id: string }>(
    'PUT',
    '/contracting/subcontracts/:id',
    subcontracts
  ),
  setSubcontractStatus: write<SubcontractView, SubcontractStatusInput>(
    'POST',
    '/contracting/subcontracts/:id/status',
    subcontracts
  ),
  listSubcontractCertificates: read<SubcontractCertificateView[]>('/contracting/subcontract-certificates'),
  createSubcontractCertificate: write<SubcontractCertificateView, SubcontractCertificateInput>(
    'POST',
    '/contracting/subcontract-certificates',
    subcontracts
  ),
  updateSubcontractCertificate: write<
    SubcontractCertificateView,
    Omit<SubcontractCertificateInput, 'agreementId'> & { id: string }
  >('PUT', '/contracting/subcontract-certificates/:id', subcontracts),
  approveSubcontractCertificate: write<SubcontractCertificateView, { id: string }>(
    'POST',
    '/contracting/subcontract-certificates/:id/approve',
    subcontracts
  ),
  rejectSubcontractCertificate: write<SubcontractCertificateView, { id: string; reason: string }>(
    'POST',
    '/contracting/subcontract-certificates/:id/reject',
    subcontracts
  ),
  billSubcontractCertificate: write<SubcontractCertificateView, { id: string }>(
    'POST',
    '/contracting/subcontract-certificates/:id/bill',
    [subcontractKeys.all, billKeys.all, accountingKeys.all, ...summaryKeys]
  ),

  /* Letters of guarantee: registered and kept up to date by Accounts. */
  listGuarantees: read<GuaranteeView[]>('/contracting/guarantees'),
  listTenders: read<TenderOption[]>('/contracting/tenders'),
  registerGuarantee: write<GuaranteeView, GuaranteeInput>('POST', '/contracting/guarantees', letters),
  extendGuarantee: write<GuaranteeView, GuaranteeExtendInput>('POST', '/contracting/guarantees/:id/extend', letters),
  releaseGuarantee: write<GuaranteeView, GuaranteeReleaseInput>('POST', '/contracting/guarantees/:id/release', letters),
  claimGuarantee: write<GuaranteeView, GuaranteeClaimInput>('POST', '/contracting/guarantees/:id/claim', letters),
  cancelGuarantee: write<GuaranteeView, GuaranteeCancelInput>('POST', '/contracting/guarantees/:id/cancel', letters)
};

export const contractingRepository = createRepository(contractingContract, apiClient, 'contracting');
