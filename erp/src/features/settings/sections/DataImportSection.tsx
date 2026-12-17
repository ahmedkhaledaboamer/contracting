import { useTranslation } from 'react-i18next';
import { usePermission } from '../../../hooks/usePermission';
import { DataImportPanel } from '../../migration/components/DataImportPanel';
import { canImportLegacyData, importEntities } from '../../migration/contracts';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';

/** Settings › Data import: legacy records from CSV or Excel files (System Administrator only). */
export default function DataImportSection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const allowed = canImportLegacyData(role);
  return (
    <div className="space-y-6">
      {!allowed && <ReadOnlyNotice reason={t('settings.readOnly.dataImport')} />}
      <SettingsCard title={t('settings.section.dataImport.title')} description={t('settings.dataImport.intro')}>
        {allowed ? (
          <DataImportPanel />
        ) : (
          <ul className="list-disc space-y-1 ps-5 text-sm text-fg-muted">
            {importEntities.map((kind) => (
              <li key={kind}>{t(`migration.entities.${kind}`)}</li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </div>
  );
}
