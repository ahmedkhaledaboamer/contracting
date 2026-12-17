/**
 * PRE-03: the shared item code (SKU) of a catalog material and its store item (backend config/catalog.php `sku`). Its
 * format is the client's decision. By default the code is typed in on the store item, as before, and a material takes
 * the code of the item it is linked to; a code is generated (prefix + next number) only for a counterpart created from
 * a record that has none. `generate: true` fills an empty code on every new item and material.
 */
export const SKU_RULES = {
  generate: false,
  prefix: 'SKU-',
  digits: 5,
  start: 10001
};

/** PRE-03: who approves the alternatives of a catalog item, and how many it may have (config/presales.php). */
export const ALTERNATIVE_APPROVERS = ['technicalManager', 'ceo', 'gm'];
export const MAX_ALTERNATIVES = 10;
