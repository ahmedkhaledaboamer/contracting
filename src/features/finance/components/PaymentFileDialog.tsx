import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileDownIcon } from 'lucide-react';
import type { Payment } from '../../../types/backoffice';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { useSupplierById } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { download } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { useCompanyProfile } from '../../settings/useCompanyProfile';
import { financeRepository } from '../repository';
import { paymentFileProblems } from '../paymentFile';

/**
 * INT-03: Accounts picks approved supplier payments and exports them as one bank payment file (ISO 20022 pain.001)
 * to upload to the bank's corporate online banking. Each payment shows what keeps it out of a file, if anything.
 */
export function PaymentFileDialog({
  open,
  payments,
  onClose
}: {
  open: boolean;
  payments: Payment[];
  onClose: () => void;
}) {
  return open ? <PaymentFileView payments={payments} onClose={onClose} /> : null;
}

function PaymentFileView({ payments, onClose }: { payments: Payment[]; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const supplierById = useSupplierById();
  const profile = useCompanyProfile();
  const company = { name: profile.legalName.en, iban: profile.iban, swift: profile.swift };
  const waiting = payments.filter((p) => p.direction === 'out' && p.status === 'approved' && !p.paymentFileId);
  const rows = waiting.map((payment) => ({
    payment,
    problems: paymentFileProblems(payment, supplierById(payment.supplierId ?? ''), company)
  }));
  const ready = rows.filter((r) => !r.problems.length).map((r) => r.payment.id);
  const [picked, setPicked] = useState<string[]>(ready);
  const chosen = picked.filter((id) => ready.includes(id));
  const total = rows.filter((r) => chosen.includes(r.payment.id)).reduce((s, r) => s + r.payment.amount, 0);
  const create = useCommand(financeRepository.createPaymentFile);
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((p) => p !== id) : [...now, id]));

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('finance.pf.title')}
      description={t('finance.pf.description')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button
            variant="primary"
            icon={<FileDownIcon />}
            loading={create.isPending}
            disabledReason={chosen.length ? undefined : t('finance.pf.none')}
            onClick={() =>
              create.mutate(
                { ids: chosen },
                {
                  onSuccess: ({ file, xml }) => {
                    download(new Blob([xml], { type: 'application/xml;charset=utf-8' }), file.fileName);
                    toast.success(t('finance.pf.createdToast', { code: file.code, n: f.number(file.count) }));
                    onClose();
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('finance.pf.create', { n: f.number(chosen.length) })}
          </Button>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{t('finance.pf.empty')}</p>
      ) : (
        <div className="space-y-3">
          <div className="max-h-80 overflow-auto rounded-lg border border-line">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface-2 text-xs text-fg-subtle">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2 text-start font-medium">{t('finance.pay.code')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('finance.pay.party')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('finance.pay.amount')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('finance.pf.bank')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ payment, problems }) => {
                  const supplier = supplierById(payment.supplierId ?? '');
                  return (
                    <tr key={payment.id} className="border-t border-line">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={payment.code}
                          disabled={problems.length > 0}
                          checked={chosen.includes(payment.id)}
                          onChange={() => toggle(payment.id)}
                        />
                      </td>
                      <td className="px-3 py-2 font-medium">{payment.code}</td>
                      <td className="px-3 py-2">{f.l(supplier?.name) || '—'}</td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {payment.fx ? `${payment.fx.currency} ${f.number(payment.fx.amount)}` : f.money(payment.amount)}
                      </td>
                      <td className="px-3 py-2">
                        {problems.length ? (
                          <div className="flex flex-wrap gap-1">
                            {problems.map((p) => (
                              <Badge key={p} tone="warning">
                                {t(p)}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="font-mono text-xs">{supplier?.iban}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-fg-muted">
            {t('finance.pf.summary', { n: f.number(chosen.length), total: f.money(total) })}
          </p>
        </div>
      )}
    </Dialog>
  );
}
