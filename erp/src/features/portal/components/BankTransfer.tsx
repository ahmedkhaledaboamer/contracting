import { useTranslation } from 'react-i18next';
import { LandmarkIcon } from 'lucide-react';
import type { BankTransferDetails } from '../../../types/portal';
import { useFormat } from '../../../lib/format';

/**
 * FIN-12: without the online gateway (Settings › Features) the customer pays by bank transfer, quoting the reference,
 * and Finance verifies the payment when it reaches the account.
 */
export function BankTransfer({ details, amount }: { details: BankTransferDetails; amount: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const rows = [
    [t('portal.pay.bank.accountName'), f.l(details.accountName)],
    [t('portal.pay.bank.bankName'), details.bankName],
    [t('portal.pay.bank.iban'), details.iban],
    [t('portal.pay.bank.swift'), details.swift],
    [t('portal.pay.bank.amount'), amount],
    [t('portal.pay.bank.reference'), details.reference]
  ].filter(([, value]) => value);
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <LandmarkIcon className="size-5 text-fg-muted" aria-hidden />
        {t('portal.pay.bank.title')}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">{t('portal.pay.bank.body')}</p>
      <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-2 py-2">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="select-all font-mono" dir="ltr">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-fg-subtle">{t('portal.pay.bank.verify')}</p>
    </section>
  );
}
