import { describe, expect, it } from 'vitest';
import { clients } from '../../data/clients';
import { warehouses } from '../../data/suppliers';
import { warehouseFor } from '../operations/engine';
import { saveWarehouse } from './engine';

describe('B14: a client’s store comes from the warehouses', () => {
  it('follows the cities each open store serves, then the default store', () => {
    const client = clients[0];
    const at = (cityId: string) => {
      client.cityId = cityId;
      return warehouseFor({ clientId: client.id });
    };
    expect(at('alAin')).toBe('wh-abudhabi');
    expect(at('dubai')).toBe('wh-dubai');
    const quoz = saveWarehouse(undefined, { name: { en: 'Al Quoz' }, cities: ['dubai'], isDefault: true });
    saveWarehouse('wh-dubai', { name: { en: 'Dubai – Jebel Ali' }, cities: [] });
    expect(at('dubai')).toBe(quoz.id);
    expect(at('nowhere')).toBe(quoz.id);
    expect(warehouses.find((w) => w.id === 'wh-dubai')?.isDefault).toBe(false);
    expect(() => saveWarehouse(quoz.id, { name: { en: 'Al Quoz' }, active: false })).toThrow(
      'store.wh.err.defaultClosed'
    );
  });
});
