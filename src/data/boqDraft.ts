import type { BoqItem, Client, Deal, SystemId } from '../types/domain';
import type { SiteSurvey } from '../types/records';
import type { BoqDocument } from './boq';
import { catalog, catalogPriceHistory } from './catalog';
import { automationSettings } from './settings';
import { applyDuePrices, lineMargin, serviceCosts, STANDARD_LINE_MARGIN } from '../features/presales/catalogPricing';

/** Turns survey measurements into BOQ lines, so Pre-Sales never re-types them. */
export function boqFromSurvey(
  survey: SiteSurvey,
  client: Client,
  deal: Deal,
  code: string,
  workflowId: string
): BoqDocument {
  const items: BoqItem[] = [];
  // PRE-02: scheduled prices whose date has come apply before the lines take them.
  applyDuePrices(catalog, catalogPriceHistory);
  survey.systems.forEach((system: SystemId) => {
    const points = survey.points[system] ?? 1;
    catalog
      .filter((p) => p.system === system)
      .slice(0, 2)
      .forEach((p, k) => {
        items.push({
          id: `${code}-${items.length + 1}`,
          system,
          name: p.name,
          brand: p.brand,
          model: p.model,
          qty: k === 0 ? points : Math.max(1, Math.ceil(points / 8)),
          unitCost: p.unitCost,
          // PRE-02: the item's fixed price or cost-plus margin, else the standard line margin.
          margin: lineMargin(p, STANDARD_LINE_MARGIN, automationSettings.catalogDefaultMargin),
          materialId: p.id,
          spec: p.spec,
          // PRE-03: the item code of the catalog material.
          ...(p.sku ? { sku: p.sku } : {})
        });
      });
  });
  return {
    history: [],
    code,
    version: 1,
    title: survey.title,
    clientId: client.id,
    workflowId,
    dealId: deal.id,
    ownerId: deal.ownerId,
    status: 'draft',
    discount: 0,
    serviceMargin: 30,
    surveyCode: survey.code,
    surveyBy: survey.engineerId,
    surveyDate: survey.completedAt ?? new Date().toISOString(),
    currency: client.currency,
    projectType: deal.projectType,
    vat: client.vat,
    targetMargin: 25,
    // PRE-02: an item's own installation / programming cost, else the standard share of its material cost.
    costs: serviceCosts(items, Object.fromEntries(catalog.map((p) => [p.id, p]))),
    items
  };
}
