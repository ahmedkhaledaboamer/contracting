import type { BaselineApproval, Project } from '../../types/operations';

/** PRJ-02: a project's baseline approval; a project that never submitted one is a draft. */
export const baselineOf = (p: Pick<Project, 'baselineApproval'>): BaselineApproval =>
  p.baselineApproval ?? { status: 'draft', history: [] };

export const baselineApproved = (p: Pick<Project, 'baselineApproval'>) => baselineOf(p).status === 'approved';

/** Dates move freely only while planning and before the baseline is submitted; after that through a schedule change. */
export const scheduleOpen = (p: Pick<Project, 'status' | 'baselineApproval'>) =>
  p.status === 'planning' && !['submitted', 'approved'].includes(baselineOf(p).status);
