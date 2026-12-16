import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { getRole } from '../../../lib/permissions';
import { mayCall } from '../../../lib/accessPolicy';
import { securityRepository, twoFactorKeys, type TwoFactorUserRow } from '../repository';
import { SENSITIVE_TWO_FACTOR_ROLES } from '../twoFactorPolicy';

/**
 * Settings › Security: who is enrolled in 2FA (System Administrator, CEO and GM), and resetting a user's 2FA
 * (System Administrator only, audit-logged).
 */
export function TwoFactorAdminPanel() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const [resetting, setResetting] = useState<TwoFactorUserRow | null>(null);
  const canView = mayCall(role, 'security', 'listTwoFactorUsers', true);
  const canReset = mayCall(role, 'security', 'resetTwoFactor', false);
  const users = useQuery({
    queryKey: [...twoFactorKeys.all, 'users'],
    queryFn: ({ signal }) => securityRepository.listTwoFactorUsers(undefined, signal),
    enabled: canView
  });
  const reset = useCommand(securityRepository.resetTwoFactor);
  if (!canView) return <p className="text-sm text-danger">{t('common.forbiddenAction')}</p>;
  const cell = 'h-9 whitespace-nowrap border-b border-line px-3';
  const head =
    'h-9 whitespace-nowrap border-b border-line bg-surface-2/60 px-3 text-start text-xs font-medium text-fg-subtle';

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-info-soft p-3 text-sm text-info">
        <p className="font-medium">{t('security.admin.policyTitle')}</p>
        <p className="mt-1">
          {t('security.admin.policy', {
            roles: SENSITIVE_TWO_FACTOR_ROLES.map((id) => f.l(getRole(id).label)).join(t('security.admin.separator'))
          })}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={head}>{t('security.admin.user')}</th>
              <th className={head}>{t('security.admin.role')}</th>
              <th className={head}>{t('security.admin.status')}</th>
              <th className={head}>{t('security.admin.enrolledAt')}</th>
              <th className={head}>{t('security.admin.codesLeft')}</th>
              <th className={head}>
                <span className="sr-only">{t('security.admin.reset')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(users.data ?? []).map((row) => (
              <tr key={row.userId}>
                <td className={cell}>{f.l(employeeById(row.userId)?.name) || row.userId}</td>
                <td className={cell}>
                  <span className="flex items-center gap-2">
                    {f.l(getRole(row.role).label)}
                    {row.required && <Badge tone="warning">{t('security.admin.required')}</Badge>}
                  </span>
                </td>
                <td className={cell}>
                  <Badge tone={row.enrolled ? 'success' : row.required ? 'danger' : 'neutral'}>
                    {t(row.enrolled ? 'security.admin.enrolled' : 'security.admin.notEnrolled')}
                  </Badge>
                </td>
                <td className={cell}>{row.enrolledAt ? f.date(row.enrolledAt) : '—'}</td>
                <td className={cell}>{row.enrolled ? f.number(row.recoveryCodesLeft) : '—'}</td>
                <td className={`${cell} text-end`}>
                  <Button
                    size="sm"
                    variant="danger"
                    disabledReason={
                      !canReset
                        ? t('settings.readOnly.usersAdmin')
                        : row.enrolled
                          ? undefined
                          : t('security.admin.nothingToReset')
                    }
                    onClick={() => setResetting(row)}
                  >
                    {t('security.admin.reset')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {resetting && (
        <ConfirmDialog
          open
          onClose={() => setResetting(null)}
          title={t('security.admin.resetTitle')}
          description={t(resetting.required ? 'security.admin.resetRequired' : 'security.admin.resetOptional', {
            name: f.l(employeeById(resetting.userId)?.name) || resetting.userId
          })}
          confirmLabel={t('security.admin.reset')}
          tone="danger"
          onConfirm={() =>
            reset.mutate(
              { userId: resetting.userId },
              {
                onSuccess: () => {
                  toast.success(t('security.admin.resetDone'));
                  setResetting(null);
                },
                onError: (error) => toast.error(errorText(t, error))
              }
            )
          }
        />
      )}
    </div>
  );
}
