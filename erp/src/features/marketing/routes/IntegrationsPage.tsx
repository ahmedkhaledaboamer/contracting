import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { InfoIcon, PlugIcon, PlugZapIcon, UnplugIcon } from 'lucide-react';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { errorText } from '../../../lib/api/errorText';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useAdsIntegrations, useDisconnectAdsIntegration, useTestAdsIntegration } from '../api';
import { accountIdExample, adsProviderIds, type AdsIntegration } from '../adsProvider';

const tone = { notConnected: 'warning', connected: 'success', failed: 'danger' } as const;

/** Marketing → Ads Integrations: account IDs for campaign metrics. Leads are never imported from these accounts. */
export function IntegrationsPage() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canConfigure = mayCall(role, 'marketing', 'testAdsIntegration', false);
  const { data, isLoading, isError, refetch } = useAdsIntegrations();

  return (
    <div className={page}>
      <PageHeader title={t('integrations.title')} description={t('integrations.subtitle')} />

      <Card className="flex items-start gap-3 border-info/30 bg-info-soft p-4 text-sm text-fg">
        <InfoIcon className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">{t('integrations.metricsOnly')}</p>
          <p className="text-xs text-fg-muted">{t('integrations.mockNote')}</p>
          {!canConfigure && <p className="text-xs text-fg-muted">{t('integrations.viewOnly')}</p>}
        </div>
      </Card>

      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {isLoading
            ? adsProviderIds.map((id) => <Skeleton key={id} className="h-64 rounded-xl" />)
            : (data ?? []).map((row) => <IntegrationCard key={row.provider} row={row} canConfigure={canConfigure} />)}
        </div>
      )}
    </div>
  );
}

/** One ads account: status, account ID, test and disconnect. Also shown in Settings › Integrations. */
export function IntegrationCard({ row, canConfigure }: { row: AdsIntegration; canConfigure: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [accountId, setAccountId] = useState(row.accountId ?? '');
  const test = useTestAdsIntegration();
  const disconnect = useDisconnectAdsIntegration();
  const noAccess = canConfigure ? undefined : t('common.noPermission');
  const inputId = `ads-account-${row.provider}`;
  const when = (iso?: string) => (iso ? `${f.date(iso)} ${f.time(iso)}` : t('integrations.never'));

  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<PlugIcon className="mt-0.5 size-4 text-fg-subtle" aria-hidden />}
        title={t(`integrations.provider.${row.provider}`)}
        subtitle={t(`integrations.providerSub.${row.provider}`)}
      />
      <div className="flex flex-1 flex-col gap-3 px-5 pb-5">
        <Badge tone={tone[row.status]} dot className="self-start">
          {t(`integrations.status.${row.status}`)}
        </Badge>
        {row.status === 'failed' && row.error && <p className="text-xs text-danger">{t(row.error)}</p>}

        <div className="space-y-1">
          <label htmlFor={inputId} className="text-xs font-medium text-fg-muted">
            {t('integrations.accountId')}
          </label>
          <Input
            id={inputId}
            dir="ltr"
            value={accountId}
            placeholder={accountIdExample[row.provider]}
            disabled={!canConfigure}
            onChange={(e) => setAccountId(e.target.value)}
          />
          <p className="text-xs text-fg-subtle">
            {t('integrations.accountHint', { example: accountIdExample[row.provider] })}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <dt className="text-fg-subtle">{t('integrations.tested')}</dt>
            <dd className="tabular-nums">{when(row.testedAt)}</dd>
          </div>
          <div>
            <dt className="text-fg-subtle">{t('integrations.lastSync')}</dt>
            <dd className="tabular-nums">{when(row.lastSyncAt)}</dd>
          </div>
        </dl>

        <div className="mt-auto flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={<PlugZapIcon />}
            loading={test.isPending}
            disabledReason={noAccess ?? (accountId.trim() ? undefined : t('validation.required'))}
            onClick={() =>
              test.mutate(
                { provider: row.provider, accountId },
                {
                  onSuccess: (result) =>
                    result.status === 'connected'
                      ? toast.success(t('integrations.connectedToast'))
                      : toast.error(t(result.error ?? 'common.errorTitle')),
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('integrations.test')}
          </Button>
          {row.status !== 'notConnected' && (
            <Button
              size="sm"
              variant="ghost"
              icon={<UnplugIcon />}
              loading={disconnect.isPending}
              disabledReason={noAccess}
              onClick={() =>
                disconnect.mutate(
                  { provider: row.provider },
                  {
                    onSuccess: () => {
                      setAccountId('');
                      toast.success(t('integrations.disconnected'));
                    },
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            >
              {t('integrations.disconnect')}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
