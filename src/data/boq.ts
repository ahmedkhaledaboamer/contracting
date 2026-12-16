import type { BoqDocument, BoqRejection, BoqVersion } from '../types/boq';
import type { BoqItem } from '../types/domain';
import { productById } from './catalog';
import { daysAgo } from '../lib/dates';
import { nextCode } from './settings';

export type { BoqDocument, BoqRejection, BoqVersion };

function line(n: number, productId: string, qty: number, margin: number): BoqItem {
  const p = productById[productId];
  return {
    id: `li-${n}`,
    system: p.system,
    name: p.name,
    brand: p.brand,
    model: p.model,
    qty,
    unitCost: p.unitCost,
    margin
  };
}

export const initialBoq: BoqDocument = {
  code: nextCode('boq'),
  version: 3,
  title: { en: 'Al Majaz Waterfront Hotel – Floors 3–8 Refurbishment', ar: 'فندق واجهة المجاز – تجديد الأدوار 3–8' },
  clientId: 'cl-9',
  workflowId: 'wf-6',
  dealId: '',
  ownerId: '',
  status: 'draft',
  discount: 0,
  serviceMargin: 30,
  // The chain links it to its survey (src/data/chain.ts).
  surveyCode: '',
  surveyBy: 'emp-10',
  surveyDate: daysAgo(3),
  currency: 'AED',
  vat: 5,
  targetMargin: 25,
  costs: { labor: 28500, programming: 10400, other: 4600 },
  items: [
    line(1, 'p-26', 96, 28),
    line(2, 'p-27', 96, 30),
    line(3, 'p-28', 96, 35),
    line(4, 'p-6', 48, 32),
    line(5, 'p-5', 12, 32),
    line(6, 'p-7', 2, 25),
    line(7, 'p-8', 8, 20),
    line(8, 'p-11', 112, 30),
    line(9, 'p-12', 16, 35),
    line(10, 'p-20', 54, 26),
    line(11, 'p-21', 6, 18),
    line(12, 'p-22', 1, 22),
    line(13, 'p-17', 38, 22),
    line(14, 'p-18', 18, 25),
    line(15, 'p-19', 3, 20),
    line(16, 'p-25', 12, 28),
    line(17, 'p-24', 24, 30)
  ],
  history: []
};
