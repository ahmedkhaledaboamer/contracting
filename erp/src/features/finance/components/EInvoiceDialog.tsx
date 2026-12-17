import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DownloadIcon, SendIcon } from 'lucide-react';
import type { Invoice } from '../../../types/backoffice';
import { creditApplied } from '../../../types/backoffice';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Select } from '../../../components/ui/Input';
import { useEmployeeName, useFeature } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { invoiceKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { download } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { financeRepository } from '../repository';
import type { EInvoiceStatus } from '../eInvoice';

const tone: Record<EInvoiceStatus, 'neutral' | 'info' | 'success' | 'danger'> = {
  queued: 'neutral',
  sent: 'info',
  accepted: 'success',
  rejected: 'danger'
};

/**
 * UAE-03 / INT-05: the structured e-invoice (PINT AE) of an issued invoice or one of its approved credit notes: what
 * keeps it from being exchanged, the XML to download, and sending it to the e-invoicing service provider.
 */
export function EInvoiceDialog({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  return invoice ? <EInvoiceView key={invoice.id} invoice={invoice} onClose={onClose} /> : null;
}

function EInvoiceView({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const { role } = usePermission();
  // ACC-10: the data is prepared and checked; sending waits for Settings › Features.
  const sendingOn = useFeature('eInvoiceSubmission');
  const canSend = mayCall(role, 'finance', 'submitEInvoice', false) && sendingOn;
  const notes = (invoice.creditNotes ?? []).filter(creditApplied);
  const [creditNoteId, setCreditNoteId] = useState('');
  const doc = useQuery({
    queryKey: [...invoiceKeys.detail(invoice.id), 'eInvoice', creditNoteId],
    queryFn: ({ signal }) =>
      financeRepository.eInvoice({ id: invoice.id, ...(creditNoteId ? { creditNoteId } : {}) }, signal)
  });
  const send = useCommand(financeRepository.submitEInvoice);
  const data = doc.data;
  const sent = data?.submissions.some((s) => s.status !== 'rejected');

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('finance.einv.title', { code: invoice.code })}
      description={t('finance.einv.description')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button
            variant="secondary"
            icon={<DownloadIcon />}
            disabledReason={data ? undefined : t('finance.einv.loading')}
            onClick={() =>
              data && download(new Blob([data.xml], { type: 'application/xml;charset=utf-8' }), data.fileName)
            }
          >
            {t('finance.einv.download')}
          </Button>
          {canSend && (
            <Button
              variant="primary"
              icon={<SendIcon />}
              loading={send.isPending}
              disabledReason={
                !data
                  ? t('finance.einv.loading')
                  : data.problems.length
                    ? t('finance.einv.notReady')
                    : sent
                      ? t('finance.einv.alreadySent')
                      : undefined
              }
              onClick={() =>
                send.mutate(
                  { id: invoice.id, ...(creditNoteId ? { creditNoteId } : {}) },
                  {
                    onSuccess: (s) => {
                      toast.success(t('finance.einv.sent', { code: s.documentCode }));
                      void doc.refetch();
                    },
                    onError: (e) => toast.error(errorText(t, e))
                  }
                )
              }
            >
              {t('finance.einv.send')}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4 text-sm">
        {notes.length > 0 && (
          <label className="grid gap-1 text-xs text-fg-subtle">
            {t('finance.einv.document')}
            <Select value={creditNoteId} onChange={(e) => setCreditNoteId(e.target.value)} className="h-8 text-[13px]">
              <option value="">{t('finance.einv.theInvoice', { code: invoice.code })}</option>
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {t('finance.einv.theCreditNote', { code: n.code, amount: f.money(n.total) })}
                </option>
              ))}
            </Select>
          </label>
        )}
        {doc.isError && (
          <p role="alert" className="text-danger">
            {errorText(t, doc.error)}
          </p>
        )}
        {data && (
          <>
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-fg-subtle">{t('finance.einv.format')}</dt>
                <dd>{data.format}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('finance.einv.file')}</dt>
                <dd className="font-mono text-xs">{data.fileName}</dd>
              </div>
            </dl>
            {data.problems.length > 0 ? (
              <ul className="space-y-1 rounded-md border border-warning/40 bg-warning/5 px-4 py-3 text-[13px]">
                {data.problems.map((p) => (
                  <li key={p}>{t(p)}</li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-success">{t('finance.einv.ready')}</p>
            )}
            <section>
              <h3 className="mb-1 text-xs font-medium text-fg-subtle">{t('finance.einv.submissions')}</h3>
              {data.submissions.length === 0 ? (
                <p className="text-[13px] text-fg-muted">{t('finance.einv.none')}</p>
              ) : (
                <ul className="divide-y divide-line text-[13px]">
                  {data.submissions.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        {t('finance.einv.sentBy', {
                          name: nameOf(s.submittedBy, f.l),
                          date: f.dateWith(s.submittedAt, { dateStyle: 'medium', timeStyle: 'short' })
                        })}
                        {s.provider && <span className="text-fg-muted"> · {s.provider}</span>}
                        {s.reference && <span className="font-mono text-xs text-fg-muted"> · {s.reference}</span>}
                      </span>
                      <Badge tone={tone[s.status]}>{t(`finance.einv.status.${s.status}`)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <p className="text-xs text-fg-subtle">{t('finance.einv.note')}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
