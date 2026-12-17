import { useState } from 'react';
import { CheckIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { Supplier } from '../../../types/operations';
import { procurementRepository } from '../repository';
import { supplierBankDecisionSchema } from '../schemas';
import { SUPPLIER_BANK_APPROVERS } from '../supplierBank';

/**
 * PRE-04: the supplier's bank account on record and, when new details were entered, the change waiting for Accounts
 * (or the GM / CEO) to verify it with the supplier's known contact.
 */
export function SupplierBankPanel({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const decide = useCommand(procurementRepository.decideSupplierBank);
  const [deciding, setDeciding] = useState<boolean | null>(null);
  const change = supplier.bankChange;
  // PRE-04: an IBAN never verified (entered before verification existed) is verified as it is on record.
  const legacy = !change && Boolean(supplier.iban) && !supplier.bankVerified;
  if (!change && !supplier.iban && !supplier.bankName) return null;

  const reason = !SUPPLIER_BANK_APPROVERS.includes(role)
    ? t('proc.sup.bank.notYours')
    : change?.by === user.id
      ? t('proc.sup.bank.err.own')
      : undefined;
  const nameOf = (id: string) => f.l(employeeById(id)?.name) || '—';
  const account = (bank: Pick<Supplier, 'bankName' | 'iban' | 'swift'>) => (
    <p className="text-[13px]">
      {bank.bankName || '—'}
      <span dir="ltr" className="ms-2 font-mono text-xs">
        {[bank.iban, bank.swift].filter(Boolean).join(' · ') || t('proc.sup.bank.none')}
      </span>
    </p>
  );

  return (
    <div className="space-y-2">
      <p className="text-xs text-fg-subtle">{t('proc.sup.bank.title')}</p>
      {account(supplier)}
      {supplier.bankVerified && (
        <p className="text-xs text-fg-subtle">
          {t('proc.sup.bank.verifiedBy', {
            name: nameOf(supplier.bankVerified.by),
            date: f.date(supplier.bankVerified.at),
            note: supplier.bankVerified.note
          })}
        </p>
      )}
      {(change || legacy) && (
        <div className="space-y-2 rounded-lg border border-warning/50 bg-warning-soft p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={change ? 'warning' : 'danger'} dot>
              {t(change ? 'proc.sup.bank.waiting' : 'proc.sup.bank.unverified')}
            </Badge>
            {change && (
              <span className="text-xs text-fg-muted">
                {t('proc.sup.bank.enteredBy', { name: nameOf(change.by), date: f.date(change.at) })}
              </span>
            )}
          </div>
          {change && account(change)}
          <p className="text-xs text-fg-muted">{t('proc.sup.bank.hint')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={reason}
              onClick={() => setDeciding(true)}
            >
              {t('proc.sup.bank.verify')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={reason}
              onClick={() => setDeciding(false)}
            >
              {t('approvals.reject')}
            </Button>
          </div>
        </div>
      )}
      <FormDialog
        key={String(deciding)}
        size="sm"
        schema={supplierBankDecisionSchema}
        serverError={decide.error}
        open={deciding !== null && (Boolean(change) || legacy)}
        onClose={() => setDeciding(null)}
        title={deciding ? t('proc.sup.bank.verify') : t('proc.sup.bank.reject')}
        description={supplier.code}
        submitLabel={deciding ? t('proc.sup.bank.verify') : t('approvals.reject')}
        submitTone={deciding ? 'primary' : 'danger'}
        busy={decide.isPending}
        fields={[
          {
            name: 'note',
            label: deciding ? t('proc.sup.bank.howVerified') : t('proc.sup.bank.whyRejected'),
            type: 'textarea',
            required: true,
            full: true,
            placeholder: deciding ? t('proc.sup.bank.howPlaceholder') : undefined
          }
        ]}
        onSubmit={({ note }) =>
          decide.mutate(
            { id: supplier.id, approve: Boolean(deciding), note },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setDeciding(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
