import type { L, ProjectType, SystemId } from '../types/domain';

/** The kinds of contracting job, in the order they are offered. Settings › Fixed lists can relabel them. */
export const projectTypeIds: ProjectType[] = ['construction', 'fitout', 'infrastructure'];

export const projectTypeLabels: Record<ProjectType, L> = {
  construction: { en: 'Building Construction', ar: 'إنشاء المباني' },
  fitout: { en: 'Fit-out & Renovation', ar: 'التشطيبات والترميم' },
  infrastructure: { en: 'Infrastructure & Site Works', ar: 'البنية التحتية وأعمال الموقع' }
};

export const projectTypeColors: Record<ProjectType, string> = {
  construction: '#6d28d9',
  fitout: '#c08a1e',
  infrastructure: '#2563eb'
};

/**
 * The trades a job of each kind may carry. A lead mixing trades of different kinds is refused unless Settings allows
 * mixed projects (`allowMixedProjects`).
 */
export const systemsByProjectType: Record<ProjectType, SystemId[]> = {
  construction: [
    'earthworks',
    'concrete',
    'masonry',
    'waterproofing',
    'finishes',
    'joinery',
    'electrical',
    'plumbing',
    'hvac',
    'fireSafety',
    'external'
  ],
  fitout: ['masonry', 'finishes', 'joinery', 'electrical', 'plumbing', 'hvac', 'fireSafety'],
  infrastructure: ['earthworks', 'concrete', 'plumbing', 'electrical', 'external', 'roads']
};

/** The kind a job most likely is from its trades, for records saved before the kind was asked for. */
export function projectTypeFromSystems(trades: readonly SystemId[]): ProjectType {
  if (trades.includes('roads')) return 'infrastructure';
  const structural: SystemId[] = ['earthworks', 'concrete', 'waterproofing', 'external'];
  return trades.some((t) => structural.includes(t)) ? 'construction' : 'fitout';
}
