import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '../../../components/ui/Badge';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { featureDecisions, featureIds, type FeatureId } from '../../../config/settingsDefaults';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { insightsRepository } from '../../insights/repository';
import { ActiveSwitch } from '../components/ActiveSwitch';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';

/**
 * Settings › Features: the features the approved requirements keep off until the client decides (one branch, no card
 * gateway, no SMS, no attendance devices, no maps…). Each stays built and comes back with its switch; turning one on
 * asks first, as it goes against an approved decision.
 */
export default function FeaturesSection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const { features } = useSettings();
  const canEdit = mayCall(role, 'insights', 'setFeatureToggles', false);
  const save = useCommand(insightsRepository.setFeatureToggles);
  const [confirming, setConfirming] = useState<FeatureId | null>(null);

  const apply = (id: FeatureId, on: boolean) =>
    save.mutate(
      { [id]: on },
      {
        onSuccess: () => toast.success(t(on ? 'settings.features.turnedOn' : 'settings.features.turnedOff')),
        onError: (e) => toast.error(errorText(t, e))
      }
    );

  return (
    <div className="space-y-6">
      {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
      <SettingsCard title={t('settings.features.title')} description={t('settings.features.description')}>
        <ul className="divide-y divide-line">
          {featureIds.map((id) => {
            const on = features[id] ?? false;
            return (
              <li key={id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-fg">{t(`settings.features.item.${id}.title`)}</span>
                    <Badge tone={on ? 'success' : 'neutral'} dot>
                      {t(on ? 'settings.features.on' : 'settings.features.off')}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-fg-muted">{t(`settings.features.item.${id}.hint`)}</p>
                  {featureDecisions[id].length > 0 && (
                    <p className="mt-1 text-xs text-fg-subtle">
                      {t('settings.features.decision', { refs: featureDecisions[id].join(' · ') })}
                    </p>
                  )}
                </div>
                <ActiveSwitch
                  checked={on}
                  label={t(`settings.features.item.${id}.title`)}
                  disabledReason={canEdit ? undefined : t('settings.readOnly.editors')}
                  onChange={(next) => (next ? setConfirming(id) : apply(id, false))}
                />
              </li>
            );
          })}
        </ul>
      </SettingsCard>
      <ConfirmDialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => {
          if (confirming) apply(confirming, true);
          setConfirming(null);
        }}
        title={
          confirming
            ? t('settings.features.confirm.title', { name: t(`settings.features.item.${confirming}.title`) })
            : ''
        }
        description={
          !confirming
            ? ''
            : featureDecisions[confirming].length > 0
              ? t('settings.features.confirm.body', { refs: featureDecisions[confirming].join(' · ') })
              : t('settings.features.confirm.bodyScope')
        }
        confirmLabel={t('settings.features.confirm.action')}
      />
    </div>
  );
}
