import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MailIcon, MessageCircleIcon, PrinterIcon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { Quotation } from '../../../types/records';
import { systemById } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { useClientById } from '../../../hooks/useLookups';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { splitByPercent } from '../../../utils/money';
import { whatsAppLink } from '../../portal/whatsapp';
import { companyLogoHtml, sellerHtml, useCompanyProfile } from '../../settings/useCompanyProfile';
import { formatIban } from '../../settings/rules';

type Layout = 'summary' | 'priced' | 'quantities';
const layouts: Layout[] = ['summary', 'priced', 'quantities'];
const parts = ['specs', 'photos', 'schedule', 'bank'] as const;

/**
 * SAL-08: the quotation as the customer receives it: a price per system, every line priced, or every line without
 * prices. Printed in both languages on the letterhead; staff share it themselves by WhatsApp or email.
 */
export function QuotationDocumentDialog({ q, onClose }: { q: Quotation; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const ready = useBothLanguages();
  const f = useFormat();
  const company = useCompanyProfile();
  const client = useClientById()(q.clientId);
  const items = q.items ?? [];
  const [layout, setLayout] = useState<Layout>(items.length > 0 ? 'priced' : 'summary');
  const [shown, setShown] = useState<Record<(typeof parts)[number], boolean>>({
    specs: true,
    photos: true,
    schedule: true,
    bank: true
  });
  // The company's own terms (Settings › Company) until somebody changes them for this copy.
  const [typed, setTerms] = useState<string | null>(null);
  const terms = typed ?? [company.quotationTerms?.en, company.quotationTerms?.ar].filter(Boolean).join('\n\n');

  const both = (key: string, values?: Record<string, string>) =>
    `${i18n.getFixedT('en')(key, values)} · ${i18n.getFixedT('ar')(key, values)}`;
  const e = escapeHtml;
  const th = (key: string) => `<th>${e(both(key))}</th>`;
  const right = (v: string) => `<td style="text-align:end;white-space:nowrap">${e(v)}</td>`;
  const systemName = (id: SystemId) => `${systemById[id].label.en} · ${systemById[id].label.ar}`;

  const itemRows = () =>
    q.lines
      .map(({ system, amount }) => {
        const priced = layout === 'priced';
        const rows = items
          .filter((i) => i.system === system)
          .map((i) => {
            const about = [i.brand, i.model, shown.specs ? i.spec : ''].filter(Boolean).join(' · ');
            const photo =
              shown.photos && i.image
                ? `<img src="${e(i.image)}" alt="" style="float:inline-end;max-height:64px;max-width:96px;margin-inline-start:8px" />`
                : '';
            return `<tr><td>${photo}${e(i.name.en)}<br><span dir="rtl">${e(i.name.ar)}</span>${about ? `<br><small>${e(about)}</small>` : ''}</td><td style="text-align:center">${e(f.number(i.qty))}</td>${priced ? right(f.money(i.unitPrice)) + right(f.money(i.amount)) : ''}</tr>`;
          })
          .join('');
        return `<tr><th colspan="${priced ? 3 : 2}">${e(systemName(system))}</th>${priced ? `<th style="text-align:end">${e(f.money(amount))}</th>` : ''}</tr>${rows}`;
      })
      .join('');

  const table = () =>
    layout === 'summary' || items.length === 0
      ? `<table><thead><tr>${th('quotes.system')}${th('quotes.amount')}</tr></thead><tbody>${q.lines.map((l) => `<tr><td>${e(systemName(l.system))}</td>${right(f.money(l.amount))}</tr>`).join('')}</tbody></table>`
      : `<table><thead><tr>${th('quotes.document.item')}${th('quotes.document.qty')}${layout === 'priced' ? th('quotes.document.unitPrice') + th('quotes.amount') : ''}</tr></thead><tbody>${itemRows()}</tbody></table>`;

  const print = () => {
    const vat = q.total - q.net;
    const totals: [string, string][] = [
      [both('quotes.subtotal'), f.money(q.subtotal)],
      ...(q.discount > 0
        ? ([[`${both('quotes.discount')} (${f.percent(q.discount, 1)})`, f.money(q.net - q.subtotal)]] as [
            string,
            string
          ][])
        : []),
      [both('quotes.net'), f.money(q.net)],
      [both('boq.vat', { rate: f.percent(q.vat) }), f.money(vat)],
      [both('quotes.total'), f.money(q.total)]
    ];
    const due = splitByPercent(
      q.total,
      q.paymentSchedule.map((m) => m.percent)
    );
    const schedule =
      shown.schedule && q.paymentSchedule.length > 0
        ? `<h3>${e(both('quotes.schedule.title'))}</h3><table><tbody>${q.paymentSchedule.map((m, i) => `<tr><td>${e(`${m.label.en} · ${m.label.ar}`)}</td>${right(f.percent(m.percent))}${right(f.money(due[i]))}</tr>`).join('')}</tbody></table>`
        : '';
    const bank =
      shown.bank && company.iban
        ? `<p>${e(company.bankName)} · IBAN ${e(formatIban(company.iban))} · SWIFT ${e(company.swift)}</p>`
        : '';
    const note = terms.trim()
      ? `<h3>${e(both('quotes.document.terms'))}</h3><p style="white-space:pre-line">${e(terms.trim())}</p>`
      : '';
    printHtml(
      `${q.code} v${q.version}`,
      f.isRtl,
      `${companyLogoHtml(company)}<p>${sellerHtml(company, { licence: both('settings.company.licenceShort') })}</p>
      <h1>${e(both('quotes.docTitle'))} ${e(q.code)} · v${q.version}</h1>
      <p>${e(f.date(q.createdAt))}${q.validUntil ? ` · ${e(both('quotes.validUntil'))}: ${e(f.date(q.validUntil))}` : ''}</p>
      <p>${e(both('quotes.document.to'))}: ${client ? `${e(client.name.en)} · <span dir="rtl">${e(client.name.ar)}</span>` : '—'}</p>
      <p>${e(q.title.en)} · <span dir="rtl">${e(q.title.ar)}</span></p>${table()}
      <table style="margin-top:8px"><tbody>${totals.map(([k, v], i) => `<tr${i === totals.length - 1 ? ' class="total"' : ''}><td>${e(k)}</td>${right(v)}</tr>`).join('')}</tbody></table>${schedule}${note}${bank}`
    );
  };

  const message = t('quotes.document.message', {
    client: f.l(client?.name),
    code: q.code,
    title: f.l(q.title),
    total: f.money(q.total)
  });
  const contact = client?.contacts[0];
  const whatsApp = contact?.phone ? whatsAppLink(contact.phone, message) : null;
  // Only what Management approved goes out to the customer.
  const notApproved = q.status === 'approved' ? undefined : t('quotes.document.notApproved');

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('quotes.document.title')}
      description={`${q.code} · v${f.number(q.version)}`}
      footer={
        <>
          <Button
            size="sm"
            icon={<MailIcon />}
            disabledReason={notApproved ?? (contact?.email ? undefined : t('quotes.document.noEmail'))}
            onClick={() =>
              window.open(
                `mailto:${contact?.email}?subject=${encodeURIComponent(`${t('quotes.docTitle')} ${q.code}`)}&body=${encodeURIComponent(message)}`
              )
            }
          >
            {t('quotes.document.email')}
          </Button>
          <Button
            size="sm"
            icon={<MessageCircleIcon />}
            disabledReason={notApproved ?? (whatsApp ? undefined : t('quotes.document.noPhone'))}
            onClick={() => whatsApp && window.open(whatsApp, '_blank', 'noopener,noreferrer')}
          >
            {t('links.openWhatsApp')}
          </Button>
          <Button size="sm" variant="primary" icon={<PrinterIcon />} disabled={!ready} onClick={print}>
            {t('quotes.document.print')}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px]">
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-fg-subtle">{t('quotes.document.layout')}</legend>
          {layouts.map((id) => (
            <label key={id} className="flex items-start gap-2">
              <input
                type="radio"
                name="quote-layout"
                className="mt-0.5 size-4 accent-[var(--color-accent)]"
                checked={layout === id}
                disabled={id !== 'summary' && items.length === 0}
                onChange={() => setLayout(id)}
              />
              <span>
                {t(`quotes.document.layouts.${id}`)}
                {id !== 'summary' && items.length === 0 && (
                  <span className="block text-xs text-fg-subtle">{t('quotes.document.noItems')}</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-fg-subtle">{t('quotes.document.include')}</legend>
          {parts.map((id) => (
            <label key={id} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)]"
                checked={shown[id]}
                onChange={(ev) => setShown((s) => ({ ...s, [id]: ev.target.checked }))}
              />
              {t(`quotes.document.parts.${id}`)}
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-fg-subtle">{t('quotes.document.terms')}</span>
          <textarea
            rows={4}
            maxLength={4000}
            value={terms}
            onChange={(ev) => setTerms(ev.target.value)}
            placeholder={t('quotes.document.termsHint')}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px]"
          />
        </label>
        <p className="text-xs text-fg-subtle">{t('quotes.document.shareHint')}</p>
      </div>
    </Dialog>
  );
}
