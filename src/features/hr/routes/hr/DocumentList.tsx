import { useTranslation } from 'react-i18next';
import { FileCheckIcon, RefreshCwIcon, FileDownIcon } from 'lucide-react';
import type { EmployeeDocument } from '../../../../types/backoffice';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { EmptyState } from '../../../../components/ui/EmptyState';

/** An employee's documents with expiry, the scanned copy and a renew action (HR only). */
export function DocumentList({
  docs,
  onRenew,
  empty
}: {
  docs: EmployeeDocument[];
  onRenew: (doc: EmployeeDocument) => void;
  empty: string;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  if (docs.length === 0) return <EmptyState icon={FileCheckIcon} title={empty} className="py-8" />;
  return (
    <ul className="divide-y divide-line px-5 py-2 text-[13px]">
      {docs.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
          <span className="min-w-0 truncate">
            {t(`hr.doc.${d.kind}`)} · {d.number}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-xs text-fg-subtle">
            <span>{d.expiry ? f.date(d.expiry) : '—'}</span>
            <DocumentFileLink doc={d} />
            <Button size="xs" variant="ghost" icon={<RefreshCwIcon />} onClick={() => onRenew(d)}>
              {t('hr.docs.renew')}
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Downloads the scanned copy HR uploaded, when there is one. */
export function DocumentFileLink({ doc }: { doc: EmployeeDocument }) {
  const { t } = useTranslation();
  if (!doc.file) return <span className="text-xs text-fg-subtle">{t('hr.docs.noFile')}</span>;
  return (
    <a
      href={doc.file.dataUrl}
      download={doc.file.name}
      className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
    >
      <FileDownIcon className="size-3.5" />
      {t('hr.docs.view')}
    </a>
  );
}
