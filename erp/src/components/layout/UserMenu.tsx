import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BellRingIcon, ChevronDownIcon, HashIcon, LogOutIcon, UserIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { setDigits } from '../../store/uiSlice';
import { roles } from '../../lib/permissions';

import { usePermission } from '../../hooks/usePermission';
import { useFormat } from '../../lib/format';
import { Popover, MenuItem, MenuLabel, MenuSeparator } from '../ui/Popover';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { ActingMenu } from './ActingMenu';
import { useEmployeeById } from '../../hooks/useLookups';
import { authRepository } from '../../features/auth/repository';
import { establishSession, performLogout } from '../../features/auth/session';
import { router } from '../../lib/router';

const NotificationPrefsDialog = lazy(() =>
  import('../../features/insights/components/NotificationPrefsDialog').then((module) => ({
    default: module.NotificationPrefsDialog
  }))
);
const TwoFactorDialog = lazy(() =>
  import('../../features/security/components/TwoFactorDialog').then((module) => ({ default: module.TwoFactorDialog }))
);

export function UserMenu() {
  const [profileOpen, setProfileOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const digits = useAppSelector((s) => s.ui.digits);
  const { role, roleDef, user } = usePermission();
  const standsFor = useAppSelector((s) => s.auth.acting?.delegation?.grantorId);

  return (
    <>
      <Popover
        className="w-[300px]"
        trigger={({ toggle, open }) => (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={t('user.menu')}
            className="flex items-center gap-2 rounded-lg p-1 transition-colors hover:bg-surface-2 xl:pe-2"
          >
            <Avatar name={f.l(user.name)} seed={user.id} size="sm" />
            <span className="hidden text-start xl:block">
              <span className="block text-[13px] font-medium leading-4 text-fg">{f.l(user.name)}</span>
              <span className="block text-[11px] leading-4 text-fg-subtle">
                {standsFor ? t('user.onBehalfOf', { name: f.l(employeeById(standsFor)?.name) }) : f.l(roleDef.label)}
              </span>
            </span>
            <ChevronDownIcon className="hidden size-3.5 text-fg-subtle xl:block" />
          </button>
        )}
      >
        {(close) => (
          <>
            <div className="flex items-center gap-3 px-2 pb-2 pt-1.5">
              <Avatar name={f.l(user.name)} seed={user.id} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{f.l(user.name)}</p>
                <p className="truncate text-xs text-fg-subtle">{user.email}</p>
                <Badge tone="primary" className="mt-1">
                  {f.l(roleDef.label)} · {f.l(roleDef.scope)}
                </Badge>
              </div>
            </div>
            <MenuSeparator />
            <ActingMenu onDone={close} />
            {import.meta.env.VITE_USE_MOCKS === 'true' && (
              <>
                <MenuLabel>
                  {t('user.switchRole')}
                  <Badge tone="warning">{t('user.demo')}</Badge>
                </MenuLabel>
                <div className="max-h-64 overflow-y-auto">
                  {roles.map((r) => (
                    <MenuItem
                      key={r.id}
                      active={r.id === role}
                      hint={f.l(employeeById(r.userId)?.name).split(' ')[0]}
                      onClick={() => {
                        // Demo only: the mock API switches role directly, with no password or 2FA.
                        void authRepository
                          .demoSwitch({ role: r.id })
                          .then((session) => {
                            establishSession(session);
                            toast.success(t('user.roleSwitched', { role: f.l(r.label) }));
                            close();
                          })
                          .catch(() => toast.error(t('common.error')));
                      }}
                    >
                      {f.l(r.label)}
                    </MenuItem>
                  ))}
                </div>
                <MenuSeparator />
              </>
            )}
            <MenuItem
              icon={<HashIcon />}
              active={digits === 'arab'}
              onClick={() => dispatch(setDigits(digits === 'arab' ? 'latn' : 'arab'))}
            >
              {t('user.arabicDigits')}
            </MenuItem>
            <MenuItem
              icon={<UserIcon />}
              onClick={() => {
                setProfileOpen(true);
                close();
              }}
            >
              {t('user.profile')}
            </MenuItem>
            <MenuItem
              icon={<BellRingIcon />}
              onClick={() => {
                setPrefsOpen(true);
                close();
              }}
            >
              {t('notifications.prefs.menu')}
            </MenuItem>
            <MenuItem
              icon={<LogOutIcon />}
              onClick={() => {
                close();
                void performLogout().then(() => router.navigate({ to: '/login' }));
              }}
            >
              {t('user.signOut')}
            </MenuItem>
          </>
        )}
      </Popover>
      {prefsOpen && (
        <Suspense fallback={null}>
          <NotificationPrefsDialog open onClose={() => setPrefsOpen(false)} />
        </Suspense>
      )}
      {profileOpen && (
        <Suspense fallback={null}>
          <TwoFactorDialog open onClose={() => setProfileOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
