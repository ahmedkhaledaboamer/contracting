import { read, write } from '../../lib/api';
import { hrLetterKeys } from '../../lib/api/queryKeys';
import type { IssuedPdf } from '../documents/issuedPdf';
import type { HrLetter, HrLetterInput } from './hrLetters';

/** HR letters from the employee record: HR only (the API's LetterService). */
export const lettersContract = {
  issueLetter: write<{ letter: HrLetter; pdf: IssuedPdf }, { id: string } & HrLetterInput>(
    'POST',
    '/hr/employees/:id/letters',
    [hrLetterKeys.all]
  ),
  listLetters: read<HrLetter[], { id: string }>('/hr/employees/:id/letters'),
  letterPdf: read<IssuedPdf, { letterId: string }>('/hr/letters/:letterId/pdf')
};
