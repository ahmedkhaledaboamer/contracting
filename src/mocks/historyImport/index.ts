import { clients } from '../../data/clients';
import { employees } from '../../data/employees';
import { profiles } from '../../data/hr';
import { inventory } from '../../data/inventory';
import { projects } from '../../data/projects';
import { suppliers } from '../../data/suppliers';
import type { ImportRowResult } from '../../features/migration/contracts';
import type { HistoryContext, HistoryEntity } from '../../features/migration/history/spec';
import { businessDay } from '../../utils/periods';
import { financeHistoryMock } from './finance';
import { hrHistoryMock } from './hr';
import { salesHistoryMock } from './sales';

/** What the records hold now, for previewing the history kinds (features/migration/history). */
export function historyContext(actorId?: string): HistoryContext {
  return {
    actorId,
    today: businessDay(Date.now()),
    clients: clients.map((c) => ({ id: c.id, code: c.code, names: [c.name.en, c.name.ar] })),
    projects: projects.map((p) => ({ id: p.id, code: p.code, clientId: p.clientId, contractCode: p.contractCode })),
    employees: employees.map((e) => ({
      id: e.id,
      code: e.code,
      profile: profiles.some((p) => p.employeeId === e.id)
    })),
    suppliers: suppliers.map((s) => ({ id: s.id, code: s.code, names: [s.name.en, s.name.ar] })),
    items: inventory.map((i) => ({ id: i.id, sku: i.sku })),
    known: { ...salesHistoryMock.known(), ...financeHistoryMock.known(), ...hrHistoryMock.known() },
    sales: salesHistoryMock.context(actorId),
    finance: financeHistoryMock.context(actorId),
    hr: hrHistoryMock.context(actorId)
  };
}

/** Creates the record of one accepted row; a code that was created since the preview is skipped by the group. */
export function applyHistoryRow(entity: HistoryEntity, row: ImportRowResult, actorId: string, context: HistoryContext) {
  [salesHistoryMock, financeHistoryMock, hrHistoryMock].some((group) => group.apply(entity, row, actorId, context));
}
