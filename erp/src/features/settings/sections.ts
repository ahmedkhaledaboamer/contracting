import {
  BellRingIcon,
  BuildingIcon,
  CheckCheckIcon,
  ClipboardListIcon,
  DatabaseIcon,
  FileStackIcon,
  FileTextIcon,
  HistoryIcon,
  LandmarkIcon,
  ListChecksIcon,
  PlugIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TargetIcon,
  TimerIcon,
  ToggleRightIcon,
  UsersIcon,
  type LucideIcon
} from 'lucide-react';

/** The sections of Settings, in menu order. Each one lives in its own file in ./sections. */
export type SettingsSectionId =
  | 'company'
  | 'users'
  | 'lists'
  | 'templates'
  | 'documentTemplates'
  | 'srfForms'
  | 'targets'
  | 'approvals'
  | 'automation'
  | 'ai'
  | 'service'
  | 'finance'
  | 'integrations'
  | 'features'
  | 'security'
  | 'dataImport'
  | 'audit';

export interface SettingsSectionDef {
  id: SettingsSectionId;
  icon: LucideIcon;
}

export const settingsSections: SettingsSectionDef[] = [
  { id: 'company', icon: BuildingIcon },
  { id: 'users', icon: UsersIcon },
  { id: 'lists', icon: ListChecksIcon },
  { id: 'templates', icon: FileTextIcon },
  { id: 'documentTemplates', icon: FileStackIcon },
  { id: 'srfForms', icon: ClipboardListIcon },
  { id: 'targets', icon: TargetIcon },
  { id: 'approvals', icon: CheckCheckIcon },
  { id: 'automation', icon: BellRingIcon },
  { id: 'ai', icon: SparklesIcon },
  { id: 'service', icon: TimerIcon },
  { id: 'finance', icon: LandmarkIcon },
  { id: 'integrations', icon: PlugIcon },
  { id: 'features', icon: ToggleRightIcon },
  { id: 'security', icon: ShieldCheckIcon },
  { id: 'dataImport', icon: DatabaseIcon },
  { id: 'audit', icon: HistoryIcon }
];

export const isSettingsSection = (value: string | null): value is SettingsSectionId =>
  settingsSections.some((s) => s.id === value);
