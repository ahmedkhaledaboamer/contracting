import type { ClientType, Deal, DealStage, L, ProjectType, SystemId } from '../types/domain';
import { clients } from './clients';
import { between, rand } from './seed';
import { nextCode } from './settings';
import { daysAgo, daysFromNow } from '../lib/dates';

const stagePlan: DealStage[] = [
  'new',
  'contacted',
  'meeting',
  'survey',
  'quotePrep',
  'quoteSent',
  'negotiation',
  'won',
  'lost',
  'handover',
  'new',
  'contacted',
  'meeting',
  'survey',
  'quotePrep',
  'quoteSent',
  'negotiation',
  'won',
  'handover',
  'new',
  'contacted',
  'meeting',
  'survey',
  'quotePrep',
  'quoteSent',
  'negotiation',
  'won',
  'lost',
  'new',
  'contacted',
  'meeting',
  'survey',
  'quotePrep',
  'quoteSent',
  'negotiation',
  'won',
  'handover',
  'new',
  'contacted',
  'meeting',
  'survey',
  'quoteSent',
  'lost',
  'handover',
  'new'
];

/** Work packages a client asks the contractor to price, with their trades and kind of contract. */
const dealTemplates: { title: L; systems: SystemId[]; projectType: ProjectType }[] = [
  {
    title: {
      en: 'Villa Renovation & Extension – Blockwork, Plumbing & AC',
      ar: 'تجديد وتوسعة فيلا – مباني وسباكة وتكييف'
    },
    systems: ['masonry', 'plumbing', 'hvac'],
    projectType: 'fitout'
  },
  {
    title: {
      en: 'Substation Plinths & LV Cable Works – Compound',
      ar: 'قواعد المحطة الفرعية وكابلات الجهد المنخفض – مجمع'
    },
    systems: ['concrete', 'electrical'],
    projectType: 'infrastructure'
  },
  {
    title: { en: 'Guest Rooms Refurbishment – 220 Keys', ar: 'تجديد غرف النزلاء – 220 غرفة' },
    systems: ['fireSafety', 'hvac', 'finishes'],
    projectType: 'fitout'
  },
  {
    title: { en: 'Office Fit-out – Headquarters', ar: 'تجهيز وتشطيب مكاتب – المقر الرئيسي' },
    systems: ['finishes', 'hvac'],
    projectType: 'fitout'
  },
  {
    title: {
      en: 'Townhouses Phase 2 – Aluminium, Doors & Electrical',
      ar: 'تاون هاوس المرحلة الثانية – ألمنيوم وأبواب وكهرباء'
    },
    systems: ['joinery', 'electrical'],
    projectType: 'construction'
  },
  {
    title: { en: 'G+4 Residential Building – Tower B', ar: 'مبنى سكني أرضي + 4 أدوار – البرج B' },
    systems: ['concrete', 'electrical', 'finishes', 'hvac', 'joinery'],
    projectType: 'construction'
  },
  {
    title: { en: 'Boundary Wall & Landscaping – Villa', ar: 'سور خارجي وتنسيق حدائق – فيلا' },
    systems: ['external', 'masonry'],
    projectType: 'construction'
  },
  {
    title: { en: 'Resort Villas Renovation', ar: 'تجديد فلل المنتجع' },
    systems: ['hvac', 'finishes'],
    projectType: 'fitout'
  },
  {
    title: { en: 'Pool Deck & Landscaping Upgrade', ar: 'تطوير سطح المسبح وتنسيق الحدائق' },
    systems: ['plumbing', 'external'],
    projectType: 'construction'
  },
  {
    title: { en: 'Staff Accommodation Refurbishment', ar: 'تجديد سكن الموظفين' },
    systems: ['masonry', 'plumbing', 'joinery'],
    projectType: 'fitout'
  },
  {
    title: { en: 'Warehouse with Office Block', ar: 'مستودع مع مبنى مكاتب' },
    systems: ['concrete', 'hvac'],
    projectType: 'construction'
  },
  {
    title: { en: 'Street Lighting & Cable Trench Works', ar: 'إنارة الشوارع وحفر خنادق الكابلات' },
    systems: ['electrical', 'concrete'],
    projectType: 'infrastructure'
  }
];

/** Deal value range per client type, in AED millions. */
const dealScale: Record<ClientType, [number, number]> = {
  individual: [0.026, 0.163],
  company: [0.06, 0.44],
  developer: [0.22, 1.33],
  hotel: [0.15, 0.89]
};

const lostReasonIds = ['price', 'competitor', 'budget', 'timing'];

export const deals: Deal[] = stagePlan.map((stage, i) => {
  const client = clients[(i * 7) % clients.length];
  const tpl = dealTemplates[(i * 5) % dealTemplates.length];
  const [min, max] = dealScale[client.type];
  const aed = (min + rand(i * 13 + 4) * (max - min)) * 1e6;
  return {
    id: `dl-${i + 1}`,
    code: nextCode('opportunity'),
    title: tpl.title,
    clientId: client.id,
    ownerId: client.ownerId,
    stage,
    value: Math.round(aed / 1000) * 1000,
    currency: client.currency,
    systems: tpl.systems,
    projectType: tpl.projectType,
    campaignId: client.campaignId,
    score: between(i * 29, 38, 97),
    createdAt: daysAgo(between(i * 31, 5, 120)),
    expectedClose: daysFromNow(between(i * 37, 7, 90)),
    daysInStage: between(i * 41, 0, 21),
    lostReason: stage === 'lost' ? lostReasonIds[i % lostReasonIds.length] : undefined
  };
});
