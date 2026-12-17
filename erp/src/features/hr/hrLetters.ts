import { employeeById } from '../../data/employees';
import { leaveRequests, profileOf } from '../../data/hr';
import { nextCode } from '../../data/settings';
import { HR_LETTER_KINDS, type HrLetterKind } from '../settings/documentTemplates';
import { DocumentError, issuePdf, type IssuedPdf } from '../documents/issuedPdf';
import { auditSensitive } from '../security/audit';
import { settlement } from './payEngine';

/**
 * HR letters issued from an employee's record by HR (the API's LetterService): a salary certificate, an experience
 * certificate, a no objection certificate, a warning letter (with its reason), the end-of-service settlement (the
 * final settlement worked out by payEngine.settlement), a leave request form (of one of the employee's leave
 * requests) and a clearance form. Each letter is numbered (HRL-2026-001) and its PDF kept once as issued; the official
 * wording is the terms block of the letter's template (Settings › Document templates), empty until the company sets
 * it. Only HR issues and reads them (the access policy), so the salary shown follows the payroll visibility rules.
 */
export { HR_LETTER_KINDS, type HrLetterKind };

export interface HrLetterInput {
  kind: HrLetterKind;
  /** A warning letter: why (required). */
  reason?: string;
  /** A NOC: what it is for. */
  purpose?: string;
  /** A salary certificate or a NOC: to whom (else "To whom it may concern"). */
  addressee?: string;
  /** A leave request form: which of the employee's requests. */
  leaveId?: string;
}

export interface HrLetter {
  id: string;
  code: string;
  employeeId: string;
  kind: HrLetterKind;
  reason?: string;
  purpose?: string;
  addressee?: string;
  leaveId?: string;
  issuedBy: string;
  issuedAt: string;
}

const letters: HrLetter[] = [];

/** What a letter needs besides its official wording; refused (422) before a number is taken. */
export function letterProblem(employeeId: string, input: HrLetterInput): { field: string; key: string } | null {
  if (!(HR_LETTER_KINDS as readonly string[]).includes(input.kind)) return { field: 'kind', key: 'validation.invalid' };
  if (input.kind === 'warningLetter' && (input.reason ?? '').trim().length < 3)
    return { field: 'reason', key: 'hr.letters.err.reason' };
  if (input.kind === 'leaveForm' && !leaveRequests.some((l) => l.id === input.leaveId && l.employeeId === employeeId))
    return { field: 'leaveId', key: 'hr.letters.err.leave' };
  if (input.kind === 'eosSettlement' && !profileOf(employeeId)?.leaveDate)
    return { field: 'kind', key: 'hr.final.err.noDate' };
  return null;
}

export function issueLetter(
  employeeId: string,
  input: HrLetterInput,
  actorId: string,
  now = new Date()
): { letter: HrLetter; pdf: IssuedPdf } {
  if (!employeeById[employeeId] || !profileOf(employeeId)) throw new DocumentError(404, 'common.notFound');
  const problem = letterProblem(employeeId, input);
  if (problem) throw new DocumentError(422, problem.key);
  // The settlement is worked out the same way the final-settlement screen does (it throws without a leave date).
  if (input.kind === 'eosSettlement') settlement(employeeId);
  const text = (v?: string) => (v ?? '').trim() || undefined;
  const letter: HrLetter = {
    id: `hrl-${now.getTime().toString(36)}-${letters.length + 1}`,
    code: nextCode('hrLetter', { year: now.getFullYear() }),
    employeeId,
    kind: input.kind,
    ...(text(input.reason) ? { reason: text(input.reason) } : {}),
    ...(text(input.purpose) ? { purpose: text(input.purpose) } : {}),
    ...(text(input.addressee) ? { addressee: text(input.addressee) } : {}),
    ...(input.kind === 'leaveForm' && input.leaveId ? { leaveId: input.leaveId } : {}),
    issuedBy: actorId,
    issuedAt: now.toISOString()
  };
  letters.unshift(letter);
  auditSensitive(actorId, 'employee', `issued the ${input.kind} letter ${letter.code}`, employeeId);
  return { letter, pdf: issuePdf(letter.kind, letter.id, letter.code, letter.kind) };
}

/** The letters issued to an employee, newest first. */
export function listLetters(employeeId: string): HrLetter[] {
  if (!employeeById[employeeId]) throw new DocumentError(404, 'common.notFound');
  return letters.filter((l) => l.employeeId === employeeId);
}

/** An issued letter again: the same file. */
export function letterPdf(letterId: string): IssuedPdf {
  const letter = letters.find((l) => l.id === letterId);
  if (!letter) throw new DocumentError(404, 'common.notFound');
  return issuePdf(letter.kind, letter.id, letter.code, letter.kind);
}

export const resetHrLettersForTests = () => letters.splice(0);
