import { useTranslation } from 'react-i18next';
import { RecordDetails } from '../../../components/ui/RecordDetails';

/** Shown when `?open=` names a record this page does not have (deleted, or out of the role's scope). */
export function MissingRecord({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <RecordDetails open={open} onClose={onClose} title={t('records.details')} fields={[]} size="md">
      <p className="text-[13px] text-fg-muted">{t('records.notFound')}</p>
    </RecordDetails>
  );
}
