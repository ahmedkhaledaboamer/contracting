import { useTranslation } from 'react-i18next';
import { AuditLogTable } from '../../insights/components/AuditLogTable';
import { SettingsCard } from '../components/SettingsCard';

/** Settings › Audit log: the same log as the Audit log page, with filters by area and by user. */
export default function AuditSection() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SettingsCard title={t('settings.section.audit.title')} description={t('insights.audit.subtitle')} />
      <AuditLogTable />
    </div>
  );
}
