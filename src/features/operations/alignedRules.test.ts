import { describe, expect, it } from 'vitest';
import { inventory } from '../../data/inventory';
import { materialRequests, purchaseOrders } from '../../data/procurement';
import { projects } from '../../data/projects';
import type { MaterialRequest, PurchaseOrder } from '../../types/operations';
import { teamBlocker } from '../projects/team';
import { cancelMaterialRequest, checkIn, checkOut, confirmSiteReceipt, registerProject } from './engine';

const PM = 'emp-12';

describe('B13: the mock follows the backend', () => {
  it('cancels a service job’s parts request', () => {
    const mr = {
      ...materialRequests[0],
      id: 'mr-b13',
      projectId: '',
      ticketId: 'tk-1',
      status: 'pending'
    } as MaterialRequest;
    materialRequests.push(mr);
    expect(cancelMaterialRequest(mr.id, 'Fixed without parts', 'emp-47').status).toBe('cancelled');
  });

  it('checks in and out only oneself, unless a manager', () => {
    const p = projects.find((x) => x.status === 'execution' && !teamBlocker(x))!;
    expect(() => checkIn('emp-25', p.id, 'emp-26')).toThrow('tech.field.correct.blocked.notYours');
    checkIn('emp-25', p.id, PM);
    expect(() => checkOut('emp-25', 'emp-26')).toThrow('tech.field.correct.blocked.notYours');
    checkOut('emp-25', 'emp-25');
  });

  it('finds an item by model whatever its case', () => {
    const item = inventory.find((i) => i.serialized)!;
    const project = projects.find((p) => p.engineerId)!;
    const po = {
      ...purchaseOrders[0],
      id: 'po-b13',
      projectId: project.id,
      directToSite: true,
      status: 'approved',
      siteReceipt: undefined,
      lines: [{ ...purchaseOrders[0].lines[0], id: 'pl-b13', model: item.model.toLowerCase(), qty: 1, received: 0 }]
    } as PurchaseOrder;
    purchaseOrders.push(po);
    // Known as the tracked item: its serial number is required.
    expect(() => confirmSiteReceipt(po.id, [{ lineId: 'pl-b13', qty: 1 }], project.engineerId)).toThrow(
      'proc.serial.count'
    );
  });

  it('takes the Project Manager from the Projects department only', () => {
    const team = { engineerId: 'emp-11', supervisorId: 'emp-24', technicianIds: ['emp-25'] };
    const input = {
      handoffId: 'none',
      title: { en: 'Villa', ar: 'فيلا' },
      pmId: 'emp-13',
      ...team,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      teamNote: 'Checked',
      consultantId: '',
      contractorId: ''
    };
    expect(() => registerProject(input, PM)).toThrow('opsForms.project.err.pm');
    expect(() => registerProject({ ...input, pmId: PM }, PM)).not.toThrow('opsForms.project.err.pm');
  });
});
