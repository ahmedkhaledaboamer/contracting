import type { Checklist, Project, ProjectStatus } from '../../types/operations';
import { mandatoryTestBlockers, qcApproved } from '../../utils/projects';
import { teamBlocker } from './team';

const steps: ProjectStatus[] = ['planning', 'execution', 'testing', 'handover'];

/** PRJ-02: a project moves one step ahead at a time. */
export const skipsStep = (from: ProjectStatus, to: ProjectStatus) =>
  steps.includes(from) && steps.indexOf(to) > steps.indexOf(from) + 1;

/** PRJ-02: what a project needs before it can be handed over and closed. */
export const readiness = (p: Project, lists: Checklist[]) => ({
  team: !teamBlocker(p),
  tests: mandatoryTestBlockers(lists, p.id).length === 0,
  qc: qcApproved(lists, p.id),
  certificate: Boolean(p.handover?.signedAt)
});
