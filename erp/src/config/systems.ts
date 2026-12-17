import {
  BrickWallIcon,
  Building2Icon,
  DoorOpenIcon,
  FanIcon,
  FireExtinguisherIcon,
  PaintRollerIcon,
  RouteIcon,
  ShovelIcon,
  ShowerHeadIcon,
  TreesIcon,
  UmbrellaIcon,
  ZapIcon,
  type LucideIcon
} from 'lucide-react';
import type { L, SystemId } from '../types/domain';

/** A trade (work section) of a contracting job. The type keeps its historical name, `SystemId`. */
export interface SystemDef {
  id: SystemId;
  label: L;
  color: string;
  icon: LucideIcon;
}

/** The trades in BOQ order: from the ground up, then services, then the outside of the plot. */
export const systems: SystemDef[] = [
  {
    id: 'earthworks',
    label: { en: 'Excavation & Earthworks', ar: 'أعمال الحفر والردم' },
    color: '#a16207',
    icon: ShovelIcon
  },
  {
    id: 'concrete',
    label: { en: 'Concrete & Structure', ar: 'الخرسانة والهيكل الإنشائي' },
    color: '#64748b',
    icon: Building2Icon
  },
  {
    id: 'masonry',
    label: { en: 'Masonry & Blockwork', ar: 'أعمال المباني والبلوك' },
    color: '#ea580c',
    icon: BrickWallIcon
  },
  {
    id: 'waterproofing',
    label: { en: 'Waterproofing & Insulation', ar: 'أعمال العزل المائي والحراري' },
    color: '#0d9488',
    icon: UmbrellaIcon
  },
  {
    id: 'finishes',
    label: { en: 'Plaster, Tiling & Paint', ar: 'اللياسة والبلاط والدهانات' },
    color: '#db2777',
    icon: PaintRollerIcon
  },
  {
    id: 'joinery',
    label: { en: 'Doors, Windows & Aluminium', ar: 'الأبواب والنوافذ والألمنيوم' },
    color: '#9333ea',
    icon: DoorOpenIcon
  },
  { id: 'electrical', label: { en: 'Electrical Works', ar: 'الأعمال الكهربائية' }, color: '#ca8a04', icon: ZapIcon },
  {
    id: 'plumbing',
    label: { en: 'Plumbing & Drainage', ar: 'أعمال السباكة والصرف' },
    color: '#2563eb',
    icon: ShowerHeadIcon
  },
  { id: 'hvac', label: { en: 'HVAC', ar: 'التكييف والتهوية' }, color: '#0ea5e9', icon: FanIcon },
  {
    id: 'fireSafety',
    label: { en: 'Fire Fighting & Alarm', ar: 'مكافحة وإنذار الحريق' },
    color: '#dc2626',
    icon: FireExtinguisherIcon
  },
  {
    id: 'external',
    label: { en: 'External Works & Landscaping', ar: 'الأعمال الخارجية والتنسيق' },
    color: '#16a34a',
    icon: TreesIcon
  },
  { id: 'roads', label: { en: 'Roads & Utilities', ar: 'الطرق والمرافق' }, color: '#57534e', icon: RouteIcon }
];

export const systemById = Object.fromEntries(systems.map((s) => [s.id, s])) as Record<SystemId, SystemDef>;
