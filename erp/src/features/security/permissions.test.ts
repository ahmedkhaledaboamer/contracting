import { describe, expect, it } from 'vitest';
import { navItems } from '../../config/navigation';
import { can, canSeeNav } from '../../lib/permissions';

describe('security role boundaries', () => {
  it('keeps technical roles away from stock levels', () => {
    const inventory = navItems.find((item) => item.id === 'inventory')!;
    expect(canSeeNav('technicalManager', inventory)).toBe(false);
    expect(canSeeNav('technician', inventory)).toBe(false);
  });
  it('does not make System Administrator a financial manager', () => {
    expect(can('systemAdmin', 'finance', 'view')).toBe(false);
    expect(can('systemAdmin', 'management', 'edit')).toBe(true);
  });
});
