import type { BoqDocument } from '../types/boq';
import type { Quotation } from '../types/records';

/** Maker-checker: whoever edited or submitted the BOQ never approves it. */
export const isBoqMaker = (doc: BoqDocument, employeeId: string): boolean =>
  doc.submittedBy === employeeId || doc.history.some((version) => version.replacedBy === employeeId);

/** Maker-checker: the owner and whoever set or sent the price and discount never approve a quotation. */
export const isQuotationMaker = (q: Quotation, employeeId: string): boolean =>
  (Boolean(q.ownerId) && q.ownerId === employeeId) || Boolean(q.makers?.includes(employeeId));
