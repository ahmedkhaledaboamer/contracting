import { useState } from 'react';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useForm } from '@tanstack/react-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { EyeIcon, EyeOffIcon, LockIcon, MailIcon, MoonIcon, SunIcon, ZapIcon } from 'lucide-react';
import { AuthBackdrop, AuthCardHeader, AuthFooter, AuthHighlights } from '../components/AuthBrandPanel';
import { Button } from '../../../components/ui/Button';
import { Field, Input } from '../../../components/ui/Input';
import { useAppDispatch, useAppSelector } from '../../../store';
import { setTheme, toggleLanguage } from '../../../store/uiSlice';
import { authRepository, type AuthSession, type TwoFactorEnrolmentChallenge } from '../repository';
import { RecoveryCodesPanel, TwoFactorSetupForm } from '../../security/components/TwoFactorSetup';
import { establishSession } from '../session';
import { isApiError } from '../../../lib/api';
import { apiConfig } from '../../../lib/api/config';
import { errorText } from '../../../lib/validation';
import { cn } from '../../../lib/cn';

type Values = Record<string, string>;
const emailSchema = z.string().trim().email('auth.errors.email');
const passwordSchema = z
  .string()
  .min(8, 'auth.errors.passwordRule')
  .regex(/[A-Z]/, 'auth.errors.passwordRule')
  .regex(/[a-z]/, 'auth.errors.passwordRule')
  .regex(/\d/, 'auth.errors.passwordRule');

function validate(schema: z.ZodType, value: Values) {
  const result = schema.safeParse(value);
  if (result.success) return undefined;
  return { fields: Object.fromEntries(result.error.issues.map((issue) => [String(issue.path[0]), issue.message])) };
}

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const theme = useAppSelector((state) => state.ui.theme);
  const onBrand = 'text-white/85 hover:bg-white/10 hover:text-white auth-on-brand';
  return (
    <div className="auth-brand relative isolate flex h-dvh flex-col overflow-hidden px-4 py-3 text-white sm:px-6 sm:py-4 short:py-2">
      <AuthBackdrop />
      <div className="flex shrink-0 justify-end gap-1">
        <Button variant="ghost" size="sm" className={onBrand} onClick={() => dispatch(toggleLanguage())}>
          {t('language.switch')}
        </Button>
        <Button
          variant="ghost"
          size="iconSm"
          className={onBrand}
          aria-label={t('theme.toggle')}
          onClick={() => dispatch(setTheme(theme === 'dark' ? 'light' : 'dark'))}
          icon={theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        />
      </div>
      <main className="auth-enter mx-auto flex min-h-0 w-full max-w-[440px] flex-1 flex-col justify-center py-3">
        <section className="flex max-h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-elevated text-fg shadow-[0_30px_80px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/10 [color-scheme:light] dark:[color-scheme:dark]">
          <AuthCardHeader />
          {/* Fits every supported screen; the scroll inside the card is only a fallback for very tall steps. */}
          <div className="min-h-0 overflow-y-auto px-6 pb-7 pt-6 sm:px-8 short:pb-5 short:pt-4">
            <h1 className="text-2xl font-semibold tracking-tight short:text-xl">{title}</h1>
            <p className="mt-1.5 text-sm text-fg-muted short:mt-1">{subtitle}</p>
            <div className="mt-6 short:mt-4">{children}</div>
          </div>
        </section>
        <AuthHighlights />
      </main>
      <AuthFooter />
    </div>
  );
}

/** Taller inputs and a bolder purple button, with a soft glow, for the sign-in pages. */
const authInput = 'h-11 text-[15px] shadow-none short:h-10';
const authForm = 'space-y-4 short:space-y-3';
const authSubmit =
  'h-11 w-full text-[15px] font-semibold short:h-10 shadow-[0_8px_20px_-8px_rgb(126_34_206/0.7)] hover:shadow-[0_10px_24px_-8px_rgb(126_34_206/0.85)] active:shadow-none';

function FormError({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
      {error}
    </p>
  ) : null;
}

function messageFor(t: (key: string) => string, error: unknown) {
  if (isApiError(error) && error.message === 'auth.errors.deactivated') return t('auth.errors.deactivated');
  if (isApiError(error) && error.message === 'auth.errors.locked') return t('auth.errors.locked');
  if (isApiError(error) && (error.status === 401 || error.status === 429)) return t(`auth.errors.${error.status}`);
  return t('auth.errors.generic');
}

/** A wrong code, an expired or used-up challenge (sign in again), or anything else. */
function twoFactorMessage(t: (key: string) => string, error: unknown) {
  if (isApiError(error) && error.status === 401)
    return t(/code/i.test(error.message) ? 'security.2fa.invalid' : 'auth.twoFactor.expired');
  return messageFor(t, error);
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const search = useSearch({ from: '/login' });
  const [serverError, setServerError] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [enteringDemo, setEnteringDemo] = useState(false);
  const [enrolment, setEnrolment] = useState<TwoFactorEnrolmentChallenge | null>(null);
  const [issued, setIssued] = useState<{ session?: AuthSession; resetToken?: string; recoveryCodes: string[] } | null>(
    null
  );
  const enter = async (session: AuthSession) => {
    establishSession(session);
    await navigate({ to: search.redirect || '/' });
  };
  /**
   * Demo build only (mock API): one click signs in as the CEO, who sees every department, with no password or 2FA.
   * It uses the same mock endpoint as "Preview as role" in the user menu; a real backend has no such endpoint.
   */
  const enterDemo = () => {
    setServerError('');
    setEnteringDemo(true);
    void authRepository
      .demoSwitch({ role: 'ceo' })
      .then(enter)
      .catch((error) => setServerError(messageFor(t, error)))
      .finally(() => setEnteringDemo(false));
  };
  const schema = z.object({ email: emailSchema, password: z.string().min(1, 'auth.errors.passwordRequired') });
  const form = useForm({
    defaultValues: { email: '', password: '' },
    validators: { onChange: ({ value }) => validate(schema, value), onSubmit: ({ value }) => validate(schema, value) },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        const session = await authRepository.login(value);
        if ('requiresEnrolment' in session) {
          setEnrolment(session);
          return;
        }
        if ('requiresTwoFactor' in session) {
          setChallengeId(session.challengeId);
          return;
        }
        await enter(session);
      } catch (error) {
        if (isApiError(error) && error.fieldErrors)
          Object.entries(error.fieldErrors).forEach(([name, message]) =>
            form.setFieldMeta(name as 'email' | 'password', (meta) => ({
              ...meta,
              isTouched: true,
              errorMap: { ...meta.errorMap, onServer: message }
            }))
          );
        else setServerError(messageFor(t, error));
      }
    }
  });
  if (issued)
    return (
      <AuthLayout title={t('auth.enrol.codesTitle')} subtitle={t('auth.enrol.codesSubtitle')}>
        <RecoveryCodesPanel
          codes={issued.recoveryCodes}
          onDone={() =>
            // S-14: after the codes, an expired password is changed before the session starts.
            void (issued.session
              ? enter(issued.session)
              : navigate({ to: '/reset-password/$token', params: { token: issued.resetToken ?? '' } }))
          }
        />
      </AuthLayout>
    );
  if (enrolment)
    return (
      <AuthLayout title={t('auth.enrol.title')} subtitle={t('auth.enrol.subtitle')}>
        {apiConfig.useMocks && <p className="mb-3 text-xs text-fg-subtle">{t('auth.twoFactor.demoCode')}</p>}
        <TwoFactorSetupForm
          secret={enrolment.secret}
          uri={enrolment.otpauthUri}
          submitting={verifying}
          error={serverError || undefined}
          onSubmit={(code) => {
            setServerError('');
            setVerifying(true);
            void authRepository
              .enrolTwoFactor({ challengeId: enrolment.challengeId, code })
              .then(setIssued)
              .catch((error) => setServerError(twoFactorMessage(t, error)))
              .finally(() => setVerifying(false));
          }}
        />
      </AuthLayout>
    );
  return (
    <AuthLayout title={t('auth.login.title')} subtitle={t('auth.login.subtitle')}>
      {challengeId ? (
        <form
          className={authForm}
          onSubmit={(event) => {
            event.preventDefault();
            setServerError('');
            setVerifying(true);
            void authRepository
              .verifyTwoFactor({ challengeId, code: verificationCode })
              .then((result) =>
                'passwordExpired' in result
                  ? navigate({ to: '/reset-password/$token', params: { token: result.resetToken } })
                  : enter(result)
              )
              .catch((error) => setServerError(twoFactorMessage(t, error)))
              .finally(() => setVerifying(false));
          }}
        >
          <p className="rounded-lg bg-info-soft p-3 text-sm text-info">{t('auth.twoFactor.prompt')}</p>
          {/* Demo build only: the mock API accepts this code for every demo account. */}
          {apiConfig.useMocks && <p className="text-xs text-fg-subtle">{t('auth.twoFactor.demoCode')}</p>}
          <Field label={t('auth.twoFactor.code')} htmlFor="login-2fa" required>
            <Input
              id="login-2fa"
              inputMode="numeric"
              autoComplete="one-time-code"
              className={authInput}
              value={verificationCode}
              onChange={(event) => setVerificationCode(event.target.value)}
            />
          </Field>
          <FormError error={serverError} />
          <Button
            type="submit"
            variant="primary"
            className={authSubmit}
            loading={verifying}
            disabled={!verificationCode.trim()}
          >
            {t('auth.twoFactor.verify')}
          </Button>
        </form>
      ) : (
        <form
          className={authForm}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="email">
            {(field) => (
              <Field
                label={t('auth.email')}
                htmlFor="login-email"
                error={field.state.meta.isTouched ? t(String(field.state.meta.errors[0] ?? '')) : undefined}
                required
              >
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  icon={<MailIcon />}
                  className={authInput}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="password">
            {(field) => (
              <Field
                label={t('auth.password')}
                htmlFor="login-password"
                error={field.state.meta.isTouched ? t(String(field.state.meta.errors[0] ?? '')) : undefined}
                required
              >
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    icon={<LockIcon />}
                    className={cn(authInput, 'pe-11')}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={t('auth.login.reveal')}
                    aria-pressed={showPassword}
                    aria-controls="login-password"
                    onClick={() => setShowPassword((shown) => !shown)}
                    className="absolute end-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg [&_svg]:size-4"
                  >
                    {showPassword ? <EyeOffIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
                  </button>
                </div>
              </Field>
            )}
          </form.Field>
          <div className="-mt-1 flex justify-end">
            <Link
              to="/forgot-password"
              className="rounded text-sm font-medium text-accent underline-offset-4 hover:underline"
            >
              {t('auth.login.forgot')}
            </Link>
          </div>
          <FormError error={serverError} />
          <Button type="submit" variant="primary" className={authSubmit} loading={form.state.isSubmitting}>
            {t('auth.login.submit')}
          </Button>
          {apiConfig.useMocks && (
            <div className="space-y-2">
              <div className="flex items-center gap-3 text-xs text-fg-subtle">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                {t('auth.login.or')}
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </div>
              <Button
                variant="soft"
                className={cn(authInput, 'w-full font-semibold')}
                icon={<ZapIcon aria-hidden="true" />}
                loading={enteringDemo}
                disabled={form.state.isSubmitting}
                onClick={enterDemo}
              >
                {t('auth.login.demo')}
              </Button>
              <p className="text-center text-xs text-fg-subtle short:hidden">{t('auth.login.demoHint')}</p>
            </div>
          )}
          <p className="pt-1 text-center text-xs text-fg-subtle short:hidden">{t('auth.login.help')}</p>
        </form>
      )}
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState('');
  const schema = z.object({ email: emailSchema });
  const form = useForm({
    defaultValues: { email: '' },
    validators: { onSubmit: ({ value }) => validate(schema, value) },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await authRepository.forgotPassword(value);
        setDone(true);
      } catch (error) {
        if (isApiError(error) && error.fieldErrors?.email)
          form.setFieldMeta('email', (meta) => ({
            ...meta,
            isTouched: true,
            errorMap: { ...meta.errorMap, onServer: error.fieldErrors?.email }
          }));
        else setServerError(messageFor(t, error));
      }
    }
  });
  return (
    <AuthLayout title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')}>
      {done ? (
        <p role="status" className="rounded-lg bg-success/10 p-3 text-sm text-success">
          {t('auth.forgot.sent')}
        </p>
      ) : (
        <form
          className={authForm}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="email">
            {(field) => (
              <Field
                label={t('auth.email')}
                htmlFor="forgot-email"
                error={field.state.meta.isTouched ? t(String(field.state.meta.errors[0] ?? '')) : undefined}
                required
              >
                <Input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  icon={<MailIcon />}
                  className={authInput}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <FormError error={serverError} />
          <Button type="submit" variant="primary" className={authSubmit} loading={form.state.isSubmitting}>
            {t('auth.forgot.submit')}
          </Button>
        </form>
      )}
      <Link
        to="/login"
        className="mt-5 block text-center text-sm font-medium text-accent underline-offset-4 hover:underline"
      >
        {t('auth.backToLogin')}
      </Link>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const token = useParams({ from: '/reset-password/$token', select: (params) => params.token });
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState('');
  const schema = z
    .object({ password: passwordSchema, confirm: z.string() })
    .refine((value) => value.password === value.confirm, { path: ['confirm'], message: 'auth.errors.passwordMatch' });
  const form = useForm({
    defaultValues: { password: '', confirm: '' },
    validators: { onChange: ({ value }) => validate(schema, value), onSubmit: ({ value }) => validate(schema, value) },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await authRepository.resetPassword({ token, password: value.password });
        setDone(true);
      } catch (error) {
        if (isApiError(error) && error.fieldErrors?.password)
          form.setFieldMeta('password', (meta) => ({
            ...meta,
            isTouched: true,
            errorMap: { ...meta.errorMap, onServer: error.fieldErrors?.password }
          }));
        else if (isApiError(error) && error.fieldErrors?.token) setServerError(t(error.fieldErrors.token));
        else setServerError(messageFor(t, error));
      }
    }
  });
  return (
    <AuthLayout title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      {done ? (
        <>
          <p role="status" className="rounded-lg bg-success/10 p-3 text-sm text-success">
            {t('auth.reset.done')}
          </p>
          <Link
            to="/login"
            className="mt-5 block text-center text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            {t('auth.backToLogin')}
          </Link>
        </>
      ) : (
        <form
          className={authForm}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          {(['password', 'confirm'] as const).map((name) => (
            <form.Field key={name} name={name}>
              {(field) => (
                <Field
                  label={t(`auth.${name}`)}
                  htmlFor={`reset-${name}`}
                  hint={name === 'password' ? t('auth.passwordHint') : undefined}
                  error={field.state.meta.isTouched ? errorText(t, field.state.meta.errors[0]) || undefined : undefined}
                  required
                >
                  <Input
                    id={`reset-${name}`}
                    type="password"
                    autoComplete="new-password"
                    icon={<LockIcon />}
                    className={authInput}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
          ))}
          <FormError error={serverError} />
          <Button type="submit" variant="primary" className={authSubmit} loading={form.state.isSubmitting}>
            {t('auth.reset.submit')}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
