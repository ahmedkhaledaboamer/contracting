import { ToggleLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import type { FeatureId } from '../../../config/settingsDefaults';

/** In place of a screen whose feature Settings › Features has off: what it is and who can turn it on. */
export function FeatureOff({ id }: { id: FeatureId }) {
  const { t } = useTranslation();
  return (
    <Card>
      <EmptyState
        icon={ToggleLeftIcon}
        title={t('features.offTitle', { name: t(`settings.features.item.${id}.title`) })}
        description={t('features.off')}
      />
    </Card>
  );
}
