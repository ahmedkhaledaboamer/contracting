import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeftRightIcon, PencilIcon, PlusIcon } from 'lucide-react';
import type { CompanyBankAccount } from '../../../types/accounting';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useBankAccounts, useCanPost } from '../api';
import { accountingRepository } from '../repository';
import { bankAccountEditSchema, bankTransferSchema } from '../schemas';
import { useAed } from './booksFormat';
import { useBankAccountField } from './useBankAccountField';

/** ACC-04: the company's bank accounts with their balances; the Accountant adds, edits and moves money between them. */
export function BankAccountsCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const canPost = useCanPost();
  const { data } = useBankAccounts();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CompanyBankAccount | null>(null);
  const [moving, setMoving] = useState(false);
  const rows = data ?? [];
  const reason = canPost ? undefined : t('acct.readOnly');
  const several = rows.filter((a) => a.active).length > 1;
  return (
    <Card className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">{t('acct.bankAcc.title')}</h2>
          <p className="text-xs text-fg-subtle">{t('acct.bankAcc.hint')}</p>
        </div>
        <div className="flex gap-2">
          {several && (
            <Button
              size="sm"
              variant="secondary"
              icon={<ArrowLeftRightIcon />}
              disabledReason={reason}
              onClick={() => setMoving(true)}
            >
              {t('acct.bankAcc.transfer')}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<PlusIcon />}
            disabledReason={reason}
            onClick={() => setAdding(true)}
          >
            {t('acct.bankAcc.add')}
          </Button>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-[13px]">
            <span className="min-w-0">
              <span className="font-medium">{f.l(a.name)}</span>{' '}
              {a.main && <Badge tone="info">{t('acct.bankAcc.main')}</Badge>}{' '}
              {!a.active && <Badge tone="neutral">{t('acct.bankAcc.closed')}</Badge>}
              <span className="block text-xs text-fg-subtle">
                {a.bankName || a.iban ? (
                  <>
                    {a.bankName} <bdi className="font-mono">{a.iban}</bdi>
                  </>
                ) : (
                  t('acct.bankAcc.noDetails')
                )}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">{aed(a.balance)}</span>
              {canPost && (
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('acct.bankAcc.editTitle', { name: f.l(a.name) })}
                  onClick={() => setEditing(a)}
                >
                  <PencilIcon />
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <AccountDialog
        key={editing?.id ?? (adding ? 'new' : 'closed')}
        open={adding || editing !== null}
        account={editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
      />
      <TransferDialog open={moving} onClose={() => setMoving(false)} />
    </Card>
  );
}

function AccountDialog({
  open,
  account,
  onClose
}: {
  open: boolean;
  account: CompanyBankAccount | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const create = useCommand(accountingRepository.createBankAccount);
  const update = useCommand(accountingRepository.updateBankAccount);
  const after = {
    onSuccess: () => {
      toast.success(t('acct.bankAcc.saved'));
      onClose();
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={account ? t('acct.bankAcc.editTitle', { name: f.l(account.name) }) : t('acct.bankAcc.add')}
      submitLabel={t('common.save')}
      busy={create.isPending || update.isPending}
      schema={bankAccountEditSchema}
      serverError={account ? update.error : create.error}
      initial={
        account
          ? {
              nameEn: account.name.en,
              nameAr: account.name.ar,
              bankName: account.bankName,
              iban: account.iban,
              active: account.active ? 'yes' : 'no'
            }
          : { active: 'yes' }
      }
      fields={[
        { name: 'nameEn', label: t('acct.bankAcc.nameEn'), required: true },
        { name: 'nameAr', label: t('acct.bankAcc.nameAr'), required: true },
        { name: 'bankName', label: t('acct.bankAcc.bankName'), required: true },
        { name: 'iban', label: t('acct.bankAcc.ibanLabel'), required: true },
        ...(account && !account.main
          ? [
              {
                name: 'active',
                label: t('acct.bankAcc.state'),
                type: 'select' as const,
                options: [
                  { value: 'yes', label: t('acct.bankAcc.inUse') },
                  { value: 'no', label: t('acct.bankAcc.closed') }
                ]
              }
            ]
          : [])
      ]}
      onSubmit={({ active, ...v }) =>
        account ? update.mutate({ id: account.id, ...v, active }, after) : create.mutate(v, after)
      }
    />
  );
}

function TransferDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const aed = useAed();
  const move = useCommand(accountingRepository.transferBetweenBanks);
  const { fields, mainId } = useBankAccountField();
  const options = fields[0]?.options ?? [];
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('acct.bankAcc.transfer')}
      description={t('acct.bankAcc.transferHint')}
      submitLabel={t('acct.bankAcc.transfer')}
      busy={move.isPending}
      schema={bankTransferSchema}
      serverError={move.error}
      initial={{ fromId: mainId, date: new Date().toISOString().slice(0, 10) }}
      fields={[
        { name: 'fromId', label: t('acct.bankAcc.from'), type: 'select', required: true, options },
        { name: 'toId', label: t('acct.bankAcc.to'), type: 'select', required: true, options },
        { name: 'amount', label: t('finForms.petty.amount'), type: 'amount', required: true },
        { name: 'date', label: t('finForms.petty.date'), type: 'date', required: true },
        { name: 'reference', label: t('finForms.petty.reference') }
      ]}
      onSubmit={(v) =>
        move.mutate(v, {
          onSuccess: (r) => {
            toast.success(t('acct.bankAcc.transferred', { amount: aed(r.amount), entry: r.entryCode }));
            onClose();
          },
          onError: (error) => toast.error(errorText(t, error))
        })
      }
    />
  );
}
