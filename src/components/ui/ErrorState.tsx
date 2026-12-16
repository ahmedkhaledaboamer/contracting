import { useTranslation } from 'react-i18next';
import { RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from './Button';

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
        <TriangleAlertIcon className="size-5" />
      </div>
      <h3 className="text-sm font-semibold text-fg">{t('common.errorTitle')}</h3>
      <p className="mt-1 max-w-sm text-sm text-fg-muted">{message ?? t('common.errorBody')}</p>
      {onRetry && (
        <Button className="mt-5" size="sm" onClick={onRetry} icon={<RefreshCwIcon />}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}
