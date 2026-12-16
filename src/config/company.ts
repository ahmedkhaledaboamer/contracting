import type { Country, L } from '../types/domain';

/**
 * The legal entity that issues invoices (UAE only). Placeholder details until Apexaora confirms them: Settings › Company
 * profile edits the name, address and TRN the documents print.
 */
export const sellers: Record<Country, { name: L; vatNumber: string; address: L }> = {
  AE: {
    name: { en: 'Apexaora Contracting', ar: 'أبيكساورا للمقاولات' },
    vatNumber: '100384752600003',
    address: { en: 'Business Bay, Dubai', ar: 'الخليج التجاري، دبي' }
  }
};
