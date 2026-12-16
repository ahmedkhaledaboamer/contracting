import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { Field, Input } from '../../../components/ui/Input';
import { isApiError } from '../../../lib/api';
import { errorText } from '../../../lib/api/errorText';
import { authRepository } from '../repository';
import { finishReauth, isReauthOpen, onReauthChange } from '../reauth';

/**
 * SEC-04: the password prompt before a sensitive action. Opened by the API client when a call is refused for want
 * of a recent sign-in; on success the call goes through, on cancel it fails with that reason.
 */
export function ReauthDialog() {
  const { t } = useTranslation();
  const open = useSyncExternalStore(onReauthChange, isReauthOpen);
  return (
    <Dialog
      open={open}
      onClose={() => finishReauth(false)}
      title={t('auth.reauth.title')}
      description={t('auth.reauth.body')}
      size="sm"
    >
      {open && <ReauthForm />}
    </Dialog>
  );
}

interface Errors {
  password?: string;
  code?: string;
  form?: string;
}

function ReauthForm() {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  // Shown once the API says the account has an authenticator app.
  const [askCode, setAskCode] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const missing: Errors = {
      password: password ? undefined : 'validation.required',
      code: askCode && !code.trim() ? 'validation.required' : undefined
    };
    if (missing.password || missing.code) {
      setErrors(missing);
      return;
    }
    setBusy(true);
    try {
      await authRepository.reauthenticate({ password, ...(askCode ? { code: code.trim() } : {}) });
      finishReauth(true);
    } catch (error) {
      const fields = isApiError(error) ? (error.fieldErrors ?? {}) : {};
      if (fields.code === 'auth.reauth.codeRequired' && !askCode) {
        setAskCode(true);
        setErrors({});
      } else if (fields.password || fields.code) {
        setErrors({ password: fields.password, code: fields.code });
      } else {
        setErrors({ form: errorText(t, error) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
      <Field
        label={t('auth.password')}
        htmlFor="reauth-password"
        error={errors.password ? t(errors.password) : undefined}
        required
      >
        <Input
          id="reauth-password"
          type="password"
          autoComplete="current-password"
          value={password}
          invalid={Boolean(errors.password)}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      {askCode && (
        <Field
          label={t('auth.reauth.code')}
          htmlFor="reauth-code"
          hint={t('auth.reauth.codeHint')}
          error={errors.code ? t(errors.code) : undefined}
          required
        >
          <Input
            id="reauth-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            invalid={Boolean(errors.code)}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
      )}
      {errors.form && (
        <p role="alert" className="text-sm text-danger">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => finishReauth(false)}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant="primary" loading={busy}>
          {t('auth.reauth.submit')}
        </Button>
      </div>
    </form>
  );
}
