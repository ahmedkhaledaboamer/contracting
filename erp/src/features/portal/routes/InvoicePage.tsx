import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../../lib/format';
import type { ReactNode } from 'react';
import { BankTransfer } from '../components/BankTransfer';
import { DueDate } from '../components/DueDate';
import { PublicLayout } from '../components/PublicLayout';
import { LinkProblemState, PortalLoading } from '../components/PortalStates';
import { linkProblem, useSharedInvoice } from '../api';

/** FIN-10: an invoice shared with the customer: what was issued, what is still owed and where to transfer it. */
export function InvoicePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { token = '' } = useParams({ strict: false }) as { token?: string };
  const { data: inv, error, isLoading, refetch } = useSharedInvoice(token);

  if (isLoading)
    return (
      <PublicLayout>
        <PortalLoading />
      </PublicLayout>
    );
  if (error || !inv)
    return (
      <PublicLayout>
        <LinkProblemState problem={linkProblem(error)} onRetry={() => void refetch()} />
      </PublicLayout>
    );

  const rows: [string, ReactNode][] = [
    [t('portal.invoice.issued'), f.date(inv.issueDate)],
    [t('portal.pay.due'), <DueDate key="due" date={inv.dueDate} open={inv.balance > 0} />],
    [t('portal.doc.net'), f.money(inv.net)],
    [t('portal.pay.vat'), f.money(inv.vat)],
    [t('portal.invoice.total'), f.money(inv.total)]
  ];
  return (
    <PublicLayout expiresAt={inv.expiresAt}>
      <div className="space-y-5">
        <div>
          <p className="text-sm text-fg-muted">
            {f.l(inv.company)} · {t('portal.sign.for', { name: f.l(inv.clientName) })}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {t('portal.invoice.title', { code: inv.code })}
          </h1>
          {inv.trn && (
            <p className="mt-1 font-mono text-xs text-fg-subtle">{t('portal.invoice.trn', { trn: inv.trn })}</p>
          )}
        </div>

        <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7">
          <p className="text-sm text-fg-muted">
            {inv.balance > 0 ? t('portal.invoice.balance') : t('portal.invoice.settled')}
          </p>
          <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{f.money(inv.balance)}</p>
          <p className="mt-3 text-sm">{f.l(inv.label)}</p>
          {inv.lines && (
            <ul className="mt-3 space-y-1 text-sm">
              {inv.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>
                    {l.description} × {f.number(l.qty)}
                  </span>
                  <span className="tabular-nums">{f.money(l.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between py-2">
                <dt className="text-fg-muted">{label}</dt>
                <dd className="tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {inv.balance > 0 && <BankTransfer details={inv.bankTransfer} amount={f.money(inv.balance)} />}
      </div>
    </PublicLayout>
  );
}
