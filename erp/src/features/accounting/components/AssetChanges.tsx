import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, XIcon } from 'lucide-react';
import type { FixedAssetRegister, FixedAssetRow } from '../../../types/fixedAssets';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { currentTime } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { accountingRepository } from '../repository';
import { assetChangeSchema } from '../schemas';
import { useAed } from './booksFormat';

/** ACC-05: asks to add to an asset's cost or to impair it; management decides it. */
export function AssetChangeDialog({ asset, onClose }: { asset: FixedAssetRow | null; onClose: () => void }) {
  const { t } = useTranslation();
  const ask = useCommand(accountingRepository.requestAssetChange);
  return (
    <FormDialog
      key={asset?.assetId ?? 'none'}
      open={asset !== null}
      onClose={onClose}
      schema={assetChangeSchema}
      serverError={ask.error}
      title={t('fixedAssets.change.title', { code: asset?.code ?? '' })}
      description={t('fixedAssets.change.hint')}
      submitLabel={t('fixedAssets.change.submit')}
      busy={ask.isPending}
      initial={{ kind: 'addition', date: new Date(currentTime()).toISOString().slice(0, 10), method: 'bank' }}
      fields={[
        {
          name: 'kind',
          label: t('fixedAssets.change.kind'),
          type: 'select',
          required: true,
          options: (['addition', 'impairment'] as const).map((v) => ({
            value: v,
            label: t(`fixedAssets.change.kinds.${v}`)
          }))
        },
        { name: 'amount', label: t('acct.je.amount'), type: 'amount', required: true },
        { name: 'date', label: t('acct.je.date'), type: 'date', required: true },
        {
          name: 'method',
          label: t('fixedAssets.change.paidFrom'),
          type: 'select',
          required: true,
          options: (['bank', 'cash'] as const).map((v) => ({ value: v, label: t(`finForms.dispose.methods.${v}`) })),
          showWhen: (v) => v.kind === 'addition'
        },
        { name: 'reason', label: t('finForms.dispose.reason'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={(v) =>
        asset &&
        ask.mutate(
          { assetId: asset.assetId, ...v },
          {
            onSuccess: () => {
              toast.success(t('fixedAssets.change.asked'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** ACC-05: what waits for management, what month was skipped, and whether the register agrees with the ledger. */
export function AssetControls({ register, runs }: { register: FixedAssetRegister; runs: (month: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const { role, user } = usePermission();
  const employeeOf = useEmployeeById();
  const decide = useCommand(accountingRepository.decideAssetChange);
  const canDecide = mayCall(role, 'accounting', 'decideAssetChange', false);
  const waiting = register.assets.flatMap((a) =>
    (a.changes ?? []).filter((c) => c.status === 'pendingApproval').map((c) => ({ a, c }))
  );
  const off = register.reconciliation.filter((r) => Math.abs(r.difference) > 0.004);
  const answer = (assetId: string, changeId: string, approve: boolean) =>
    decide.mutate(
      { assetId, changeId, approve },
      {
        onSuccess: () => toast.success(t(approve ? 'fixedAssets.change.approved' : 'fixedAssets.change.rejected')),
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t('fixedAssets.control.title')} subtitle={t('fixedAssets.control.subtitle')} />
      <ul className="divide-y divide-line text-[13px]">
        {register.reconciliation.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <span>{t(`fixedAssets.control.${r.key}`)}</span>
            <span className="flex items-center gap-3 tabular-nums">
              {t('fixedAssets.control.line', { register: aed(r.register), ledger: aed(r.ledger) })}
              <Badge tone={off.includes(r) ? 'danger' : 'success'} dot>
                {off.includes(r) ? aed(r.difference) : t('fixedAssets.control.agrees')}
              </Badge>
            </span>
          </li>
        ))}
        {register.missed.length > 0 && (
          <li className="flex flex-wrap items-center gap-2 px-4 py-2">
            <span>{t('fixedAssets.control.missed')}</span>
            {register.missed.map((m) => (
              <Button
                key={m}
                size="xs"
                variant="ghost"
                disabledReason={role === 'accountant' ? undefined : t('acct.readOnly')}
                onClick={() => runs(m)}
              >
                {m}
              </Button>
            ))}
          </li>
        )}
        {waiting.map(({ a, c }) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <span>
              {t('fixedAssets.change.waiting', {
                kind: t(`fixedAssets.change.kinds.${c.kind}`),
                code: a.code,
                amount: aed(c.amount ?? 0),
                date: f.date(c.date ?? c.at),
                by: f.l(employeeOf(c.by)?.name)
              })}
              <span className="block text-xs text-fg-subtle">{c.reason}</span>
            </span>
            {canDecide && (
              <span className="flex gap-1">
                <Button
                  size="xs"
                  variant="primary"
                  icon={<CheckIcon />}
                  disabledReason={c.by === user.id ? t('finance.blocked.ownRequestHint') : undefined}
                  onClick={() => answer(a.assetId, c.id, true)}
                >
                  {t('fixedAssets.change.approve')}
                </Button>
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('fixedAssets.change.reject')}
                  disabledReason={c.by === user.id ? t('finance.blocked.ownRequestHint') : undefined}
                  onClick={() => answer(a.assetId, c.id, false)}
                >
                  <XIcon />
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
