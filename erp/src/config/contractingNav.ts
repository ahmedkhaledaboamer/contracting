import { FileCheck2Icon, HandshakeIcon, HardHatIcon, LandmarkIcon } from 'lucide-react';
import type { NavGroup } from './navigation';

/**
 * The Contracting menu group: payment certificates (IPCs), subcontractors and letters of guarantee. Its pages are
 * registered in src/features/contracting/pages.ts and its endpoints in the `contracting` block of accessPolicy.ts.
 * Each item's roles are the roles that may read its page (CEO and GM always see items with a role list).
 */
export const contractingNavGroup: NavGroup = {
  id: 'contracting',
  label: { en: 'Contracting', ar: 'المقاولات' },
  dept: 'projects',
  icon: HandshakeIcon,
  items: [
    {
      id: 'payment-certificates',
      label: { en: 'Payment Certificates', ar: 'المستخلصات' },
      to: '/contracting/certificates',
      icon: FileCheck2Icon,
      dept: null,
      phase: 2,
      roles: ['projectManager', 'technicalManager', 'accountant']
    },
    {
      id: 'subcontractors',
      label: { en: 'Subcontractors', ar: 'مقاولو الباطن' },
      to: '/contracting/subcontractors',
      icon: HardHatIcon,
      dept: null,
      phase: 2,
      roles: ['projectManager', 'technicalManager', 'procurementManager', 'procurementOfficer', 'accountant']
    },
    {
      id: 'guarantees',
      label: { en: 'Letters of Guarantee', ar: 'خطابات الضمان' },
      to: '/contracting/guarantees',
      icon: LandmarkIcon,
      dept: null,
      phase: 2,
      roles: ['accountant', 'projectManager', 'technicalManager', 'salesManager']
    }
  ]
};
