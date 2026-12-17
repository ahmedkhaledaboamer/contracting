import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { Field, Input } from '../../../components/ui/Input';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { securityRepository, twoFactorKeys, type TwoFactorSetup } from '../repository';
import { RecoveryCodesPanel, TwoFactorSetupForm } from './TwoFactorSetup';

/** The signed-in user's own 2FA: set it up, or turn it off (not allowed for sensitive roles). */
export function TwoFactorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const status = useQuery({
    queryKey: [...twoFactorKeys.all, 'me'],
    queryFn: ({ signal }) => securityRepository.myTwoFactor(undefined, signal)
  });
  const start = useCommand(securityRepository.startTwoFactorSetup);
  const enable = useCommand(securityRepository.enableTwoFactor);
  const disable = useCommand(securityRepository.disableTwoFactor);
  const me = status.data;

  return (
    <Dialog open={open} onClose={onClose} title={t('security.2fa.title')} description={t('security.2fa.notice')}>
      {recoveryCodes ? (
        <RecoveryCodesPanel codes={recoveryCodes} onDone={onClose} />
      ) : !me ? (
        <p className="text-sm text-fg-muted">{t('security.2fa.loading')}</p>
      ) : me.enrolled ? (
        <div className="space-y-4">
          <p className="rounded-lg bg-success-soft p-3 text-sm text-success">{t('security.2fa.enabled')}</p>
          <p className="text-sm text-fg-muted">{t('security.2fa.codesLeft', { value: me.recoveryCodesLeft })}</p>
          {me.required ? (
            <p className="rounded-lg bg-info-soft p-3 text-sm text-info">{t('security.2fa.mandatory')}</p>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                disable.mutate(
                  { code: code.trim() },
                  {
                    onSuccess: () => {
                      toast.success(t('security.2fa.disabled'));
                      onClose();
                    },
                    onError: (error) => toast.error(errorText(t, error))
                  }
                );
              }}
            >
              <Field label={t('security.2fa.code')} htmlFor="disable-2fa-code">
                <Input
                  id="disable-2fa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </Field>
              <Button type="submit" variant="danger" loading={disable.isPending} disabled={!code.trim()}>
                {t('security.2fa.disable')}
              </Button>
            </form>
          )}
        </div>
      ) : setup ? (
        <TwoFactorSetupForm
          secret={setup.secret}
          uri={setup.otpauthUri}
          submitting={enable.isPending}
          onSubmit={(value) =>
            enable.mutate(
              { code: value },
              {
                onSuccess: (result) => setRecoveryCodes(result.recoveryCodes),
                onError: () => toast.error(t('security.2fa.invalid'))
              }
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">{t('security.2fa.off')}</p>
          <Button
            variant="primary"
            className="w-full"
            loading={start.isPending}
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: setSetup,
                onError: (error) => toast.error(errorText(t, error))
              })
            }
          >
            {t('security.2fa.start')}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
