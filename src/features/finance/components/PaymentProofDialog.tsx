import { useTranslation } from 'react-i18next';
import { DownloadIcon, PaperclipIcon } from 'lucide-react';
import type { Payment } from '../../../types/backoffice';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { useFormat } from '../../../lib/format';
import { useEmployeeName } from '../../../hooks/useLookups';
import { fileSize } from '../../../utils/readUpload';

function download(href: string, name: string) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
}

/** Paperclip button that opens the proof on a payment; a dash when none is on file. */
export function ProofButton({ payment, onOpen }: { payment: Payment; onOpen: (payment: Payment) => void }) {
  const { t } = useTranslation();
  if (!payment.proof)
    return (
      <span className="text-xs text-fg-subtle">
        {payment.channel === 'gateway' ? t('finance.pay.proofGateway') : '—'}
      </span>
    );
  return (
    <Button size="xs" variant="ghost" icon={<PaperclipIcon />} onClick={() => onOpen(payment)}>
      {t('finance.pay.proofView')}
    </Button>
  );
}

/** Shows the uploaded proof of a payment (image preview or embedded PDF) with a download link. */
export function PaymentProofDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeName = useEmployeeName();
  const proof = payment?.proof;
  const nameOf = (id?: string) => (id ? employeeName(id, f.l) || id : '');
  return (
    <Dialog
      open={payment !== null}
      onClose={onClose}
      size="lg"
      title={payment ? t('finance.pay.proofTitle', { code: payment.code }) : ''}
      description={proof ? `${proof.name} · ${fileSize(proof.size)}` : t('finance.pay.proofMissing')}
      footer={
        proof && (
          <Button size="sm" icon={<DownloadIcon />} onClick={() => download(proof.dataUrl, proof.name)}>
            {t('finance.pay.proofDownload')}
          </Button>
        )
      }
    >
      {payment && (
        <div className="space-y-3 text-[13px]">
          <div className="space-y-1 text-xs text-fg-muted">
            {proof?.uploadedBy && (
              <p>
                {t('finance.pay.proofUploaded', {
                  name: nameOf(proof.uploadedBy),
                  date: proof.uploadedAt ? f.date(proof.uploadedAt) : '—'
                })}
              </p>
            )}
            {payment.approvedBy && <p>{t('finance.pay.approvedBy', { name: nameOf(payment.approvedBy) })}</p>}
            {payment.executedBy && <p>{t('finance.pay.executedBy', { name: nameOf(payment.executedBy) })}</p>}
          </div>
          {proof?.type.startsWith('image/') ? (
            <img
              src={proof.dataUrl}
              alt={proof.name}
              className="max-h-[60vh] w-full rounded-lg border border-line object-contain"
            />
          ) : proof?.type === 'application/pdf' ? (
            <object
              data={proof.dataUrl}
              type="application/pdf"
              className="h-[60vh] w-full rounded-lg border border-line"
            >
              {proof.name}
            </object>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
