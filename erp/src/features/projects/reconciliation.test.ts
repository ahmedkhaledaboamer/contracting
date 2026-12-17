import { describe, expect, it } from 'vitest';
import type { Project } from '../../types/operations';
import { overBoq } from '../procurement/boqCover';
import { allowedQty, wastePercentFor } from '../procurement/waste';
import { materialReconciliation, type ReconciliationSources } from './reconciliation';

const name = { en: 'Hollow block 200 mm', ar: 'بلوك مفرغ 200 مم' };
const boq = (qty: number) =>
  [
    { id: 'boq-x', system: 'masonry', name, brand: 'Test', model: 'HCB-200', qty, unitCost: 10, margin: 0 }
  ] as Project['boqItems'];
const project = (qty: number) =>
  ({ id: 'prj-r', boqItems: boq(qty), progressSubmissions: [] }) as unknown as Pick<
    Project,
    'id' | 'boqItems' | 'progressSubmissions'
  >;

const sources = (wastePercent?: number, setting = 0): ReconciliationSources => ({
  inventory: [{ id: 'it-x', model: 'HCB-200', name, ...(wastePercent === undefined ? {} : { wastePercent }) }],
  stockMovements: [{ kind: 'allocation', projectId: 'prj-r', itemId: 'it-x', qty: 10 }],
  purchaseOrders: [],
  stockReturns: [{ projectId: 'prj-r', status: 'approved', model: 'HCB-200', name, qty: 1 }],
  wastePercent: setting
});

describe('PRJ-06: waste allowance per item and the site reconciliation', () => {
  it('takes the item percent, else the setting, in the BOQ check', () => {
    const p = { id: 'prj-r', boqItems: boq(10) };
    const ask = (qty: number, waste: number | ((m: string) => number)) =>
      overBoq(p, [{ model: 'HCB-200', qty }], [], [], waste);
    expect(ask(11, 0)).toBe(true);
    const own = wastePercentFor([{ model: 'hcb-200', wastePercent: 10 }], 0);
    expect(own('HCB-200')).toBe(10);
    expect(own('OTHER')).toBe(0);
    expect(ask(11, own)).toBe(false);
    expect(ask(12, own)).toBe(true);
    expect(allowedQty(7, 10)).toBe(8);
  });

  it('reconciles planned, issued, returned and consumed, flagging what is over the allowance', () => {
    expect(materialReconciliation(project(10), sources(10)).lines[0]).toMatchObject({
      model: 'HCB-200',
      boqQty: 10,
      wastePercent: 10,
      allowedQty: 11,
      issuedQty: 10,
      returnedQty: 1,
      consumedQty: 9,
      installedQty: 0,
      siteQty: 9,
      overQty: 0,
      status: 'ok'
    });
    expect(materialReconciliation(project(7), sources(10)).lines[0]).toMatchObject({
      allowedQty: 8,
      overQty: 1,
      status: 'over'
    });
    expect(materialReconciliation(project(7), sources(undefined, 50)).lines[0]).toMatchObject({
      wastePercent: 50,
      allowedQty: 11,
      status: 'ok'
    });
    // Material outside the BOQ is shown as such, never as within the allowance.
    expect(materialReconciliation({ ...project(0), boqItems: [] }, sources()).lines[0].status).toBe('nonBoq');
  });

  it('counts an approved substitute under the BOQ item it replaced, as a sub-line (PRJ-05)', () => {
    const sub = { en: 'Lightweight block 200 mm (alt)', ar: 'بلوك خفيف 200 مم بديل' };
    const src: ReconciliationSources = {
      ...sources(10),
      inventory: [
        { id: 'it-x', model: 'HCB-200', name, wastePercent: 10 },
        { id: 'it-y', model: 'HCB-200L', name: sub }
      ],
      stockMovements: [
        { kind: 'allocation', projectId: 'prj-r', itemId: 'it-x', qty: 4 },
        { kind: 'allocation', projectId: 'prj-r', itemId: 'it-y', qty: 6 }
      ],
      stockReturns: [{ projectId: 'prj-r', status: 'approved', model: 'HCB-200L', name: sub, qty: 1 }],
      materialRequests: [
        {
          projectId: 'prj-r',
          lines: [
            {
              id: 'ml-1',
              system: 'masonry',
              name: sub,
              brand: 'Test',
              model: 'HCB-200L',
              qty: 6,
              unitCost: 9,
              boqItemId: 'boq-x',
              original: { model: 'HCB-200', name, brand: 'Test', unitCost: 10 },
              substitute: {
                itemId: 'it-y',
                model: 'HCB-200L',
                name: sub,
                brand: 'Test',
                unitCost: 9,
                reason: 'Out of stock',
                by: 'emp-19',
                at: '2026-12-01T08:00:00Z',
                status: 'approved'
              }
            }
          ]
        }
      ]
    };
    const { lines } = materialReconciliation(project(10), src);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      model: 'HCB-200',
      boqQty: 10,
      issuedQty: 10,
      returnedQty: 1,
      consumedQty: 9,
      status: 'ok',
      substitutes: [{ model: 'HCB-200L', issuedQty: 6, returnedQty: 1, consumedQty: 5 }]
    });
    // Without the approved substitution it is material outside the BOQ.
    const plain = materialReconciliation(project(10), { ...src, materialRequests: [] }).lines;
    expect(plain.find((l) => l.model === 'HCB-200L')?.status).toBe('nonBoq');
    expect(plain[0].substitutes).toBeUndefined();
  });
});
