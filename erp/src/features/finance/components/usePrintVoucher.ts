import { useTranslation } from 'react-i18next';
import type { Payment } from '../../../types/backoffice';
import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { useClientById } from '../../../hooks/useLookups';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { amountInWords } from '../../../utils/amountInWords';
import { useInvoices } from '../../backoffice/api';
import { companyLogoHtml, sellerHtml, useCompanyProfile } from '../../settings/useCompanyProfile';

/** FIN-07: prints the receipt voucher of a verified receipt (or the voucher of its refund), in both languages. */
export function usePrintVoucher() {
  const { i18n } = useTranslation();
  useBothLanguages();
  const f = useFormat();
  const clientById = useClientById();
  const invoices = useInvoices();
  const profile = useCompanyProfile();
  return (p: Payment) => {
    const both = (key: string) => `${i18n.getFixedT('en')(key)} · ${i18n.getFixedT('ar')(key)}`;
    const refund = Boolean(p.refundVoucherCode);
    const code = p.refundVoucherCode ?? p.voucherCode ?? p.code;
    const client = clientById(p.clientId ?? '');
    const codeOf = (id: string) => invoices.data?.find((i) => i.id === id)?.code ?? id;
    const against = p.invoiceId
      ? codeOf(p.invoiceId)
      : p.allocations?.length
        ? p.allocations.map((a) => `${codeOf(a.invoiceId)} (${f.money(a.amount)})`).join(' · ')
        : both('finance.adv.badge');
    const rows: [string, string][] = [
      [refund ? 'finance.pay.vPaidTo' : 'finance.pay.vFrom', client ? `${client.name.en} · ${client.name.ar}` : '—'],
      ['finance.pay.amount', f.money(p.amount)],
      ['finance.pay.vFor', against],
      ['finance.pay.method', both(`finance.method.${p.method}`)],
      ...(p.cheque
        ? ([['finance.chq.number', `${p.cheque.number} · ${p.cheque.bank} · ${f.date(p.cheque.dueDate)}`]] as [
            string,
            string
          ][])
        : []),
      ['finance.pay.reference', p.reference || '—']
    ];
    const when = refund ? (p.refund?.decidedAt ?? p.date) : (p.verifiedAt ?? p.date);
    printHtml(
      code,
      f.isRtl,
      `${companyLogoHtml(profile)}<h1>${escapeHtml(both(refund ? 'finance.pay.refundVoucher' : 'finance.pay.voucher'))}</h1><p>${escapeHtml(code)} · ${escapeHtml(f.date(when))}</p><p>${sellerHtml(profile, { licence: both('settings.company.licenceShort') })}</p><table>${rows.map(([key, v]) => `<tr><th>${escapeHtml(both(key))}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</table><p>${escapeHtml(amountInWords(p.amount, 'en'))}<br><span dir="rtl">${escapeHtml(amountInWords(p.amount, 'ar'))}</span></p>`
    );
  };
}
