import { useTranslation } from 'react-i18next';
import { CheckIcon, FileTextIcon, RotateCcwIcon, SendIcon, XIcon } from 'lucide-react';
import type { Submittal, SubmittalDecision } from '../../../types/records';
import { useFormat } from '../../../lib/format';
import { useEmployeeById } from '../../../hooks/useLookups';
import { cn } from '../../../lib/cn';

const icons: Record<SubmittalDecision['action'], typeof CheckIcon> = {
  submitted: SendIcon,
  approved: CheckIcon,
  rejected: XIcon,
  revised: RotateCcwIcon
};
const tones: Record<SubmittalDecision['action'], string> = {
  submitted: 'text-accent',
  approved: 'text-success',
  rejected: 'text-danger',
  revised: 'text-fg-subtle'
};

/**
 * Every step taken on a submittal, newest first: the result, who took it and when, on which revision, the reason of a
 * rejection, and the files of that revision (so an approval opens the exact drawing that was approved).
 */
export function SubmittalDecisionLog({ submittal }: { submittal: Submittal }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const decisions = [...(submittal.decisions ?? [])].reverse();
  const fileById = new Map((submittal.files ?? []).map((x) => [x.id, x]));

  return (
    <section className="space-y-2">
      <h3 className="text-[13px] font-semibold">{t('submittals.log.title')}</h3>
      {decisions.length === 0 ? (
        <p className="text-xs text-fg-subtle">{t('submittals.log.empty')}</p>
      ) : (
        <ol className="space-y-2">
          {decisions.map((d, i) => {
            const Icon = icons[d.action];
            return (
              <li key={i} className="rounded-lg border border-line px-3 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Icon className={cn('size-3.5', tones[d.action])} />
                  <span className={cn('font-medium', tones[d.action])}>{t(`submittals.log.${d.action}`)}</span>
                  <span className="text-xs text-fg-subtle">
                    {t('submittals.log.revision', { n: f.number(d.revision) })}
                  </span>
                  <span className="ms-auto text-xs text-fg-subtle">
                    {f.l(employeeById(d.by)?.name) || d.by} ·{' '}
                    {f.dateWith(d.at, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                </div>
                {d.reason && (
                  <p className="mt-1 text-xs">
                    <span className="text-fg-subtle">{t('submittals.log.reason')}: </span>
                    {d.reason}
                  </p>
                )}
                {d.fileIds.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-2">
                    {d.fileIds.map((id) => {
                      const file = fileById.get(id);
                      return file ? (
                        <li key={id}>
                          <a
                            href={file.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
                          >
                            <FileTextIcon className="size-3" />
                            {file.name}
                          </a>
                        </li>
                      ) : null;
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
