import { Toaster } from 'sonner';
import { useAppSelector } from '../../store';

export function AppToaster() {
  const theme = useAppSelector((s) => s.ui.theme);
  const language = useAppSelector((s) => s.ui.language);
  return (
    <Toaster
      theme={theme}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      position={language === 'ar' ? 'bottom-left' : 'bottom-right'}
      richColors
      closeButton
      toastOptions={{ style: { fontFamily: 'inherit' } }}
    />
  );
}
