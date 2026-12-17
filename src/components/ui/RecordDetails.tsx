import type { ReactNode } from 'react';
import { Dialog } from './Dialog';
import { RecordLinks } from './RecordLinks';

export interface RecordField {
  label: ReactNode;
  value: ReactNode;
  /** Spans both columns (long text, lists). */
  full?: boolean;
}

export interface RecordLink {
  label: ReactNode;
  /** In-app path, may include a query string (e.g. `/procurement/orders?open=po-1`). */
  to: string;
}

interface RecordDetailsProps {
  open: boolean;
  onClose: () => void;
  /** Record code and name, e.g. "PO-018 · Gulf Steel Trading". */
  title: ReactNode;
  /** Status badge or a short line under the title. */
  subtitle?: ReactNode;
  fields: RecordField[];
  /** Extra blocks under the fields: line items, history, timeline… */
  children?: ReactNode;
  /** Records this one is linked to (project, client, PO, invoice…). */
  links?: RecordLink[];
  /** Buttons for what the current role may do with the record. */
  actions?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
}

/** The details of one record, opened by clicking its row or from a notification. Same layout everywhere. */
export function RecordDetails({
  open,
  onClose,
  title,
  subtitle,
  fields,
  children,
  links,
  actions,
  size = 'lg'
}: RecordDetailsProps) {
  return (
    <Dialog open={open} onClose={onClose} title={title} description={subtitle} size={size} footer={actions}>
      <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
        {fields.map((field, i) => (
          <div key={i} className={field.full ? 'sm:col-span-2' : undefined}>
            <dt className="text-xs text-fg-subtle">{field.label}</dt>
            <dd className="mt-0.5 break-words text-fg">{field.value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      {children && <div className="mt-5 space-y-4">{children}</div>}
      {links && links.length > 0 && (
        <div className="mt-5">
          <RecordLinks links={links} onNavigate={onClose} />
        </div>
      )}
    </Dialog>
  );
}
