import { ClipboardCheckIcon, ClipboardListIcon, ConstructionIcon, HardHatIcon, ShieldCheckIcon } from 'lucide-react';
import type { RoleId } from '../types/domain';
import type { NavGroup } from './navigation';

/** The delivery team: Technical Manager, Project Manager, Site Engineer and Site Foreman. */
const DELIVERY: RoleId[] = ['technicalManager', 'projectManager', 'technicalEngineer', 'technician'];

/**
 * The Site Operations menu group: equipment and plant, daily site reports, HSE, inspection requests and NCRs. Its
 * pages are registered in src/features/site/pages.ts and its endpoints in the `site` block of accessPolicy.ts. Each
 * item's roles are the roles that may read its page (CEO and GM always see items with a role list).
 */
export const siteNavGroup: NavGroup = {
  id: 'site',
  label: { en: 'Site Operations', ar: 'إدارة المواقع' },
  dept: 'technical',
  icon: HardHatIcon,
  items: [
    {
      id: 'site-equipment',
      label: { en: 'Equipment & Plant', ar: 'المعدات والآليات' },
      to: '/site/equipment',
      icon: ConstructionIcon,
      dept: null,
      phase: 2,
      roles: [...DELIVERY, 'procurementManager', 'procurementOfficer', 'accountant']
    },
    {
      id: 'daily-reports',
      label: { en: 'Daily Site Reports', ar: 'التقارير اليومية للموقع' },
      to: '/site/daily-reports',
      icon: ClipboardListIcon,
      dept: null,
      phase: 2,
      roles: DELIVERY
    },
    {
      id: 'hse',
      label: { en: 'HSE', ar: 'الصحة والسلامة والبيئة' },
      to: '/site/hse',
      icon: ShieldCheckIcon,
      dept: null,
      phase: 2,
      roles: [...DELIVERY, 'hrManager']
    },
    {
      id: 'inspections',
      label: { en: 'Inspections & NCRs', ar: 'طلبات الفحص وعدم المطابقة' },
      to: '/site/inspections',
      icon: ClipboardCheckIcon,
      dept: null,
      phase: 2,
      roles: DELIVERY
    }
  ]
};
