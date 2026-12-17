import { afterEach, describe, expect, it } from 'vitest';
import type { RoleId } from '../../types/domain';
import { removesLastAdmin } from './accountRules';
import { assignRole, setUserActive, userAccounts } from './engine';

const account = (employeeId: string, role: RoleId, active = true) => ({ employeeId, role, active });

describe('last System Administrator protection', () => {
  it('blocks deactivating or re-roling the only active admin', () => {
    const accounts = [account('a', 'systemAdmin'), account('b', 'ceo')];
    expect(removesLastAdmin(accounts, 'a', { active: false })).toBe(true);
    expect(removesLastAdmin(accounts, 'a', { role: 'gm' })).toBe(true);
    expect(removesLastAdmin(accounts, 'a', { role: 'systemAdmin', active: true })).toBe(false);
    expect(removesLastAdmin(accounts, 'b', { active: false })).toBe(false);
  });

  it('allows it when another active admin remains, but not when the other is deactivated', () => {
    expect(removesLastAdmin([account('a', 'systemAdmin'), account('c', 'systemAdmin')], 'a', { active: false })).toBe(
      false
    );
    expect(
      removesLastAdmin([account('a', 'systemAdmin'), account('c', 'systemAdmin', false)], 'a', { active: false })
    ).toBe(true);
  });

  describe('in the account engine', () => {
    const before = userAccounts.map((a) => ({ ...a }));
    afterEach(() => {
      userAccounts.splice(0, userAccounts.length, ...before.map((a) => ({ ...a })));
    });

    it('refuses to deactivate the built-in System Administrator while it is the only one', () => {
      const admin = userAccounts.find((a) => a.role === 'systemAdmin');
      expect(admin).toBeDefined();
      expect(() => setUserActive(admin!.employeeId, false, 'emp-1')).toThrow('security.users.blocked.lastAdmin');
    });

    it('allows it once a second admin is assigned, and then protects that one', () => {
      const admin = userAccounts.find((a) => a.role === 'systemAdmin')!;
      const other = userAccounts.find((a) => !a.builtIn) ?? { employeeId: 'emp-5' };
      assignRole(other.employeeId, 'systemAdmin', admin.employeeId);
      expect(setUserActive(admin.employeeId, false, other.employeeId).active).toBe(false);
      expect(() => setUserActive(other.employeeId, false, 'emp-1')).toThrow('security.users.blocked.lastAdmin');
      expect(() => assignRole(other.employeeId, 'gm', 'emp-1')).toThrow('security.users.blocked.lastAdmin');
    });
  });
});
