import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PaperclipIcon, UploadIcon } from 'lucide-react';
import type { TransferView } from '../../../types/portal';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Button } from '../../../components/ui/Button';
import { PROOF_ACCEPT } from '../../finance/schemas';
import { portalRepository } from '../repository';

const MAX_BYTES = 5 * 1024 * 1024;
const newKey = () => globalThis.crypto.randomUUID();

/** FIN-12: the customer uploads the proof of the bank transfer; Finance verifies it before it counts. */
export function TransferProof({ token, due, sent }: { token: string; due: number; sent?: TransferView }) {
  const { t } = useTranslation();
  const f = useFormat();
  const upload = useCommand(portalRepository.uploadTransfer);
  const [amount, setAmount] = useState(String(due));
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState<{ name: string; type: string; size: number; dataUrl: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [key, setKey] = useState(newKey);

  if (sent && sent.status !== 'failed')
    return (
      <p role="status" className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
        {t(sent.status === 'pending' ? 'portal.transfer.waiting' : 'portal.transfer.verified', {
          amount: f.money(sent.amount),
          code: sent.code
        })}
      </p>
    );

  const pick = (file: File | undefined) => {
    setProblem(null);
    if (!file) return setProof(null);
    if (file.size > MAX_BYTES) return setProblem(t('finance.pay.proofTooLarge'));
    const reader = new FileReader();
    reader.onload = () =>
      setProof({ name: file.name, type: file.type, size: file.size, dataUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };
  const send = () => {
    const value = Number(amount);
    if (!(value > 0)) return setProblem(t('finance.inv.amountRequired'));
    if (!proof) return setProblem(t('finance.pay.proofRequired'));
    upload.mutate(
      { token, amount: value, reference: reference.trim() || undefined, proof, idempotencyKey: key },
      { onError: (error) => setProblem(errorText(t, error)), onSuccess: () => setKey(newKey()) }
    );
  };
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{t('portal.transfer.title')}</h3>
      <p className="text-xs text-fg-subtle">{t('portal.transfer.hint')}</p>
      <label className="block text-sm">
        <span className="text-fg-muted">{t('portal.transfer.amount')}</span>
        <input
          className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 tabular-nums"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        <span className="text-fg-muted">{t('portal.transfer.reference')}</span>
        <input
          className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3"
          maxLength={80}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />
      </label>
      <div className="text-sm">
        <span className="text-fg-muted">{t('portal.transfer.proof')}</span>
        <label className="mt-1 flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line bg-surface px-3 py-2 hover:bg-surface-2 focus-within:ring-2 focus-within:ring-accent">
          <input
            className="sr-only"
            type="file"
            accept={PROOF_ACCEPT}
            aria-label={t('portal.transfer.proof')}
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium">
            <PaperclipIcon className="size-3.5" aria-hidden />
            {t('portal.transfer.choose')}
          </span>
          <span className={proof ? 'min-w-0 truncate' : 'text-fg-subtle'} dir="auto">
            {proof ? proof.name : t('portal.transfer.noFile')}
          </span>
        </label>
      </div>
      {problem && (
        <p role="alert" className="text-xs text-danger">
          {problem}
        </p>
      )}
      <Button variant="primary" icon={<UploadIcon />} loading={upload.isPending} onClick={send}>
        {t('portal.transfer.send')}
      </Button>
    </div>
  );
}
