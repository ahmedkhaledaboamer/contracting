import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DatabaseBackupIcon, LockKeyholeIcon, LogOutIcon, SaveIcon, ShieldCheckIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Field, Select } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { ActiveSession, SecuritySettings } from '../../../data/systemSettings';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText as apiErrorText } from '../../../lib/api/errorText';
import { backupKeys, sessionKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/validation';
import { insightsRepository } from '../../insights/repository';
import { TwoFactorAdminPanel } from '../../security/components/TwoFactorAdminPanel';
import { BreakGlassPanel } from '../../security/components/BreakGlassPanel';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { securitySettingsSchema } from '../rules';
import { useSecuritySettings } from '../useIdleSignOut';

type NumberKey =
  | 'sessionTimeoutMinutes'
  | 'reauthMinutes'
  | 'passwordMinLength'
  | 'passwordExpiryDays'
  | 'lockoutAttempts'
  | 'lockoutMinutes';

/** Settings › Security: two-factor, sessions, password policy and backups. */
export default function SecuritySection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const settings = useSecuritySettings();
  const canEdit = mayCall(role, 'insights', 'setSecuritySettings', false);
  return (
    <div className="space-y-6">
      {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
      <SettingsCard title={t('security.2fa.title')} description={t('settings.security.twoFactorHint')}>
        <TwoFactorAdminPanel />
      </SettingsCard>
      {mayCall(role, 'security', 'listBreakGlass', true) && (
        <SettingsCard title={t('security.breakGlass.title')} description={t('settings.security.breakGlassHint')}>
          <BreakGlassPanel />
        </SettingsCard>
      )}
      {settings.data ? (
        <PolicyCards key={JSON.stringify(settings.data)} settings={settings.data} canEdit={canEdit} />
      ) : (
        <Skeleton className="h-64 w-full rounded-2xl" />
      )}
      <SessionsCard />
      <BackupsCard canRun={mayCall(role, 'insights', 'runBackup', false)} frequency={settings.data?.backupFrequency} />
    </div>
  );
}

/** The session timeout and the password policy: number fields saved with one PATCH each. */
function PolicyCards({ settings, canEdit }: { settings: SecuritySettings; canEdit: boolean }) {
  const { t } = useTranslation();
  const save = useCommand(insightsRepository.setSecuritySettings);
  const [values, setValues] = useState<Omit<SecuritySettings, NumberKey> & Record<NumberKey, string>>(() => ({
    ...settings,
    sessionTimeoutMinutes: String(settings.sessionTimeoutMinutes),
    reauthMinutes: String(settings.reauthMinutes),
    passwordMinLength: String(settings.passwordMinLength),
    passwordExpiryDays: String(settings.passwordExpiryDays),
    lockoutAttempts: String(settings.lockoutAttempts),
    lockoutMinutes: String(settings.lockoutMinutes)
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (keys: (keyof SecuritySettings)[]) => {
    const candidate = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        typeof value === 'string' && /^\d*$/.test(value) ? Number(value) : value
      ])
    );
    const parsed = securitySettingsSchema.safeParse(candidate);
    const found: Record<string, string> = {};
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => {
        const key = String(issue.path[0]);
        if (keys.includes(key as keyof SecuritySettings)) found[key] ??= issue.message;
      });
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    const patch = Object.fromEntries(keys.map((key) => [key, candidate[key]])) as Partial<SecuritySettings>;
    save.mutate(patch, {
      onSuccess: () => toast.success(t('settings.security.saved')),
      onError: (error) => toast.error(apiErrorText(t, error))
    });
  };

  const number = (key: NumberKey, label: string, hint?: string) => (
    <Field label={label} htmlFor={`sec-${key}`} hint={hint} error={errors[key] ? errorText(t, errors[key]) : undefined}>
      <QuantityInput
        id={`sec-${key}`}
        value={values[key]}
        disabled={!canEdit}
        invalid={Boolean(errors[key])}
        onChange={(value) => setValues((v) => ({ ...v, [key]: value }))}
      />
    </Field>
  );
  const check = (key: 'passwordRequireNumber' | 'passwordRequireSymbol', label: string) => (
    <label className="flex items-center gap-2.5 text-sm text-fg">
      <input
        type="checkbox"
        className="size-4 accent-[var(--color-accent)]"
        checked={values[key]}
        disabled={!canEdit}
        onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.checked }))}
      />
      {label}
    </label>
  );
  const saveButton = (keys: (keyof SecuritySettings)[]) =>
    canEdit && (
      <Button size="sm" variant="primary" icon={<SaveIcon />} loading={save.isPending} onClick={() => submit(keys)}>
        {t('common.save')}
      </Button>
    );

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <SettingsCard
        title={t('settings.security.sessions.policy')}
        description={t('settings.security.sessions.policyHint')}
        actions={saveButton(['sessionTimeoutMinutes', 'reauthMinutes'])}
      >
        <div className="grid gap-4">
          {number(
            'sessionTimeoutMinutes',
            t('settings.security.sessions.timeout'),
            t('settings.security.sessions.timeoutHint')
          )}
          {number('reauthMinutes', t('settings.security.sessions.reauth'), t('settings.security.sessions.reauthHint'))}
        </div>
      </SettingsCard>
      <SettingsCard
        title={t('settings.security.pw.title')}
        description={t('settings.security.pw.hint')}
        actions={saveButton([
          'passwordMinLength',
          'passwordRequireNumber',
          'passwordRequireSymbol',
          'passwordExpiryDays',
          'lockoutAttempts',
          'lockoutMinutes'
        ])}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {number('passwordMinLength', t('settings.security.pw.minLength'))}
          {number('passwordExpiryDays', t('settings.security.pw.expiry'), t('settings.security.pw.expiryHint'))}
          {number('lockoutAttempts', t('settings.security.pw.lockout'), t('settings.security.pw.lockoutHint'))}
          {number('lockoutMinutes', t('settings.security.pw.lockoutMinutes'))}
          <div className="space-y-2 sm:col-span-2">
            {check('passwordRequireNumber', t('settings.security.pw.requireNumber'))}
            {check('passwordRequireSymbol', t('settings.security.pw.requireSymbol'))}
            <p className="text-xs text-fg-subtle">{t('settings.security.pw.caseAlways')}</p>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}

function SessionsCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const canView = mayCall(role, 'insights', 'listSessions', true);
  const canEnd = mayCall(role, 'insights', 'endSession', false);
  const sessions = useQuery({
    queryKey: sessionKeys.list(),
    queryFn: ({ signal }) => insightsRepository.listSessions(undefined, signal),
    enabled: canView
  });
  const signOutOthers = useCommand(insightsRepository.signOutOtherSessions);
  const end = useCommand(insightsRepository.endSession);
  const [ending, setEnding] = useState<ActiveSession | null>(null);
  const [confirmOthers, setConfirmOthers] = useState(false);
  const cell = 'h-10 whitespace-nowrap border-b border-line px-3';
  const head =
    'h-9 whitespace-nowrap border-b border-line bg-surface-2/60 px-3 text-start text-xs font-medium text-fg-subtle';
  const name = (id: string) => f.l(employeeById(id)?.name) || id;

  return (
    <SettingsCard
      title={t('settings.security.sessions.title')}
      description={t('settings.security.sessions.hint')}
      actions={
        <Button size="sm" icon={<LogOutIcon />} onClick={() => setConfirmOthers(true)}>
          {t('settings.security.sessions.signOutOthers')}
        </Button>
      }
    >
      {!canView ? (
        <p className="text-sm text-fg-muted">{t('settings.readOnly.editors')}</p>
      ) : (
        <div className="-m-5 overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th className={head}>{t('settings.security.sessions.user')}</th>
                <th className={head}>{t('settings.security.sessions.device')}</th>
                <th className={head}>{t('settings.security.sessions.ip')}</th>
                <th className={head}>{t('settings.security.sessions.location')}</th>
                <th className={head}>{t('settings.security.sessions.lastActive')}</th>
                <th className={head}>
                  <span className="sr-only">{t('security.users.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(sessions.data ?? []).map((s) => (
                <tr key={s.id}>
                  <td className={cell}>
                    <span className="flex items-center gap-2">
                      {name(s.userId)}
                      {s.current && <Badge tone="success">{t('settings.security.sessions.current')}</Badge>}
                    </span>
                  </td>
                  <td className={cell} dir="ltr">
                    {s.device}
                  </td>
                  <td className={cn(cell, 'font-mono text-xs')} dir="ltr">
                    {s.ip}
                  </td>
                  <td className={cell}>{f.l(s.location)}</td>
                  <td className={cell}>{f.relative(s.lastActiveAt)}</td>
                  <td className={cn(cell, 'text-end')}>
                    {!s.current && (
                      <Button
                        size="xs"
                        variant="ghost"
                        disabledReason={canEnd ? undefined : t('settings.readOnly.editors')}
                        onClick={() => setEnding(s)}
                      >
                        {t('settings.security.sessions.end')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={confirmOthers}
        onClose={() => setConfirmOthers(false)}
        title={t('settings.security.sessions.signOutOthersTitle')}
        description={t('settings.security.sessions.signOutOthersBody')}
        confirmLabel={t('settings.security.sessions.signOutOthers')}
        tone="danger"
        onConfirm={() =>
          signOutOthers.mutate(undefined, {
            onSuccess: ({ ended }) => {
              toast.success(t('settings.security.sessions.signedOut', { n: f.number(ended) }));
              setConfirmOthers(false);
            },
            onError: (error) => toast.error(apiErrorText(t, error))
          })
        }
      />
      <ConfirmDialog
        open={ending !== null}
        onClose={() => setEnding(null)}
        title={t('settings.security.sessions.endTitle', { name: ending ? name(ending.userId) : '' })}
        description={t('settings.security.sessions.endBody', { device: ending?.device ?? '' })}
        confirmLabel={t('settings.security.sessions.end')}
        tone="danger"
        onConfirm={() =>
          ending &&
          end.mutate(
            { id: ending.id },
            {
              onSuccess: () => {
                toast.success(t('settings.security.sessions.ended'));
                setEnding(null);
              },
              onError: (error) => toast.error(apiErrorText(t, error))
            }
          )
        }
      />
    </SettingsCard>
  );
}

function BackupsCard({ canRun, frequency }: { canRun: boolean; frequency?: SecuritySettings['backupFrequency'] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const canView = mayCall(role, 'insights', 'listBackups', true);
  const canEdit = mayCall(role, 'insights', 'setSecuritySettings', false);
  const list = useQuery({
    queryKey: backupKeys.list(),
    queryFn: ({ signal }) => insightsRepository.listBackups(undefined, signal),
    enabled: canView
  });
  const run = useCommand(insightsRepository.runBackup);
  const setFrequency = useCommand(insightsRepository.setSecuritySettings);
  const backups = list.data ?? [];
  const last = backups[0];
  const tested = backups.find((b) => b.restoreTestedAt);

  return (
    <SettingsCard
      title={t('settings.security.backups.title')}
      description={t('settings.security.backups.hint')}
      actions={
        <Button
          size="sm"
          icon={<DatabaseBackupIcon />}
          loading={run.isPending}
          disabledReason={canRun ? undefined : t('settings.readOnly.editors')}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: () => toast.success(t('settings.security.backups.done')),
              onError: (error) => toast.error(apiErrorText(t, error))
            })
          }
        >
          {t('settings.security.backups.run')}
        </Button>
      }
    >
      {!canView ? (
        <p className="text-sm text-fg-muted">{t('settings.readOnly.editors')}</p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-fg-subtle">{t('settings.security.backups.last')}</p>
              <p className="mt-1 text-sm font-medium text-fg">
                {last ? `${f.date(last.at)} · ${f.time(last.at)}` : '—'}
              </p>
            </div>
            <Field label={t('settings.security.backups.frequency')} htmlFor="backup-frequency">
              <Select
                id="backup-frequency"
                value={frequency ?? 'daily'}
                disabled={!canEdit}
                onChange={(e) =>
                  setFrequency.mutate(
                    { backupFrequency: e.target.value as SecuritySettings['backupFrequency'] },
                    {
                      onSuccess: () => toast.success(t('settings.security.saved')),
                      onError: (error) => toast.error(apiErrorText(t, error))
                    }
                  )
                }
              >
                {(['hourly', 'daily', 'weekly'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`settings.security.backups.every.${v}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <div>
              <p className="text-xs text-fg-subtle">{t('settings.security.backups.status')}</p>
              <p className="mt-1 flex flex-wrap gap-1.5">
                <Badge tone="success" dot>
                  <LockKeyholeIcon className="size-3" />
                  {t('settings.security.backups.encrypted')}
                </Badge>
                {last?.offsite && (
                  <Badge
                    tone={last.offsite === 'copied' ? 'success' : last.offsite === 'failed' ? 'danger' : 'warning'}
                    dot
                  >
                    {t(`settings.security.backups.offsite.${last.offsite}`)}
                  </Badge>
                )}
                {tested?.restoreTestedAt && (
                  <Badge tone="success" dot>
                    <ShieldCheckIcon className="size-3" />
                    {t('settings.security.backups.restoreTested', { date: f.date(tested.restoreTestedAt) })}
                  </Badge>
                )}
              </p>
            </div>
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line text-[13px]">
            {backups.slice(0, 6).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span className="text-fg">{`${f.date(b.at)} · ${f.time(b.at)}`}</span>
                <span className="text-xs text-fg-subtle">
                  {b.kind === 'manual'
                    ? t('settings.security.backups.manualBy', { name: f.l(employeeById(b.by ?? '')?.name) || b.by })
                    : t('settings.security.backups.scheduled')}
                  {' · '}
                  {t('settings.security.backups.size', { n: f.number(b.sizeMb) })}
                  {b.files !== undefined && ` · ${t('settings.security.backups.files', { n: f.number(b.files) })}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsCard>
  );
}
