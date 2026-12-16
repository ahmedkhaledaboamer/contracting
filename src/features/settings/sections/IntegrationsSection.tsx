import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { InfoIcon, PlugZapIcon, SaveIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Input, Select } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { integrationFeature, type IntegrationSettings, type IntegrationStatus } from '../../../config/settingsDefaults';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { settingsKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { insightsRepository } from '../../insights/repository';
import { adsProviderIds } from '../../marketing/adsProvider';
import { useAdsIntegrations } from '../../marketing/api';
import { IntegrationCard as AdsIntegrationCard } from '../../marketing/routes/IntegrationsPage';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { integrationFields, isMasked, type IntegrationField } from '../opsRules';

const tone: Record<IntegrationStatus, 'warning' | 'success' | 'danger'> = {
  notConnected: 'warning',
  connected: 'success',
  unverified: 'warning',
  error: 'danger'
};

/** Settings › Integrations: payment gateway, SMS, email, PBX, biometric devices and the ads accounts. */
export default function IntegrationsSection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canRead = mayCall(role, 'insights', 'integrations', true);
  const canEdit = mayCall(role, 'insights', 'saveIntegration', false);
  const canSeeAds = mayCall(role, 'marketing', 'listAdsIntegrations', true);
  const canConfigureAds = mayCall(role, 'marketing', 'testAdsIntegration', false);
  const list = useQuery({
    queryKey: settingsKeys.list({ name: 'integrations' }),
    queryFn: ({ signal }) => insightsRepository.integrations(undefined, signal),
    enabled: canRead
  });
  const ads = useAdsIntegrations(canSeeAds);
  // A provider whose feature Settings › Features has off is hidden (the backend refuses to set it up too).
  const { features } = useSettings();
  const shown = (list.data ?? []).filter((row) => {
    const feature = integrationFeature[row.id];
    return !feature || features[feature];
  });
  const hidden = (list.data?.length ?? 0) - shown.length;

  return (
    <div className="space-y-6">
      <p className="flex items-start gap-2 rounded-xl border border-info/30 bg-info-soft px-4 py-3 text-sm text-fg">
        <InfoIcon className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
        {t('settings.integrations.backendNote')}
      </p>
      {!canRead ? (
        <ReadOnlyNotice reason={t('settings.integrations.noAccess')} />
      ) : (
        <>
          {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
          {list.isError ? (
            <SettingsCard title={t('settings.section.integrations.title')}>
              <ErrorState onRetry={() => void list.refetch()} />
            </SettingsCard>
          ) : !list.data ? (
            <Skeleton className="h-96 w-full rounded-2xl" />
          ) : (
            <>
              <div className="grid gap-6 xl:grid-cols-2">
                {shown.map((row) => (
                  <ServiceCard key={JSON.stringify(row)} row={row} canEdit={canEdit} />
                ))}
              </div>
              {hidden > 0 && (
                <p className="text-xs text-fg-subtle">
                  {t('settings.integrations.hiddenByFeatures', { count: hidden })}
                </p>
              )}
            </>
          )}
        </>
      )}
      {canSeeAds && (
        <SettingsCard title={t('settings.integrations.ads.title')} description={t('integrations.metricsOnly')}>
          {ads.isError ? (
            <ErrorState onRetry={() => void ads.refetch()} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              {ads.isLoading
                ? adsProviderIds.map((id) => <Skeleton key={id} className="h-64 rounded-xl" />)
                : (ads.data ?? []).map((row) => (
                    <AdsIntegrationCard key={row.provider} row={row} canConfigure={canConfigureAds} />
                  ))}
            </div>
          )}
          {!canConfigureAds && <p className="mt-3 text-xs text-fg-subtle">{t('integrations.viewOnly')}</p>}
        </SettingsCard>
      )}
    </div>
  );
}

function ServiceCard({ row, canEdit }: { row: IntegrationSettings; canEdit: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const fields = integrationFields[row.id];
  // Secrets start empty: the saved one is only ever shown masked, as the placeholder.
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((x) => [x.key, x.secret ? '' : (row.fields[x.key] ?? '')]))
  );
  const save = useCommand(insightsRepository.saveIntegration);
  const test = useCommand(insightsRepository.testIntegration);
  const changed = fields.some(
    (x) => !x.readOnly && (x.secret ? draft[x.key] !== '' : draft[x.key] !== (row.fields[x.key] ?? ''))
  );
  const when = (iso?: string) => (iso ? `${f.date(iso)} ${f.time(iso)}` : t('integrations.never'));
  const label = (field: IntegrationField) => t(`settings.integrations.field.${field.key}`);
  const inputId = (field: IntegrationField) => `int-${row.id}-${field.key}`;
  const noEdit = canEdit ? undefined : t('settings.readOnly.editors');

  return (
    <SettingsCard
      title={t(`settings.integrations.${row.id}.title`)}
      description={t(`settings.integrations.${row.id}.description`)}
      actions={
        <Badge tone={tone[row.status]} dot>
          {t(`settings.integrations.status.${row.status}`)}
        </Badge>
      }
    >
      <form
        className="space-y-4"
        aria-label={t(`settings.integrations.${row.id}.title`)}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(
            { id: row.id, fields: draft },
            {
              onSuccess: () => toast.success(t('settings.integrations.saved')),
              onError: (error) => toast.error(errorText(t, error))
            }
          );
        }}
      >
        {row.status === 'error' && row.error && (
          <p role="alert" className="text-xs text-danger">
            {t(row.error)}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((field) =>
            field.confirm ? (
              <label key={field.key} className="flex items-start gap-2 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4"
                  disabled={!canEdit}
                  checked={draft[field.key] === 'yes'}
                  onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.checked ? 'yes' : '' }))}
                />
                {label(field)}
              </label>
            ) : (
              <Field
                key={field.key}
                label={label(field)}
                htmlFor={inputId(field)}
                required={field.required}
                hint={
                  field.secret
                    ? isMasked(row.fields[field.key])
                      ? t('settings.integrations.secretSaved', { mask: row.fields[field.key] })
                      : t('settings.integrations.secretHint')
                    : field.readOnly
                      ? t('settings.integrations.webhookHint')
                      : undefined
                }
              >
                {field.options ? (
                  <Select
                    id={inputId(field)}
                    disabled={!canEdit}
                    value={draft[field.key]}
                    onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.value }))}
                  >
                    <option value="">{t('common.choose')}</option>
                    {field.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    id={inputId(field)}
                    dir="ltr"
                    type={field.secret ? 'password' : 'text'}
                    autoComplete={field.secret ? 'new-password' : 'off'}
                    readOnly={field.readOnly}
                    disabled={!canEdit && !field.readOnly}
                    placeholder={
                      field.secret ? (row.fields[field.key] ?? '') : t(`settings.integrations.placeholder.${field.key}`)
                    }
                    value={field.readOnly ? (row.fields[field.key] ?? '') : draft[field.key]}
                    onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.value }))}
                  />
                )}
              </Field>
            )
          )}
        </div>
        <p className="text-xs text-fg-muted">{t(`settings.integrations.${row.id}.note`)}</p>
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
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={noEdit ?? (changed ? undefined : t('settings.noChanges'))}
          >
            {t('common.save')}
          </Button>
          <Button
            type="button"
            size="sm"
            icon={<PlugZapIcon />}
            loading={test.isPending}
            disabledReason={noEdit ?? (changed ? t('settings.integrations.saveFirst') : undefined)}
            onClick={() =>
              test.mutate(
                { id: row.id },
                {
                  onSuccess: (result) =>
                    result.status === 'connected'
                      ? toast.success(t('settings.integrations.testOk'))
                      : result.status === 'unverified'
                        ? toast.info(t('settings.integrations.testUnverified'))
                        : toast.error(t(result.error ?? 'common.errorTitle')),
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('integrations.test')}
          </Button>
        </div>
      </form>
    </SettingsCard>
  );
}
