import { useState } from 'react';
import { CheckIcon, PlusIcon, StarIcon, Trash2Icon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { SUPPLIER_CURRENCIES } from '../../../types/fx';
import type { Supplier, SupplierBankAccount } from '../../../types/operations';
import { procurementRepository } from '../repository';
import {
  supplierAccountSchema,
  supplierBankDecisionSchema,
  supplierDocumentSchema,
  supplierPriceSchema
} from '../schemas';
import { SUPPLIER_BANK_APPROVERS } from '../supplierBank';
import { supplierDocumentKinds } from '../../../types/operations';

const today = () => new Date().toISOString().slice(0, 10);

/** Runs a supplier command with the usual toasts. */
function useRun() {
  const { t } = useTranslation();
  return (after?: () => void) => ({
    onSuccess: () => {
      toast.success(t('common.updated'));
      after?.();
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  });
}

/** PRE-01: what the supplier's rating was worked out from. */
export function SupplierRatingBasis({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const b = supplier.ratingBasis;
  if (!b) return null;
  const parts = [
    b.onTime !== null && t('proc.sup.basis.onTime', { n: f.number(b.onTime) }),
    b.rejects !== null && t('proc.sup.basis.rejects', { n: f.number(b.rejects) }),
    b.price !== null && t('proc.sup.basis.price', { n: f.number(b.price) }),
    b.orders > 0 && t('proc.sup.basis.orders', { n: f.number(b.orders) })
  ].filter(Boolean);
  return (
    <p className="text-xs text-fg-subtle">
      {t('proc.sup.basis.title')}: {parts.length ? parts.join(' · ') : t('proc.sup.basis.none')}
    </p>
  );
}

/**
 * PRE-04: the supplier's other bank accounts. Each is verified by Accounts (never whoever entered it) before it can
 * become the account paid.
 */
export function SupplierAccountsPanel({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const run = useRun();
  const add = useCommand(procurementRepository.addSupplierAccount);
  const decide = useCommand(procurementRepository.decideSupplierAccount);
  const primary = useCommand(procurementRepository.makeSupplierAccountPrimary);
  const remove = useCommand(procurementRepository.removeSupplierAccount);
  const [adding, setAdding] = useState(false);
  const [deciding, setDeciding] = useState<{ account: SupplierBankAccount; approve: boolean } | null>(null);
  const mayEdit = mayCall(role, 'procurement', 'addSupplierAccount', false);
  const accounts = supplier.bankAccounts ?? [];
  if (!mayEdit && accounts.length === 0) return null;
  const decideReason = (a: SupplierBankAccount) =>
    !SUPPLIER_BANK_APPROVERS.includes(role)
      ? t('proc.sup.bank.notYours')
      : a.by === user.id
        ? t('proc.sup.bank.err.own')
        : undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-fg-subtle">{t('proc.sup.acct.title')}</p>
        {mayEdit && (
          <Button size="xs" variant="ghost" icon={<PlusIcon />} onClick={() => setAdding(true)}>
            {t('proc.sup.acct.add')}
          </Button>
        )}
      </div>
      {accounts.length > 0 && <p className="text-xs text-fg-muted">{t('proc.sup.acct.hint')}</p>}
      <ul className="space-y-2">
        {accounts.map((a) => (
          <li key={a.id} className="space-y-1 rounded-lg border border-line px-3 py-2 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <span>{a.bankName || '—'}</span>
              <span dir="ltr" className="font-mono text-xs">
                {[a.iban, a.swift].filter(Boolean).join(' · ')}
              </span>
              <Badge tone={a.verified ? 'success' : 'warning'} dot>
                {t(a.verified ? 'proc.sup.acct.verified' : 'proc.sup.acct.waiting')}
              </Badge>
            </div>
            <p className="text-xs text-fg-subtle">
              {a.verified
                ? t('proc.sup.bank.verifiedBy', {
                    name: f.l(employeeById(a.verified.by)?.name) || '—',
                    date: f.date(a.verified.at),
                    note: a.verified.note
                  })
                : t('proc.sup.bank.enteredBy', { name: f.l(employeeById(a.by)?.name) || '—', date: f.date(a.at) })}
            </p>
            <div className="flex flex-wrap gap-2">
              {!a.verified && (
                <>
                  <Button
                    size="xs"
                    variant="primary"
                    icon={<CheckIcon />}
                    disabledReason={decideReason(a)}
                    onClick={() => setDeciding({ account: a, approve: true })}
                  >
                    {t('proc.sup.bank.verify')}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={<XIcon />}
                    disabledReason={decideReason(a)}
                    onClick={() => setDeciding({ account: a, approve: false })}
                  >
                    {t('approvals.reject')}
                  </Button>
                </>
              )}
              {mayEdit && (
                <>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={<StarIcon />}
                    loading={primary.isPending}
                    disabledReason={a.verified ? undefined : t('finance.pay.bankUnverified')}
                    onClick={() => primary.mutate({ id: supplier.id, accountId: a.id }, run())}
                  >
                    {t('proc.sup.acct.makePrimary')}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={<Trash2Icon />}
                    loading={remove.isPending}
                    onClick={() => remove.mutate({ id: supplier.id, accountId: a.id }, run())}
                  >
                    {t('proc.sup.acct.remove')}
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      <FormDialog
        size="sm"
        schema={supplierAccountSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('proc.sup.acct.add')}
        description={supplier.code}
        submitLabel={t('common.save')}
        busy={add.isPending}
        fields={[
          { name: 'bankName', label: t('proc.sup.bankName') },
          { name: 'iban', label: t('proc.sup.iban'), required: true, hint: t('proc.sup.acct.hint') },
          { name: 'swift', label: t('proc.sup.swift') }
        ]}
        onSubmit={(v) =>
          add.mutate(
            { id: supplier.id, ...v },
            run(() => setAdding(false))
          )
        }
      />
      <FormDialog
        key={deciding ? `${deciding.account.id}-${deciding.approve}` : 'none'}
        size="sm"
        schema={supplierBankDecisionSchema}
        serverError={decide.error}
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding?.approve ? t('proc.sup.bank.verify') : t('proc.sup.acct.refuse')}
        description={deciding?.account.iban}
        submitLabel={deciding?.approve ? t('proc.sup.bank.verify') : t('approvals.reject')}
        submitTone={deciding?.approve ? 'primary' : 'danger'}
        busy={decide.isPending}
        fields={[
          {
            name: 'note',
            label: deciding?.approve ? t('proc.sup.bank.howVerified') : t('proc.sup.bank.whyRejected'),
            type: 'textarea',
            required: true,
            full: true,
            placeholder: deciding?.approve ? t('proc.sup.bank.howPlaceholder') : undefined
          }
        ]}
        onSubmit={({ note }) =>
          deciding &&
          decide.mutate(
            { id: supplier.id, accountId: deciding.account.id, approve: deciding.approve, note },
            run(() => setDeciding(null))
          )
        }
      />
    </div>
  );
}

/** PRE-04: the supplier's documents (trade licence, VAT certificate…), an expired one flagged. */
export function SupplierDocumentsPanel({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const run = useRun();
  const add = useCommand(procurementRepository.addSupplierDocument);
  const remove = useCommand(procurementRepository.removeSupplierDocument);
  const [adding, setAdding] = useState(false);
  const mayEdit = mayCall(role, 'procurement', 'addSupplierDocument', false);
  const docs = supplier.documents ?? [];
  if (!mayEdit && docs.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-fg-subtle">{t('proc.sup.docs.title')}</p>
        {mayEdit && (
          <Button size="xs" variant="ghost" icon={<PlusIcon />} onClick={() => setAdding(true)}>
            {t('proc.sup.docs.add')}
          </Button>
        )}
      </div>
      {docs.length === 0 ? (
        <p className="text-[13px] text-fg-subtle">{t('proc.sup.docs.none')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <Badge>{t(`proc.sup.docs.kinds.${d.kind}`)}</Badge>
              <span className="min-w-0 flex-1">
                {d.name}
                {d.number && <span className="ms-2 font-mono text-xs text-fg-subtle">{d.number}</span>}
              </span>
              {d.expiresAt && (
                <span className="text-xs text-fg-subtle">
                  {t('proc.sup.docs.expires')} {f.date(d.expiresAt)}
                </span>
              )}
              {d.expiresAt && d.expiresAt < today() && <Badge tone="danger">{t('proc.sup.docs.expired')}</Badge>}
              {mayEdit && (
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<Trash2Icon />}
                  aria-label={t('proc.sup.docs.remove')}
                  loading={remove.isPending}
                  onClick={() => remove.mutate({ id: supplier.id, documentId: d.id }, run())}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <FormDialog
        size="sm"
        schema={supplierDocumentSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('proc.sup.docs.add')}
        description={supplier.code}
        submitLabel={t('common.save')}
        busy={add.isPending}
        initial={{ kind: 'tradeLicense' }}
        fields={[
          {
            name: 'kind',
            label: t('proc.sup.docs.kind'),
            type: 'select',
            required: true,
            options: supplierDocumentKinds.map((k) => ({ value: k, label: t(`proc.sup.docs.kinds.${k}`) }))
          },
          { name: 'name', label: t('proc.sup.docs.name'), required: true },
          { name: 'number', label: t('proc.sup.docs.number') },
          { name: 'expiresAt', label: t('proc.sup.docs.expires'), type: 'date' }
        ]}
        onSubmit={({ expiresAt, ...v }) =>
          add.mutate(
            { id: supplier.id, ...v, ...(expiresAt ? { expiresAt } : {}) },
            run(() => setAdding(false))
          )
        }
      />
    </div>
  );
}

/** PRE-01: the supplier's price per item, each with the prices it replaced. */
export function SupplierPriceListPanel({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const run = useRun();
  const set = useCommand(procurementRepository.setSupplierPrice);
  const [adding, setAdding] = useState(false);
  const mayEdit = mayCall(role, 'procurement', 'setSupplierPrice', false);
  const list = supplier.priceList ?? [];
  if (!mayEdit && list.length === 0) return null;
  const money = (price: number, currency: string) => `${f.number(price)} ${currency}`;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-fg-subtle">{t('proc.sup.priceList.title')}</p>
        {mayEdit && (
          <Button size="xs" variant="ghost" icon={<PlusIcon />} onClick={() => setAdding(true)}>
            {t('proc.sup.priceList.add')}
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-[13px] text-fg-subtle">{t('proc.sup.priceList.none')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {list.map((p) => (
            <li key={p.model} className="px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 font-mono text-xs">{p.model}</span>
                <strong className="tabular-nums">{money(p.price, p.currency)}</strong>
                <span className="text-xs text-fg-subtle">
                  {t('proc.sup.priceList.from')} {f.date(p.from)}
                </span>
              </div>
              {p.history.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-fg-subtle">{t('proc.sup.priceList.history')}</summary>
                  <ul className="mt-1 space-y-0.5 text-xs text-fg-muted">
                    {p.history.map((h) => (
                      <li key={h.at} className="tabular-nums">
                        {money(h.price, h.currency)} · {t('proc.sup.priceList.from')} {f.date(h.from)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormDialog
        size="sm"
        schema={supplierPriceSchema}
        serverError={set.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('proc.sup.priceList.add')}
        description={supplier.code}
        submitLabel={t('common.save')}
        busy={set.isPending}
        initial={{ currency: supplier.currency ?? 'AED', from: today() }}
        fields={[
          { name: 'model', label: t('proc.sup.priceList.model'), required: true },
          { name: 'price', label: t('proc.sup.priceList.price'), type: 'amount', required: true },
          {
            name: 'currency',
            label: t('proc.sup.priceList.currency'),
            type: 'select',
            options: SUPPLIER_CURRENCIES.map((c) => ({ value: c, label: c }))
          },
          { name: 'from', label: t('proc.sup.priceList.from'), type: 'date', required: true }
        ]}
        onSubmit={({ price, ...v }) =>
          set.mutate(
            { id: supplier.id, ...v, price: Number(price) },
            run(() => setAdding(false))
          )
        }
      />
    </div>
  );
}
