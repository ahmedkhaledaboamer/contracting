import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { z } from 'zod';
import { FormDialog } from '../components/ui/FormDialog';
import { createApiClient } from '../lib/api/client';
import { withRequestContext } from '../lib/api/requestContext';
import { employees } from '../data/employees';
import { profiles } from '../data/hr';
import { projects } from '../data/projects';
import { clearAllDrafts, readDraft, saveDraft } from '../lib/offline/formDraft';
import { store } from '../store';
import { budgetReport } from '../mocks/budgetReport';
import { updateEmployee } from './backoffice/engine';
import { isAccountActive, userAccounts } from './security/engine';

describe('T-46: one key for each write', () => {
  const answers = (...statuses: number[]) => {
    const mock = vi.fn<typeof fetch>();
    statuses.forEach((status) =>
      mock.mockResolvedValueOnce(
        new Response('{}', { status, headers: { 'X-Server-Time': new Date(Date.now() + 3_600_000).toISOString() } })
      )
    );
    vi.stubGlobal('fetch', mock);
    return (call: number) => mock.mock.calls[call][1]?.headers as Record<string, string>;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the key when the write is sent again after a sign-in refresh, and changes it for the next write', async () => {
    const headers = answers(401, 200, 200);
    const client = createApiClient('http://api.test', { onUnauthorized: async () => true });
    await client.request('POST', '/items', { body: {} });
    await client.request('POST', '/items', { body: {} });
    expect(headers(0)['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers(1)['Idempotency-Key']).toBe(headers(0)['Idempotency-Key']);
    expect(headers(2)['Idempotency-Key']).not.toBe(headers(0)['Idempotency-Key']);
  });

  it('sends no key with a read, and when the record was read in the server clock with an edit', async () => {
    const headers = answers(200, 200);
    const client = createApiClient('http://api.test');
    await client.request('GET', '/items');
    expect(headers(0)['Idempotency-Key']).toBeUndefined();
    const seenAt = Date.now();
    await withRequestContext({ key: 'outbox-entry-00001', seenAt }, () => client.request('PATCH', '/items/1'));
    expect(headers(1)['Idempotency-Key']).toBe('outbox-entry-00001');
    // This device's clock is an hour behind the server's.
    expect(Date.parse(headers(1)['X-Seen-At']) - seenAt).toBeGreaterThan(3_500_000);
  });
});

describe('UX-01: a form keeps its text', () => {
  beforeEach(clearAllDrafts);
  const schema = z.object({ text: z.string().min(1), amount: z.string() });
  const form = (open: boolean, onClose = () => {}) => (
    <Provider store={store}>
      <FormDialog
        open={open}
        onClose={onClose}
        title="Report"
        submitLabel="Save"
        schema={schema}
        draft="visit-tk-1"
        fields={[
          { name: 'text', label: 'Findings', type: 'textarea' },
          { name: 'amount', label: 'Amount', type: 'amount' }
        ]}
        onSubmit={() => {}}
      />
    </Provider>
  );

  it('puts the text back after the page was lost, never an amount, and forgets it once closed', () => {
    const first = render(form(true));
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: 'Panel replaced' } });
    expect(readDraft('visit-tk-1')).toEqual({ text: 'Panel replaced' });
    first.unmount();

    const again = render(form(true));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Findings').value).toBe('Panel replaced');
    again.rerender(form(false));
    expect(readDraft('visit-tk-1')).toBeNull();
  });

  it('clears the restored text on request, and everything on sign-out', () => {
    saveDraft('visit-tk-1', { text: 'Old words' });
    render(form(true));
    fireEvent.click(screen.getByRole('button', { name: 'Clear it' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Findings').value).toBe('');
    saveDraft('other', { text: 'x' });
    clearAllDrafts();
    expect(readDraft('other')).toBeNull();
  });
});

describe('RPT-01: budget report', () => {
  it('compares a period with the one before it and each open project with its budget', () => {
    const report = budgetReport('2026-11-01', '2026-11-30');
    expect(report.company.map((c) => c.key)).toEqual(['revenue', 'costOfSales', 'expenses', 'netProfit']);
    report.company.forEach((c) => expect(c.change).toBeCloseTo(c.actual - c.previous, 2));
    expect(report.projects).toHaveLength(projects.filter((p) => p.status !== 'completed').length);
    report.projects.forEach((p) => expect(p.left).toBeCloseTo(p.budget - p.actual, 2));
    expect(report.totals.actual).toBeCloseTo(
      report.projects.reduce((s, p) => s + p.actual, 0),
      2
    );
    expect(() => budgetReport('2026-12-01', '2026-11-01')).toThrow('validation.invalid');
  });
});

describe('ROL-02: moving and leaving', () => {
  const mover = employees.find((e) => e.dept === 'sales' && !userAccounts.some((a) => a.employeeId === e.id))!;
  const profile = profiles.find((p) => p.employeeId === mover.id)!;
  afterEach(() => {
    const at = userAccounts.findIndex((a) => a.employeeId === mover.id);
    if (at >= 0) userAccounts.splice(at, 1);
    profile.leaveDate = undefined;
    mover.dept = 'sales';
  });
  const give = () =>
    userAccounts.push({
      employeeId: mover.id,
      role: 'salesEngineer',
      extraRoles: ['presales'] as never,
      active: true,
      builtIn: false
    });
  const save = (dept: 'sales' | 'procurement') =>
    updateEmployee(
      mover.id,
      {
        name: mover.name.en,
        title: mover.title.en,
        dept,
        branch: mover.branch,
        email: mover.email,
        phone: mover.phone,
        nationality: profile.nationality.en,
        nationalId: profile.nationalId,
        birthDate: profile.birthDate,
        hireDate: profile.hireDate,
        contractType: profile.contractType,
        contractEnd: profile.contractEnd
      },
      'emp-1'
    );

  it('closes the account whose role does not work in the new department', () => {
    give();
    save('sales');
    expect(isAccountActive(mover.id)).toBe(true);
    save('procurement');
    const account = userAccounts.find((a) => a.employeeId === mover.id)!;
    expect(account.active).toBe(false);
    expect(account.extraRoles).toEqual([]);
  });

  it('closes the account the day after the last working day', () => {
    give();
    profile.leaveDate = '2099-01-01';
    expect(isAccountActive(mover.id)).toBe(true);
    profile.leaveDate = '2020-01-01';
    expect(isAccountActive(mover.id)).toBe(false);
  });
});
