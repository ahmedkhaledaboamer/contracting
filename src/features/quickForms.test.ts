import { describe, expect, it } from 'vitest';
import { captureLead, completeSurvey, convertLead, requestSurvey, startBoq, type LeadInput } from './handoff/engine';
import { updateClient } from './clients/engine';
import { closeFollowUp, updateFollowUp } from './sales/engine';
import { updateCampaign } from './marketing/engine';
import { addSubmittalFile, updateMaterial } from './presales/engine';
import { boqs, leads } from '../data/chain';
import { campaignRecords } from '../data/marketing';
import { catalog } from '../data/catalog';
import { followUps, submittals } from '../data/salesRecords';

const SALES_ENGINEER = 'emp-4';
const PRESALES = 'emp-10';
const GM = 'emp-2';

let serial = 0;
const unique = () => `${Date.now()}${++serial}`;

function leadInput(overrides: Partial<LeadInput> = {}): LeadInput {
  const token = unique();
  return {
    name: `Quick forms ${token}`,
    contact: `Contact ${token}`,
    phone: `+97156${token.slice(-7)}`,
    email: `quick-forms-${token}@example.com`,
    cityId: 'dubai',
    campaignId: 'MKT-002',
    systems: ['masonry'],
    projectType: 'fitout',
    value: 25_000,
    ownerId: SALES_ENGINEER,
    ...overrides
  };
}

const visit = { siteAddress: 'Villa 12, Street 4, Al Barsha', date: '2026-12-01', engineerId: PRESALES };

describe('Quick New: site survey', () => {
  it('schedules the survey Sales requested, with the site address and a visit task', () => {
    const { deal, lead } = captureLead(leadInput());
    convertLead(lead.id);
    const survey = requestSurvey({ dealId: deal.id, ...visit }, PRESALES);
    expect(survey.status).toBe('scheduled');
    expect(survey.siteAddress).toBe(visit.siteAddress);
    expect(followUps.some((x) => x.surveyId === survey.id && x.kind === 'surveyVisit')).toBe(true);
  });

  it('converts an unconverted lead only for roles that may convert (Sales edit)', () => {
    const { deal } = captureLead(leadInput());
    expect(() => requestSurvey({ dealId: deal.id, ...visit }, PRESALES)).toThrow('crmForms.blocked.convertFirst');
    const survey = requestSurvey({ dealId: deal.id, ...visit }, GM);
    expect(leads.find((l) => l.dealId === deal.id)?.status).toBe('converted');
    expect(survey.dealId).toBe(deal.id);
  });

  it('needs a site address and a Pre-Sales engineer, and refuses a completed survey', () => {
    const { deal, lead } = captureLead(leadInput());
    const { survey } = convertLead(lead.id);
    expect(() => requestSurvey({ dealId: deal.id, ...visit, siteAddress: ' ' }, PRESALES)).toThrow(
      'crmForms.blocked.siteAddress'
    );
    expect(() => requestSurvey({ dealId: deal.id, ...visit, engineerId: SALES_ENGINEER }, PRESALES)).toThrow(
      'crmForms.blocked.engineer'
    );
    completeSurvey(survey.id);
    expect(() => requestSurvey({ dealId: deal.id, ...visit }, PRESALES)).toThrow('crmForms.blocked.surveyDone');
  });
});

describe('Quick New: BOQ', () => {
  it('starts one BOQ per completed survey only', () => {
    const { lead } = captureLead(leadInput());
    const { survey } = convertLead(lead.id);
    expect(() => startBoq(survey.id)).toThrow('crmForms.blocked.surveyNotDone');
    const { boq } = completeSurvey(survey.id);
    expect(() => startBoq(survey.id)).toThrow('crmForms.blocked.boqExists');
    boqs.splice(boqs.indexOf(boq), 1);
    const started = startBoq(survey.id);
    expect(started.surveyCode).toBe(survey.code);
    expect(started.status).toBe('draft');
  });
});

describe('record edits', () => {
  it('updates a client and carries the details to its open leads; a company needs an email, job title and address', () => {
    const { lead } = captureLead(leadInput());
    const details = {
      name: 'Edited Client LLC',
      contact: 'New Contact',
      phone: `+97150${unique().slice(-7)}`,
      email: '',
      type: 'company' as const,
      cityId: 'abuDhabi',
      jobTitle: 'Procurement Lead',
      address: 'Tower 2, Al Reem Island, Abu Dhabi'
    };
    expect(() => updateClient(lead.clientId, details)).toThrow('lead.blocked.b2bEmail');
    const ok = { ...details, email: 'office@edited.example' };
    expect(() => updateClient(lead.clientId, { ...ok, jobTitle: '' })).toThrow('lead.blocked.b2bJobTitle');
    expect(() => updateClient(lead.clientId, { ...ok, address: ' ' })).toThrow('lead.blocked.b2bAddress');
    const client = updateClient(lead.clientId, ok);
    expect(client.type).toBe('company');
    expect(client.address).toBe('Tower 2, Al Reem Island, Abu Dhabi');
    expect(client.contacts[0].role.en).toBe('Procurement Lead');
    const updated = leads.find((l) => l.id === lead.id);
    expect(updated?.email).toBe('office@edited.example');
    expect(updated?.clientType).toBe('company');
    expect(updated?.name.en).toBe('Edited Client LLC');
    expect(updated).toMatchObject({ jobTitle: 'Procurement Lead', address: 'Tower 2, Al Reem Island, Abu Dhabi' });
  });

  it('refuses a phone number that another client uses', () => {
    const first = captureLead(leadInput()).lead;
    const second = captureLead(leadInput()).lead;
    expect(() =>
      updateClient(second.clientId, {
        name: 'Second',
        contact: 'Contact',
        phone: first.phone,
        email: '',
        type: 'individual',
        cityId: 'dubai'
      })
    ).toThrow('crmForms.blocked.duplicate');
  });

  it('reschedules an open follow-up and closes it only with an outcome', () => {
    const row = followUps.find((x) => x.status !== 'done' && (x.kind ?? 'followUp') === 'followUp');
    if (!row) throw new Error('no open follow-up in the demo data');
    updateFollowUp(row.id, { channel: 'visit', dueDate: '2027-01-10', subject: 'Site walk' });
    expect(row.channel).toBe('visit');
    expect(() => closeFollowUp(row.id, ' ')).toThrow('crmForms.blocked.outcome');
    closeFollowUp(row.id, 'Client agreed to the survey');
    expect(row.status).toBe('done');
    expect(() => updateFollowUp(row.id, { channel: 'call', dueDate: '2027-01-11', subject: 'x' })).toThrow(
      'crmForms.blocked.followUpClosed'
    );
  });

  it('keeps a campaign budget at or above its spend', () => {
    const record = campaignRecords.find((r) => r.status !== 'completed' && r.spent > 0);
    if (!record) throw new Error('no running campaign in the demo data');
    const changes = {
      name: 'Renamed',
      channel: { en: 'Instagram', ar: 'Ø¥Ù†Ø³ØªØºØ±Ø§Ù…' },
      startDate: record.startDate
    };
    expect(() => updateCampaign(record.id, { ...changes, budget: record.spent - 1, endDate: record.endDate })).toThrow(
      'crmForms.blocked.budgetBelowSpent'
    );
    updateCampaign(record.id, { ...changes, budget: record.spent + 1000, endDate: record.endDate });
    expect(record.budget).toBe(record.spent + 1000);
  });

  it('keeps the unit cost when it is not sent, and refuses a duplicate brand and model', () => {
    const [a, b] = catalog;
    const cost = a.unitCost;
    updateMaterial(a.id, { name: 'Renamed', system: a.system, brand: a.brand, model: a.model, spec: 'PoE, 4K' });
    expect(a.unitCost).toBe(cost);
    expect(a.spec).toBe('PoE, 4K');
    expect(() => updateMaterial(a.id, { name: 'x', system: a.system, brand: b.brand, model: b.model })).toThrow(
      'crmForms.blocked.modelExists'
    );
  });

  it('accepts PDF, image and DWG submittal files up to 10 MB', () => {
    const row = submittals.find((s) => s.status !== 'approved');
    if (!row) throw new Error('no open submittal in the demo data');
    const file = { name: 'GF_layout.dwg', type: '', size: 2_000_000, url: 'data:,x' };
    expect(addSubmittalFile(row.id, file, PRESALES).name).toBe('GF_layout.dwg');
    expect(() => addSubmittalFile(row.id, { ...file, name: 'notes.docx' }, PRESALES)).toThrow(
      'crmForms.submittalFiles.type'
    );
    expect(() => addSubmittalFile(row.id, { ...file, size: 11 * 1024 * 1024 }, PRESALES)).toThrow(
      'crmForms.submittalFiles.size'
    );
  });
});
