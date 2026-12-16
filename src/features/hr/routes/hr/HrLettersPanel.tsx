import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileDownIcon, FileTextIcon, SendIcon } from 'lucide-react';
import type { LeaveRequest } from '../../../../types/backoffice';
import { Button } from '../../../../components/ui/Button';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '../../../../components/ui/Input';
import { usePermission } from '../../../../hooks/usePermission';
import { mayCall } from '../../../../lib/accessPolicy';
import { errorText } from '../../../../lib/api/errorText';
import { hrLetterKeys } from '../../../../lib/api/queryKeys';
import { useCommand } from '../../../../lib/api/useCommand';
import { useFormat } from '../../../../lib/format';
import type { IssuedPdf } from '../../../documents/issuedPdf';
import { hrRepository } from '../../repository';
import { HR_LETTER_KINDS, type HrLetterKind } from '../../../settings/documentTemplates';

const openPdf = (pdf: IssuedPdf) => window.open(pdf.url, '_blank', 'noopener');

/**
 * The employee documents tab (HR only): issue an HR letter from the record (salary and experience certificates, NOC,
 * warning letter with its reason, end-of-service settlement, leave request and clearance forms) and the letters issued
 * so far. The official wording comes from each letter's template in Settings › Document templates.
 */
export function HrLettersPanel({ employeeId, leave }: { employeeId: string; leave: LeaveRequest[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canIssue = mayCall(role, 'hr', 'issueLetter', false);
  const letters = useQuery({
    queryKey: hrLetterKeys.detail(employeeId),
    queryFn: ({ signal }) => hrRepository.listLetters({ id: employeeId }, signal),
    enabled: mayCall(role, 'hr', 'listLetters', true)
  });
  const issue = useCommand(hrRepository.issueLetter);
  const [kind, setKind] = useState<HrLetterKind>('salaryCertificate');
  const [reason, setReason] = useState('');
  const [purpose, setPurpose] = useState('');
  const [addressee, setAddressee] = useState('');
  const [leaveId, setLeaveId] = useState('');
  const mine = leave.filter((l) => l.employeeId === employeeId);
  const missing =
    kind === 'warningLetter' && reason.trim().length < 3
      ? t('hr.letters.err.reason')
      : kind === 'leaveForm' && !leaveId
        ? t('hr.letters.err.leave')
        : undefined;
  const submit = () =>
    issue.mutate(
      {
        id: employeeId,
        kind,
        ...(kind === 'warningLetter' ? { reason } : {}),
        ...(kind === 'noc' ? { purpose } : {}),
        ...(kind === 'salaryCertificate' || kind === 'noc' ? { addressee } : {}),
        ...(kind === 'leaveForm' ? { leaveId } : {})
      },
      {
        onSuccess: ({ letter, pdf }) => {
          toast.success(t('hr.letters.issued', { code: letter.code }));
          setReason('');
          setPurpose('');
          openPdf(pdf);
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  const download = async (letterId: string) => {
    try {
      openPdf(await hrRepository.letterPdf({ letterId }));
    } catch (e) {
      toast.error(errorText(t, e));
    }
  };

  return (
    <section className="space-y-4 border-t border-line px-5 py-4" aria-labelledby="hr-letters-title">
      <h3 id="hr-letters-title" className="text-sm font-semibold">
        {t('hr.letters.title')}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('hr.letters.kind')} htmlFor="letter-kind">
          <Select id="letter-kind" value={kind} onChange={(e) => setKind(e.target.value as HrLetterKind)}>
            {HR_LETTER_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`settings.docTemplates.kind.${k}`)}
              </option>
            ))}
          </Select>
        </Field>
        {(kind === 'salaryCertificate' || kind === 'noc') && (
          <Field label={t('hr.letters.addressee')} htmlFor="letter-addressee">
            <Input
              id="letter-addressee"
              maxLength={200}
              placeholder={t('hr.letters.addresseeHint')}
              value={addressee}
              onChange={(e) => setAddressee(e.target.value)}
            />
          </Field>
        )}
        {kind === 'noc' && (
          <Field label={t('hr.letters.purpose')} htmlFor="letter-purpose">
            <Input id="letter-purpose" maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </Field>
        )}
        {kind === 'leaveForm' && (
          <Field label={t('hr.letters.leave')} htmlFor="letter-leave">
            <Select id="letter-leave" value={leaveId} onChange={(e) => setLeaveId(e.target.value)}>
              <option value="">—</option>
              {mine.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code} · {f.date(l.from)} – {f.date(l.to)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {kind === 'warningLetter' && (
          <Field label={t('hr.letters.reason')} htmlFor="letter-reason" className="sm:col-span-2">
            <Textarea id="letter-reason" maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </div>
      <Button
        size="sm"
        variant="primary"
        icon={<SendIcon />}
        loading={issue.isPending}
        disabledReason={canIssue ? missing : t('hr.onlyHrManager')}
        onClick={submit}
      >
        {t('hr.letters.issue')}
      </Button>
      {(letters.data ?? []).length === 0 ? (
        <EmptyState icon={FileTextIcon} title={t('hr.letters.empty')} className="py-6" />
      ) : (
        <ul className="divide-y divide-line text-[13px]">
          {(letters.data ?? []).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="min-w-0 truncate">
                <span className="font-mono">{l.code}</span> · {t(`settings.docTemplates.kind.${l.kind}`)}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-fg-subtle">
                <span>{f.date(l.issuedAt)}</span>
                <Button size="xs" variant="ghost" icon={<FileDownIcon />} onClick={() => void download(l.id)}>
                  {t('hr.letters.download')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
