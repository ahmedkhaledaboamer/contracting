import type { RoleId } from '../../types/domain';
import type { Submittal, SurveyAttachment } from '../../types/records';
import { can } from '../../lib/permissions';

/** Who reviews a submitted document: the Technical Manager, as for the BOQ, never on a document they prepared. */
export const SUBMITTAL_REVIEWERS: readonly RoleId[] = ['technicalManager'];

/** Pre-Sales prepares, submits and revises submittals. */
export const maySubmitSubmittal = (role: RoleId | undefined) => !!role && can(role, 'presales', 'edit');

/** Approving or rejecting: the reviewer only, and not on a submittal they are the engineer of. */
export const mayDecideSubmittal = (role: RoleId | undefined, actorId: string, s: Pick<Submittal, 'engineerId'>) =>
  !!role && SUBMITTAL_REVIEWERS.includes(role) && s.engineerId !== actorId;

/** The files of the submittal's current revision: those uploaded since it was last reopened as a new revision. */
export function revisionFiles(s: Pick<Submittal, 'files' | 'decisions'>): SurveyAttachment[] {
  const reopened = [...(s.decisions ?? [])].reverse().find((d) => d.action === 'revised')?.at;
  return (s.files ?? []).filter((f) => !reopened || f.uploadedAt >= reopened);
}
