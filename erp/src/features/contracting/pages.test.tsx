import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getResponse, type HttpHandler } from 'msw';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Provider } from 'react-redux';
import type { RoleId } from '../../types/domain';
import type { PaymentCertificate, SubcontractCertificate } from '../../types/contracting';
import { i18n } from '../../lib/i18n';
import { store } from '../../store';
import { queryClient } from '../../lib/queryClient';
import { setupApi } from '../../lib/api/setup';
import {
  guarantees,
  paymentCertificates,
  subcontractCertificates,
  subcontractors,
  subcontracts
} from '../../data/contracting';
import { authHandlers } from '../../mocks/authMock';
import { createHandlers } from '../../mocks/createHandlers';
import { contractingMock } from '../../mocks/contractingMock';
import { financeMock, hrMock, insightsMock } from '../../mocks/backofficeMock';
import { procurementMock, projectsMock } from '../../mocks/operationsMock';
import { clientsMock } from '../../mocks/salesMock';
import { authRepository } from '../auth/repository';
import { establishSession } from '../auth/session';
import { clientsContract } from '../clients/repository';
import { financeContract } from '../finance/repository';
import { hrContract } from '../hr/repository';
import { insightsContract } from '../insights/repository';
import { procurementContract } from '../procurement/repository';
import { projectsContract } from '../projects/repository';
import { contractingContract } from './repository';
import { CertificatesPage } from './routes/CertificatesPage';
import { GuaranteesPage } from './routes/GuaranteesPage';
import { SubcontractorsPage } from './routes/SubcontractorsPage';

/*
 * The Contracting screens against the mock API, as the roles that use them: what each one sees and may do. Only the
 * endpoints the screens call are served (the whole mock API also seeds the other modules' demo stories).
 */

const handlers: HttpHandler[] = [
  ...authHandlers,
  ...createHandlers(contractingContract, contractingMock, { domain: 'contracting' }),
  ...createHandlers(projectsContract, projectsMock, { domain: 'projects' }),
  ...createHandlers(procurementContract, procurementMock, { domain: 'procurement' }),
  ...createHandlers(clientsContract, clientsMock, { domain: 'clients' }),
  ...createHandlers(hrContract, hrMock, { domain: 'hr' }),
  ...createHandlers(financeContract, financeMock, { domain: 'finance' }),
  ...createHandlers(insightsContract, insightsMock, { domain: 'insights' })
];

async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
  const request = new Request(url, { ...init, signal: undefined });
  return (await getResponse(handlers, request)) ?? new Response(null, { status: 404 });
}

beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(mockFetch));
  queryClient.setDefaultOptions({ queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: false } });
  setupApi();
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  cleanup();
  queryClient.clear();
});

const as = async (role: RoleId) => establishSession(await authRepository.demoSwitch({ role }));

function open(path: string, component = CertificatesPage) {
  const rootRoute = createRootRoute({ component, notFoundComponent: () => null });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: [path] }) });
  render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
}

const t = (key: string) => i18n.t(key);
const first = (status: PaymentCertificate['status']) => paymentCertificates.find((c) => c.status === status)!;
const button = (key: string) => screen.queryByRole('button', { name: t(key) });

describe('Contracting › Payment certificates', { timeout: 30_000 }, () => {
  it('lists the certificates with their tiles for the Project Manager, who may start one', async () => {
    await as('projectManager');
    open('/');
    expect(await screen.findByText(first('invoiced').code)).toBeTruthy();
    expect(screen.getByText(t('contracting.ipc.tiles.certifiedMonth'))).toBeTruthy();
    expect(button('contracting.ipc.new')).toBeTruthy();
  });

  it('lets the Project Manager measure a draft, and flags a quantity past the approved one', async () => {
    await as('projectManager');
    const draft = first('draft');
    open(`/?open=${draft.id}`);
    const line = draft.lines[0];
    const input = await screen.findByRole('spinbutton', {
      name: `${t('contracting.ipc.lines.cumulative')} · ${line.name.en}`
    });
    expect(button('contracting.ipc.submit')).toBeTruthy();
    act(() => {
      fireEvent.change(input, { target: { value: String(line.approvedQty + 10) } });
    });
    await waitFor(() => expect(screen.getAllByText(t('contracting.ipc.err.overApproved')).length).toBeGreaterThan(0));
  });

  it("has the Technical Manager record the consultant's decision on a submitted certificate", async () => {
    await as('technicalManager');
    const submitted = first('submitted');
    open(`/?open=${submitted.id}`);
    await screen.findAllByText(submitted.code, { exact: false });
    const certify = await screen.findByRole('button', { name: t('contracting.ipc.certify') });
    expect((certify as HTMLButtonElement).disabled).toBe(false);
    expect(button('contracting.ipc.reject')).toBeTruthy();
  });

  it('shows Accounts the certified certificate to invoice, and nothing to prepare', async () => {
    await as('accountant');
    const certified = first('certified');
    open(`/?open=${certified.id}`);
    expect(await screen.findByRole('button', { name: t('contracting.ipc.invoiceAction') })).toBeTruthy();
    expect(button('contracting.ipc.new')).toBeNull();
    expect(button('contracting.ipc.certify')).toBeNull();
  });
});

describe('Contracting › Subcontractors', { timeout: 30_000 }, () => {
  const certificate = (status: SubcontractCertificate['status']) =>
    subcontractCertificates.find((c) => c.status === status)!;
  const firmOf = (c: SubcontractCertificate) =>
    subcontractors.find((s) => s.id === subcontracts.find((a) => a.id === c.agreementId)?.subcontractorId)!;

  it('shows Procurement the register, with the papers running out soon flagged', async () => {
    await as('procurementManager');
    open('/', SubcontractorsPage);
    expect(await screen.findByText(subcontractors[0].code)).toBeTruthy();
    expect(screen.getAllByText(t('contracting.sub.alerts.expiring')).length).toBeGreaterThan(0);
    expect(button('contracting.sub.new')).toBeTruthy();
  });

  it('opens a linked certificate on its tab, for the Technical Manager to approve or reject', async () => {
    await as('technicalManager');
    const draft = certificate('draft');
    expect(draft.makers).not.toContain('emp-11');
    open(`/?certificate=${draft.id}`, SubcontractorsPage);
    const approve = await screen.findByRole('button', { name: t('contracting.spc.approve') });
    expect((approve as HTMLButtonElement).disabled).toBe(false);
    expect(button('contracting.spc.reject')).toBeTruthy();
    expect(screen.getByText(t('contracting.spc.figures.title'))).toBeTruthy();
  });

  it('lets the Project Manager change his draft, and leaves its approval to someone else', async () => {
    await as('projectManager');
    open(`/?certificate=${certificate('draft').id}`, SubcontractorsPage);
    expect(await screen.findByRole('button', { name: t('contracting.spc.edit') })).toBeTruthy();
    expect(button('contracting.spc.approve')).toBeNull();
  });

  it('has Accounts enter the bill of an approved certificate on the subcontractor’s supplier account', async () => {
    await as('accountant');
    const approved = certificate('approved');
    expect(firmOf(approved).supplierId).toBeTruthy();
    open(`/?certificate=${approved.id}`, SubcontractorsPage);
    const bill = await screen.findByRole('button', { name: t('contracting.spc.billAction') });
    expect((bill as HTMLButtonElement).disabled).toBe(false);
    expect(button('contracting.spc.new')).toBeNull();
    expect(button('contracting.spc.approve')).toBeNull();
  });

  it('offers to mark a draft agreement as signed', async () => {
    await as('technicalManager');
    const draft = subcontracts.find((a) => a.status === 'draft')!;
    open(`/?agreement=${draft.id}`, SubcontractorsPage);
    expect(await screen.findByRole('button', { name: t('contracting.sct.sign') })).toBeTruthy();
    expect(button('contracting.sct.edit')).toBeTruthy();
  });
});

describe('Contracting › Letters of guarantee', { timeout: 30_000 }, () => {
  const extended = () => guarantees.find((g) => g.kind === 'advancePayment' && g.extensions.length > 0)!;
  const bidBond = () => guarantees.find((g) => g.kind === 'bidBond')!;

  it('gives Accounts the totals and the register, and the steps on a guarantee running out', async () => {
    await as('accountant');
    open(`/?open=${extended().id}`, GuaranteesPage);
    expect(await screen.findByRole('button', { name: t('contracting.lg.extend') })).toBeTruthy();
    expect(button('contracting.lg.release')).toBeTruthy();
    expect(button('contracting.lg.claim')).toBeTruthy();
    expect(screen.getAllByText(t('contracting.lg.expiringSoon')).length).toBeGreaterThan(0);
    expect(screen.getByText(t('contracting.lg.tiles.exposure'))).toBeTruthy();
    expect(button('contracting.lg.new')).toBeTruthy();
  });

  it('lets the Project Manager follow his projects’ guarantees, without bid bonds or changes', async () => {
    await as('projectManager');
    open(`/?open=${extended().id}`, GuaranteesPage);
    expect(await screen.findAllByText(extended().code, { exact: false })).toBeTruthy();
    expect(screen.queryByText(bidBond().code)).toBeNull();
    expect(button('contracting.lg.extend')).toBeNull();
    expect(button('contracting.lg.new')).toBeNull();
  });

  it('shows the Sales Manager the bid bonds of the tenders', async () => {
    await as('salesManager');
    open('/', GuaranteesPage);
    expect(await screen.findByText(bidBond().code)).toBeTruthy();
    expect(button('contracting.lg.new')).toBeNull();
  });
});
