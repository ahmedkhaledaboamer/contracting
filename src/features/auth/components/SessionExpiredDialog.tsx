import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../../../store';
import { dismissSessionExpired } from '../../../store/authSlice';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { redirectToLogin } from '../session';

export function SessionExpiredDialog() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const open = useAppSelector((state) => state.auth.sessionExpired);
  const close = () => dispatch(dismissSessionExpired());
  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('auth.session.title')}
      description={t('auth.session.body')}
      footer={
        <Button
          variant="primary"
          onClick={() => {
            close();
            void redirectToLogin();
          }}
        >
          {t('auth.session.action')}
        </Button>
      }
    />
  );
}
