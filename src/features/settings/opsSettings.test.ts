import { afterEach, describe, expect, it } from 'vitest';
import { approveBoq, captureLead, completeSurvey, convertLead, generateQuotation, submitBoq } from '../handoff/engine';
import { computeAutomaticAlerts, resetAutomaticAlertsForTests } from '../alerts/engine';
import { documentExpiryAlerts } from '../hr/complianceEngine';
import { expiryThresholdOf } from '../service/amcTerms';
import { businessHoursBetween } from '../service/reports';
import { opsSettingsMock } from '../../mocks/opsSettingsMock';
import {
  appSettings,
  automationSettings,
  holidayDates,
  integrationSettings,
  nextCode,
  paymentSchedule,
  sequences,
  updateSequence
} from '../../data/settings';
import { defaultAutomation, defaultHolidays, defaultPaymentSchedule } from '../../config/settingsDefaults';
import { addBusinessHours } from '../../utils/businessTime';
import { REAUTH_OPERATIONS } from '../auth/reauth';
import type { AppNotification } from '../../types/domain';
import type { EmployeeDocument, Invoice } from '../../types/backoffice';
import { automationError, missingIntegrationFields, previewCode, scheduleError, scheduleTotal } from './opsRules';

const ctx = { actorId: 'emp-1' };
const DAY = 86_400_000;
const schedule = (...percents: number[]) => defaultPaymentSchedule.map((m, i) => ({ ...m, percent: percents[i] }));

afterEach(() => {
  paymentSchedule.splice(0, paymentSchedule.length, ...structuredClone(defaultPaymentSchedule));
  Object.assign(automationSettings, structuredClone(defaultAutomation));
  appSettings.holidays = structuredClone(defaultHolidays);
  resetAutomaticAlertsForTests();
});

describe('default payment schedule (Settings › Approvals)', () => {
  it('must total 100% over one installment or more', () => {
    expect(scheduleError(schedule(40, 40, 20))).toBeNull();
    expect(scheduleTotal(schedule(50, 40, 20))).toBe(110);
    expect(scheduleError(schedule(50, 40, 20))).toBe('settings.approvals.schedule.err.total');
    expect(scheduleError(schedule(100, 0, 0))).toBe('settings.approvals.schedule.err.line');
    expect(scheduleError([])).toBe('settings.approvals.schedule.err.rows');
    // SAL-03: any number of installments.
    const rows = (...percents: number[]) => percents.map((percent, i) => ({ label: { en: `P${i}`, ar: '' }, percent }));
    expect(scheduleError(rows(100))).toBeNull();
    expect(scheduleError(rows(30, 30, 20, 10, 10))).toBeNull();
    expect(scheduleError([{ label: { en: ' ', ar: '' }, percent: 100 }])).toBe('settings.approvals.schedule.err.line');
    expect(() => opsSettingsMock.setPaymentSchedule({ milestones: schedule(50, 30, 30) }, ctx)).toThrow(
      'settings.approvals.schedule.err.total'
    );
    expect(paymentSchedule.map((m) => m.percent)).toEqual([40, 40, 20]);
  });

  it('is used by every new quotation, which has no validity period (SAL-09)', () => {
    opsSettingsMock.setPaymentSchedule({ milestones: schedule(30, 50, 20) }, ctx);
    const { lead } = captureLead({
      name: 'Settings schedule client',
      contact: 'Settings contact',
      phone: '+971551230987',
      email: 'settings-schedule@example.com',
      cityId: 'dubai',
      campaignId: 'MKT-002',
      systems: ['masonry'],
      projectType: 'fitout',
      value: 40_000,
      ownerId: 'emp-4'
    });
    const { survey } = convertLead(lead.id);
    const { boq } = completeSurvey(survey.id);
    submitBoq(boq.code);
    approveBoq(boq.code, 'emp-11');
    const quotation = generateQuotation(boq.code);
    expect(quotation.paymentSchedule.map((m) => m.percent)).toEqual([30, 50, 20]);
    expect(quotation.validUntil).toBeUndefined();
  });
});

describe('automation timings (Settings › Automation)', () => {
  const invoiceDue = (days: number): Invoice =>
    ({
      id: `inv-settings-${days}`,
      code: `INV-S-${days}`,
      clientId: 'c1',
      kind: 'progress',
      currency: 'AED',
      net: 1000,
      vat: 50,
      total: 1050,
      paid: 0,
      status: 'sent',
      issueDate: new Date().toISOString(),
      dueDate: new Date(Date.now() + days * DAY - 60_000).toISOString()
    }) as Invoice;

  const reminders = (invoice: Invoice) =>
    computeAutomaticAlerts({
      tasks: [],
      projects: [],
      invoices: [invoice],
      amcs: [],
      leads: [],
      documents: [],
      notifications: [] as AppNotification[]
    }).filter((n) => n.title.en.startsWith('Installment reminder'));

  it('reminds the set number of days before the due date', () => {
    expect(reminders(invoiceDue(5))).toHaveLength(0);
    resetAutomaticAlertsForTests();
    opsSettingsMock.setAutomation({ installmentReminderDaysBefore: 5 }, ctx);
    const sent = reminders(invoiceDue(5));
    expect(sent).toHaveLength(2);
    expect(sent[0].body.en).toBe('Due in 5 days');
  });

  it('repeats an overdue reminder at the set interval', () => {
    expect(reminders(invoiceDue(-4))).toHaveLength(0);
    resetAutomaticAlertsForTests();
    opsSettingsMock.setAutomation({ installmentRepeatEveryDays: 2 }, ctx);
    expect(reminders(invoiceDue(-4))).toHaveLength(2);
  });

  it('uses the set expiry stages for employee documents and contracts', () => {
    const document = {
      id: 'doc-s',
      employeeId: 'emp-4',
      kind: 'passport',
      number: 'P1',
      expiry: new Date(Date.now() + 45 * DAY).toISOString()
    } as EmployeeDocument;
    expect(documentExpiryAlerts([document], new Date())).toHaveLength(0);
    expect(documentExpiryAlerts([document], new Date(), [60, 30, 10])[0].days).toBe(60);
    expect(expiryThresholdOf(45)).toBeUndefined();
    expect(expiryThresholdOf(45, [60, 30, 10])).toBe(60);
    expect(expiryThresholdOf(0, [60, 30, 10])).toBe(0);
  });

  it('refuses values out of range and stages out of order', () => {
    expect(automationError({ taskEscalationDays: 0 })).toBe('settings.automation.err.range');
    expect(automationError({ documentExpiryDays: [7, 15, 30] })).toBe('settings.automation.err.stageOrder');
    expect(() => opsSettingsMock.setAutomation({ paymentLinkDays: 365 }, ctx)).toThrow('settings.automation.err.range');
    expect(automationSettings.paymentLinkDays).toBe(7);
  });
});

describe('SLA clock (Settings › Service & SLA)', () => {
  const hours = appSettings.businessHours;

  it('uses the UAE working week, Monday to Friday', () => {
    expect([...hours.weekdays].sort()).toEqual([1, 2, 3, 4, 5]);
    // Friday 20 Nov 2026, 16:00 + 4 business hours: 1 hour on Friday, 3 on Monday (Saturday and Sunday are off).
    const due = new Date(addBusinessHours(new Date(2026, 10, 20, 16, 0), 4, hours));
    expect([due.getDate(), due.getHours()]).toEqual([23, 11]);
  });

  it('skips public holidays saved in Settings', () => {
    opsSettingsMock.setAppSettings(
      { holidays: [...appSettings.holidays, { date: '2026-11-23', name: { en: 'Test holiday', ar: 'عطلة تجريبية' } }] },
      ctx
    );
    expect(holidayDates()).toContain('2026-11-23');
    const due = new Date(addBusinessHours(new Date(2026, 10, 20, 16, 0), 4, hours, holidayDates()));
    expect([due.getDate(), due.getHours()]).toEqual([24, 11]);
    // Commemoration Day and National Day (1 to 3 Dec 2026) are skipped when measuring a response too.
    const open = new Date(2026, 11, 1, 16, 0);
    const answered = new Date(2026, 11, 4, 9, 0);
    expect(businessHoursBetween(open, answered, hours)).toBe(20);
    expect(businessHoursBetween(open, answered, hours, holidayDates())).toBe(1);
  });

  it('lets a working weekday keep hours of its own (ROL-05)', () => {
    const saved = structuredClone(appSettings.businessHours);
    expect(() =>
      opsSettingsMock.setAppSettings({ businessHours: { ...saved, days: { 5: { start: 13, end: 9 } } } }, ctx)
    ).toThrow('settings.service.err.dayHours');
    // Friday 08:00–13:00; Saturday is not worked, so its hours are dropped.
    opsSettingsMock.setAppSettings(
      { businessHours: { ...saved, days: { 5: { start: 8, end: 13 }, 6: { start: 9, end: 12 } } } },
      ctx
    );
    expect(appSettings.businessHours.days).toEqual({ 5: { start: 8, end: 13 } });
    // Friday 15 Jan 2027, 12:00 + 2 working hours: 1 before 13:00, 1 from Monday 08:00.
    expect(addBusinessHours('2027-01-15T12:00:00+04:00', 2, appSettings.businessHours)).toBe(
      new Date('2027-01-18T09:00:00+04:00').toISOString()
    );
    opsSettingsMock.setAppSettings({ businessHours: { ...saved, days: {} } }, ctx);
    expect(appSettings.businessHours.days).toEqual({});
  });

  it('refuses a holiday list with a repeated date', () => {
    const twice = [defaultHolidays[0], defaultHolidays[0]];
    expect(() => opsSettingsMock.setAppSettings({ holidays: twice }, ctx)).toThrow(
      'settings.service.holidays.err.duplicate'
    );
  });
});

describe('document numbering (Settings › Finance & tax)', () => {
  it('previews the exact next code after a change', () => {
    expect(previewCode({ prefix: 'INV', width: 3, yearly: true, last: 4 }, 2026)).toBe('INV-2026-005');
    const event = sequences.find((s) => s.id === 'event');
    if (!event) throw new Error('missing sequence');
    updateSequence({ id: 'event', prefix: 'evt', width: 4 });
    const preview = previewCode(event);
    expect(preview).toMatch(/^EVT-\d{4}$/);
    expect(nextCode('event')).toBe(preview);
    expect(() => updateSequence({ id: 'event', prefix: 'INV' })).toThrow('settings.finance.numbering.prefixTaken');
    expect(() => updateSequence({ id: 'event', width: 9 })).toThrow('settings.finance.numbering.badWidth');
  });
});

describe('integrations (Settings › Integrations)', () => {
  it('keeps secrets masked and tests the saved fields', async () => {
    const saved = await opsSettingsMock.saveIntegration(
      { id: 'sms', fields: { provider: 'Unifonic', senderId: 'Apexaora', apiKey: 'sk_live_abcdef123456' } },
      ctx
    );
    expect(saved.fields.apiKey).toBe('••••3456');
    expect(JSON.stringify(integrationSettings)).not.toContain('sk_live_abcdef123456');
    // Saving again without the key keeps the masked one on file.
    opsSettingsMock.saveIntegration(
      { id: 'sms', fields: { provider: 'Unifonic', senderId: 'Apexaora', apiKey: '' } },
      ctx
    );
    // INT-02: nothing to test an SMS account against yet, so it is never called connected.
    expect((await opsSettingsMock.testIntegration({ id: 'sms' }, ctx)).status).toBe('unverified');
    // E-invoicing: the simulated provider driver connects (development behaviour), so documents can be sent.
    opsSettingsMock.saveIntegration(
      {
        id: 'eInvoicing',
        fields: {
          provider: 'Demo ASP',
          apiUrl: 'https://asp.example.com',
          participantId: '0235:100200300400500',
          apiKey: 'key-00001234'
        }
      },
      ctx
    );
    expect((await opsSettingsMock.testIntegration({ id: 'eInvoicing' }, ctx)).status).toBe('connected');
    const email = {
      provider: 'SMTP',
      domain: 'example.test',
      fromAddress: 'no-reply@example.test',
      apiKey: 'x-secret'
    };
    opsSettingsMock.saveIntegration({ id: 'email', fields: email }, ctx);
    expect((await opsSettingsMock.testIntegration({ id: 'email' }, ctx)).error).toBe(
      'settings.integrations.err.server'
    );
    // S-4: a new server drops the key on file; it is typed again for that server.
    opsSettingsMock.saveIntegration({ id: 'email', fields: { ...email, host: 'mail.example.test', apiKey: '' } }, ctx);
    expect((await opsSettingsMock.testIntegration({ id: 'email' }, ctx)).error).toBe(
      'settings.integrations.err.missing'
    );
    opsSettingsMock.saveIntegration({ id: 'email', fields: { ...email, host: 'mail.example.test' } }, ctx);
    expect((await opsSettingsMock.testIntegration({ id: 'email' }, ctx)).status).toBe('connected');
    expect(missingIntegrationFields('pbx', { provider: '3CX', serverUrl: 'x', apiKey: '••••1234' })).toEqual([
      'consentAnnouncement'
    ]);
  });

  it('never shows part of a short key, and allows only public servers (S-4)', async () => {
    const saved = await opsSettingsMock.saveIntegration(
      { id: 'sms', fields: { provider: 'Unifonic', senderId: 'Apexaora', apiKey: 'pw-1234' } },
      ctx
    );
    expect(saved.fields.apiKey).toBe('••••••••');
    const email = {
      provider: 'SMTP',
      domain: 'example.test',
      fromAddress: 'no-reply@example.test',
      apiKey: 'x-secret'
    };
    for (const host of ['127.0.0.1', 'localhost', '169.254.169.254', 'db.internal'])
      expect(() => opsSettingsMock.saveIntegration({ id: 'email', fields: { ...email, host } }, ctx)).toThrow();
    for (const serverUrl of ['http://pbx.example.com', 'https://10.0.0.5', 'https://pbx.example.com:6379'])
      expect(() =>
        opsSettingsMock.saveIntegration({ id: 'pbx', fields: { provider: '3CX', serverUrl, apiKey: 'k' } }, ctx)
      ).toThrow();
    expect(REAUTH_OPERATIONS).toEqual(expect.arrayContaining(['insights.saveIntegration', 'insights.testIntegration']));
  });
});
