import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  CalendarClockIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  TriangleAlertIcon,
  UserCheckIcon,
  UserCogIcon,
  UserPlusIcon,
  UserRoundPlusIcon,
  UserXIcon,
  UsersIcon
} from 'lucide-react';
import { Avatar } from '../../../components/ui/Avatar';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { Tabs } from '../../../components/ui/Tabs';
import { departments } from '../../../config/departments';
import { useEmployeeById, useEmployeeList, useProfileOf } from '../../../hooks/useLookups';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useRecordLinks } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { userAccountKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { getRole, roles } from '../../../lib/permissions';
import type { ColumnDef } from '../../../lib/table';
import { rolesConflict } from '../../../lib/accessRules';
import { choice, choices, date } from '../../../lib/validation';
import type { DeptId, Employee, RoleId } from '../../../types/domain';
import { departmentManagerOf } from '../../hr/managers';
import { removesLastAdmin } from '../../security/accountRules';
import { securityRepository, type UserAccountRow } from '../../security/repository';
import { isSensitiveRole, SENSITIVE_TWO_FACTOR_ROLES } from '../../security/twoFactorPolicy';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { RolesMatrix } from '../components/RolesMatrix';
import { SettingsCard } from '../components/SettingsCard';

const extraRolesSchema = z.object({ roles: choices<RoleId>(0) });
const assignSchema = z.object({ employeeId: choice(), role: choice<RoleId>() });
/** ROL-02: the external auditor's period and the last day of the grant. */
const auditGrantSchema = z.object({ from: date(), to: date(), expiresOn: date() });

interface UserRow {
  id: string;
  account: UserAccountRow;
  employee?: Employee;
  name: string;
  email: string;
  phone: string;
  dept: DeptId | '';
  managerId?: string;
  /** Departments this user heads. */
  heads: DeptId[];
  status: 'active' | 'inactive';
}

type Tab = 'users' | 'roles';

/** Settings › Users & roles: who can sign in, with which role, and what each role sees. */
export default function UsersSection() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('users');
  return (
    <div className="space-y-6">
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'users', label: t('settings.users.tabUsers') },
          { id: 'roles', label: t('settings.users.tabRoles') }
        ]}
      />
      {tab === 'users' ? <UsersTab /> : <RolesMatrix />}
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'neutral',
  children
}: {
  label: string;
  value: string;
  sub: string;
  icon: typeof UsersIcon;
  tone?: 'neutral' | 'danger';
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border bg-elevated p-4',
        tone === 'danger' ? 'border-danger/40 bg-danger-soft/40' : 'border-line'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-fg-muted">{label}</p>
        <Icon className={cn('size-4', tone === 'danger' ? 'text-danger' : 'text-fg-subtle')} />
      </div>
      <p className={cn('mt-2 text-2xl font-semibold tabular-nums', tone === 'danger' ? 'text-danger' : 'text-fg')}>
        {value}
      </p>
      {children}
      <p className={cn('mt-1 text-xs', tone === 'danger' ? 'text-danger' : 'text-fg-subtle')}>{sub}</p>
    </div>
  );
}

function UsersTab() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employees = useEmployeeList();
  const employeeById = useEmployeeById();
  const profileOf = useProfileOf();
  const recordLinks = useRecordLinks();
  const k = useColumnKit<UserRow>();
  const canView = mayCall(role, 'security', 'listUserAccounts', true);
  const canManage = mayCall(role, 'security', 'assignRole', false);
  const canReset = mayCall(role, 'security', 'resetTwoFactor', false);
  const accounts = useQuery({
    queryKey: userAccountKeys.list(),
    queryFn: ({ signal }) => securityRepository.listUserAccounts(undefined, signal),
    enabled: canView
  });
  const assign = useCommand(securityRepository.assignRole);
  const setRoles = useCommand(securityRepository.setUserRoles);
  const [extraFor, setExtraFor] = useState<UserAccountRow | null>(null);
  const setActive = useCommand(securityRepository.setUserActive);
  const reset = useCommand(securityRepository.resetTwoFactor);
  const grant = useCommand(securityRepository.setAuditorGrant);
  const canGrant = mayCall(role, 'security', 'setAuditorGrant', false);
  const [granting, setGranting] = useState<UserAccountRow | null>(null);
  const [assigning, setAssigning] = useState<{ account?: UserAccountRow } | null>(null);
  const [toggling, setToggling] = useState<UserAccountRow | null>(null);
  const [resetting, setResetting] = useState<UserAccountRow | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => accounts.data ?? [], [accounts.data]);
  const rows = useMemo<UserRow[]>(
    () =>
      list.map((account) => {
        const employee = employeeById(account.employeeId);
        const dept = employee?.dept ?? '';
        return {
          id: account.employeeId,
          account,
          employee,
          name: f.l(employee?.name) || account.employeeId,
          email: employee?.email ?? '',
          phone: employee?.phone ?? '',
          dept,
          managerId: profileOf(account.employeeId)?.managerId,
          heads: departments
            .filter((d) => d.id === dept && departmentManagerOf(d.id) === account.employeeId)
            .map((d) => d.id),
          status: account.active ? 'active' : 'inactive'
        };
      }),
    [list, employeeById, profileOf, f]
  );

  const name = (id: string) => f.l(employeeById(id)?.name) || id;
  const active = list.filter((a) => a.active);
  const admins = active.filter((a) => a.role === 'systemAdmin').length;
  const withTwoFactor = active.filter((a) => a.twoFactor).length;
  const twoFactorShare = active.length ? Math.round((withTwoFactor / active.length) * 100) : 0;
  // Mandatory accounts not enrolled yet cannot reach the app: sign-in makes them set 2FA up first.
  const mustUse = active.filter((a) => isSensitiveRole(a.role));
  const mustUseEnrolled = mustUse.filter((a) => a.twoFactor).length;
  const manageReason = canManage ? undefined : t('settings.readOnly.usersAdmin');

  /** Why the current user cannot deactivate (or reactivate) this account, if they cannot. */
  const toggleBlocker = (a: UserAccountRow) =>
    manageReason ??
    (a.employeeId === user.id && a.active
      ? t('security.users.blocked.self')
      : a.active && removesLastAdmin(list, a.employeeId, { active: false })
        ? t('security.users.blocked.lastAdmin')
        : undefined);
  const roleBlocker = (a: UserAccountRow) =>
    manageReason ??
    (a.builtIn
      ? t('security.users.blocked.builtIn')
      : a.employeeId === user.id
        ? t('security.users.blocked.self')
        : undefined);
  /** The roles this person could also hold: none when every one checks theirs. */
  const extraOptions = (a: UserAccountRow) => roles.filter((r) => r.id !== a.role && !rolesConflict([a.role, r.id]));
  const extraBlocker = (a: UserAccountRow) =>
    manageReason ??
    (a.employeeId === user.id
      ? t('security.users.blocked.self')
      : extraOptions(a).length === 0
        ? t('security.users.noExtraRoles')
        : undefined);
  const resetBlocker = (a: UserAccountRow) =>
    canReset ? (a.twoFactor ? undefined : t('security.admin.nothingToReset')) : t('settings.readOnly.usersAdmin');

  const rowActions = (a: UserAccountRow) => (
    <>
      <Button
        size="iconSm"
        variant="ghost"
        aria-label={t('settings.users.changeRoleOf', { name: name(a.employeeId) })}
        disabledReason={roleBlocker(a)}
        onClick={() => setAssigning({ account: a })}
      >
        <UserCogIcon />
      </Button>
      <Button
        size="iconSm"
        variant="ghost"
        aria-label={t('settings.users.extraRolesOf', { name: name(a.employeeId) })}
        disabledReason={extraBlocker(a)}
        onClick={() => setExtraFor(a)}
      >
        <UserRoundPlusIcon />
      </Button>
      <Button
        size="iconSm"
        variant="ghost"
        aria-label={t('settings.users.resetOf', { name: name(a.employeeId) })}
        disabledReason={resetBlocker(a)}
        onClick={() => setResetting(a)}
      >
        <KeyRoundIcon />
      </Button>
      {a.role === 'externalAuditor' && (
        <Button
          size="iconSm"
          variant="ghost"
          aria-label={t('settings.users.auditGrantOf', { name: name(a.employeeId) })}
          disabledReason={
            canGrant ? (a.employeeId === user.id ? t('security.users.blocked.self') : undefined) : manageReason
          }
          onClick={() => setGranting(a)}
        >
          <CalendarClockIcon />
        </Button>
      )}
      <Button
        size="iconSm"
        variant="ghost"
        aria-label={t(a.active ? 'settings.users.deactivateOf' : 'settings.users.reactivateOf', {
          name: name(a.employeeId)
        })}
        disabledReason={toggleBlocker(a)}
        onClick={() => setToggling(a)}
      >
        {a.active ? <UserXIcon className="text-danger" /> : <UserCheckIcon />}
      </Button>
    </>
  );

  const deptLabel = (id: DeptId | '') => (id ? f.l(departments.find((d) => d.id === id)?.label) : '—');
  const columns = useMemo<ColumnDef<UserRow>[]>(
    () => [
      {
        id: 'user',
        accessorFn: (r) => `${r.name} ${r.email}`,
        sortFn: (a, b) => a.original.name.localeCompare(b.original.name),
        header: t('settings.users.col.user'),
        meta: { label: t('settings.users.col.user'), exportValue: (r) => `${r.name} <${r.email}>` },
        cell: ({ row }) => (
          <span className="flex items-center gap-2.5">
            <Avatar name={row.original.name} seed={row.original.id} size="md" />
            <span className="min-w-0">
              <span className="block font-medium text-fg">{row.original.name}</span>
              <span className="block text-xs text-fg-subtle" dir="ltr">
                {row.original.email}
              </span>
            </span>
          </span>
        )
      },
      {
        id: 'role',
        accessorFn: (r) => r.account.role,
        filterFn: 'equalsString',
        sortFn: (a, b) =>
          f.l(getRole(a.original.account.role).label).localeCompare(f.l(getRole(b.original.account.role).label)),
        header: t('settings.users.col.role'),
        meta: {
          label: t('settings.users.col.role'),
          exportValue: (r) =>
            [r.account.role, ...(r.account.extraRoles ?? [])].map((id) => f.l(getRole(id).label)).join(', ')
        },
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-1">
            <Badge tone={row.original.account.role === 'systemAdmin' ? 'violet' : 'primary'}>
              {f.l(getRole(row.original.account.role).label)}
            </Badge>
            {row.original.account.extraRoles?.map((id) => (
              <Badge key={id} tone="info">
                {f.l(getRole(id).label)}
              </Badge>
            ))}
            {row.original.account.role === 'externalAuditor' && (
              <Badge tone={row.original.account.auditGrant ? 'warning' : 'neutral'}>
                {row.original.account.auditGrant
                  ? t('settings.users.auditGrant', {
                      from: f.date(row.original.account.auditGrant.from),
                      to: f.date(row.original.account.auditGrant.to),
                      until: f.date(row.original.account.auditGrant.expiresOn)
                    })
                  : t('settings.users.noAuditGrant')}
              </Badge>
            )}
          </span>
        )
      },
      {
        id: 'dept',
        accessorFn: (r) => r.dept,
        filterFn: 'equalsString',
        header: t('settings.users.col.dept'),
        meta: { label: t('settings.users.col.dept'), exportValue: (r) => deptLabel(r.dept) },
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-fg-muted">{deptLabel(row.original.dept)}</span>
            {row.original.heads.map((d) => (
              <Badge key={d} tone="info">
                {t('settings.users.headOf', { dept: deptLabel(d) })}
              </Badge>
            ))}
          </span>
        )
      },
      {
        id: 'manager',
        accessorFn: (r) => (r.managerId ? name(r.managerId) : ''),
        header: t('settings.users.col.manager'),
        meta: { label: t('settings.users.col.manager') },
        cell: ({ row }) =>
          row.original.managerId ? (
            <span className="flex items-center gap-2">
              <Avatar name={name(row.original.managerId)} seed={row.original.managerId} size="xs" />
              <span className="text-fg-muted">{name(row.original.managerId)}</span>
            </span>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      {
        id: 'mobile',
        accessorFn: (r) => r.phone,
        header: t('settings.users.col.mobile'),
        meta: { label: t('settings.users.col.mobile') },
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums text-fg-muted" dir="ltr">
            {row.original.phone || '—'}
          </span>
        )
      },
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('settings.users.col.status'),
        meta: { label: t('settings.users.col.status'), exportValue: (r) => t(`settings.users.status.${r.status}`) },
        cell: ({ row }) => (
          <Badge tone={row.original.status === 'active' ? 'success' : 'neutral'} dot>
            {t(`settings.users.status.${row.original.status}`)}
          </Badge>
        )
      },
      {
        id: 'twoFactor',
        accessorFn: (r) => (r.account.twoFactor ? 'on' : 'off'),
        header: t('settings.users.col.twoFactor'),
        meta: {
          label: t('settings.users.col.twoFactor'),
          exportValue: (r) => t(r.account.twoFactor ? 'settings.users.on' : 'settings.users.off')
        },
        cell: ({ row }) =>
          row.original.account.twoFactor ? (
            <ShieldCheckIcon className="size-4 text-success" aria-label={t('settings.users.on')} />
          ) : (
            <ShieldOffIcon
              className={cn('size-4', isSensitiveRole(row.original.account.role) ? 'text-danger' : 'text-fg-subtle')}
              aria-label={t('settings.users.off')}
            />
          )
      },
      k.actions((r) => rowActions(r.account))
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the row actions read the latest dialogs state
    [t, f, k, list, canManage, canReset, user.id, employeeById]
  );

  if (!canView) return <ReadOnlyNotice reason={t('settings.readOnly.usersView')} />;

  const open = rows.find((r) => r.id === openId);
  const target = assigning?.account;

  return (
    <div className="space-y-6">
      <SettingsCard
        title={t('settings.section.users.title')}
        description={t('settings.users.intro')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<UserPlusIcon />}
            disabledReason={manageReason}
            onClick={() => setAssigning({})}
          >
            {t('settings.users.add')}
          </Button>
        }
      />
      {!canManage && <ReadOnlyNotice reason={t('settings.readOnly.usersAdmin')} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label={t('settings.users.kpi.active')}
          value={f.number(active.length)}
          sub={t('settings.users.kpi.activeSub', { n: f.number(list.length) })}
          icon={UsersIcon}
        />
        <Kpi
          label={t('settings.users.kpi.deactivated')}
          value={f.number(list.length - active.length)}
          sub={t('settings.users.kpi.deactivatedSub')}
          icon={UserXIcon}
        />
        <Kpi
          label={t('settings.users.kpi.admins')}
          value={f.number(admins)}
          sub={admins <= 1 ? t('settings.users.kpi.adminsWarn') : t('settings.users.kpi.adminsSub')}
          icon={admins <= 1 ? TriangleAlertIcon : ShieldCheckIcon}
          tone={admins <= 1 ? 'danger' : 'neutral'}
        />
        <Kpi
          label={t('settings.users.kpi.twoFactor')}
          value={f.percent(twoFactorShare)}
          sub={[
            t('settings.users.kpi.twoFactorSub', { n: f.number(withTwoFactor), total: f.number(active.length) }),
            t('settings.users.kpi.mandatoryEnrolled', { n: f.number(mustUseEnrolled), total: f.number(mustUse.length) })
          ].join(' · ')}
          icon={KeyRoundIcon}
        >
          <ProgressBar
            value={twoFactorShare}
            tone="success"
            className="mt-2"
            label={t('settings.users.kpi.twoFactor')}
          />
        </Kpi>
      </div>
      <p className="-mt-3 text-xs text-fg-subtle">
        {t('settings.users.kpi.mandatoryFirstSignIn', {
          roles: SENSITIVE_TWO_FACTOR_ROLES.map((id) => f.l(getRole(id).label)).join(t('security.admin.separator'))
        })}
      </p>

      <DataTable<UserRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={accounts.isLoading}
        isError={accounts.isError}
        onRetry={() => void accounts.refetch()}
        pageSize={20}
        exportName="users"
        exportTitle={t('settings.section.users.title')}
        searchPlaceholder={t('settings.users.search')}
        initialSorting={[{ id: 'user', desc: false }]}
        onRowClick={(r) => setOpenId(r.id)}
        filters={[
          {
            columnId: 'role',
            label: t('settings.users.col.role'),
            options: roles.map((r) => ({ value: r.id, label: f.l(r.label) }))
          },
          {
            columnId: 'dept',
            label: t('settings.users.col.dept'),
            options: departments.map((d) => ({ value: d.id, label: f.l(d.label) }))
          },
          {
            columnId: 'status',
            label: t('settings.users.col.status'),
            options: (['active', 'inactive'] as const).map((s) => ({
              value: s,
              label: t(`settings.users.status.${s}`)
            }))
          }
        ]}
        emptyState={<EmptyState icon={UsersIcon} title={t('settings.users.empty')} />}
      />

      {open && (
        <RecordDetails
          open
          size="md"
          onClose={() => setOpenId(null)}
          title={open.name}
          subtitle={
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{f.l(getRole(open.account.role).label)}</Badge>
              {open.account.extraRoles?.map((id) => (
                <Badge key={id} tone="info">
                  {f.l(getRole(id).label)}
                </Badge>
              ))}
              <Badge tone={open.status === 'active' ? 'success' : 'neutral'} dot>
                {t(`settings.users.status.${open.status}`)}
              </Badge>
              {open.account.builtIn && <Badge>{t('security.users.builtIn')}</Badge>}
            </span>
          }
          fields={[
            { label: t('settings.users.col.email'), value: <span dir="ltr">{open.email || '—'}</span> },
            { label: t('settings.users.col.mobile'), value: <span dir="ltr">{open.phone || '—'}</span> },
            { label: t('settings.users.col.dept'), value: deptLabel(open.dept) },
            { label: t('settings.users.col.manager'), value: open.managerId ? name(open.managerId) : '—' },
            { label: t('settings.users.col.title'), value: f.l(open.employee?.title) || '—' },
            { label: t('settings.users.col.scope'), value: f.l(getRole(open.account.role).scope) },
            {
              label: t('settings.users.col.twoFactor'),
              value: t(
                open.account.twoFactor
                  ? 'settings.users.on'
                  : isSensitiveRole(open.account.role)
                    ? 'settings.users.offRequired'
                    : 'settings.users.off'
              )
            },
            {
              label: t('security.users.updated'),
              value: open.account.updatedAt
                ? `${f.date(open.account.updatedAt)} · ${name(open.account.updatedBy ?? '')}`
                : '—'
            }
          ]}
          links={recordLinks([{ nav: 'employees', label: t('recSales.employee'), to: `/hr/employees/${open.id}` }])}
          actions={rowActions(open.account)}
        />
      )}

      <FormDialog
        key={assigning ? `assign-${target?.employeeId ?? 'new'}` : 'closed'}
        schema={assignSchema}
        serverError={assign.error}
        open={assigning !== null}
        onClose={() => setAssigning(null)}
        title={target ? t('security.users.changeRoleOf', { name: name(target.employeeId) }) : t('settings.users.add')}
        description={t('security.users.assignHint')}
        submitLabel={t('common.save')}
        busy={assign.isPending}
        initial={target ? { employeeId: target.employeeId, role: target.role } : undefined}
        fields={[
          {
            name: 'employeeId',
            label: t('security.users.employee'),
            type: 'select',
            required: true,
            full: true,
            options: (target ? employees.filter((e) => e.id === target.employeeId) : employees).map((e) => {
              const account = list.find((a) => a.employeeId === e.id);
              return {
                value: e.id,
                label: account ? `${f.l(e.name)} · ${f.l(getRole(account.role).label)}` : f.l(e.name),
                // A built-in demo account keeps its role, and nobody changes their own.
                disabled: !target && (account?.builtIn || e.id === user.id)
              };
            })
          },
          {
            name: 'role',
            label: t('security.admin.role'),
            type: 'select',
            required: true,
            full: true,
            options: roles.map((r) => ({ value: r.id, label: `${f.l(r.label)} · ${f.l(r.scope)}` }))
          }
        ]}
        onSubmit={(v) =>
          assign.mutate(v, {
            onSuccess: (account) => {
              // ROL-01: a sensitive role waits for the CEO or GM.
              if ('kind' in account) toast.success(t('security.changes.sent'));
              else
                toast.success(
                  t('security.users.assigned', {
                    name: name(account.employeeId),
                    role: f.l(getRole(account.role).label)
                  })
                );
              setAssigning(null);
            },
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      />

      <FormDialog
        key={granting ? `grant-${granting.employeeId}` : 'grant-closed'}
        schema={auditGrantSchema}
        serverError={grant.error}
        open={granting !== null}
        onClose={() => setGranting(null)}
        title={t('settings.users.auditGrantOf', { name: granting ? name(granting.employeeId) : '' })}
        description={t('settings.users.auditGrantHint')}
        submitLabel={t('common.save')}
        busy={grant.isPending}
        initial={{
          from: granting?.auditGrant?.from ?? '',
          to: granting?.auditGrant?.to ?? '',
          expiresOn: granting?.auditGrant?.expiresOn ?? ''
        }}
        fields={[
          { name: 'from', label: t('settings.users.auditFrom'), type: 'date', required: true },
          { name: 'to', label: t('settings.users.auditTo'), type: 'date', required: true },
          { name: 'expiresOn', label: t('settings.users.auditExpires'), type: 'date', required: true }
        ]}
        onSubmit={(v) =>
          granting &&
          grant.mutate(
            { employeeId: granting.employeeId, ...v },
            {
              onSuccess: () => {
                toast.success(t('settings.users.auditGrantSaved'));
                setGranting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={extraFor ? `extra-${extraFor.employeeId}` : 'extra-closed'}
        schema={extraRolesSchema}
        serverError={setRoles.error}
        open={extraFor !== null}
        onClose={() => setExtraFor(null)}
        title={t('settings.users.extraRolesOf', { name: extraFor ? name(extraFor.employeeId) : '' })}
        description={t('security.users.extraRolesHint')}
        submitLabel={t('common.save')}
        busy={setRoles.isPending}
        initial={{ roles: extraFor?.extraRoles ?? [] }}
        fields={[
          {
            name: 'roles',
            label: t('security.users.extraRoles'),
            type: 'multiselect',
            full: true,
            options: (extraFor ? extraOptions(extraFor) : []).map((r) => ({ value: r.id, label: f.l(r.label) }))
          }
        ]}
        onSubmit={(v) =>
          extraFor &&
          setRoles.mutate(
            { employeeId: extraFor.employeeId, roles: v.roles },
            {
              onSuccess: (result) => {
                toast.success(t('kind' in result ? 'security.changes.sent' : 'security.users.extraRolesSaved'));
                setExtraFor(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <ConfirmDialog
        open={toggling !== null}
        onClose={() => setToggling(null)}
        tone={toggling?.active ? 'danger' : 'primary'}
        title={t(toggling?.active ? 'security.users.deactivateTitle' : 'security.users.reactivateTitle', {
          name: toggling ? name(toggling.employeeId) : ''
        })}
        description={t(toggling?.active ? 'settings.users.deactivateBody' : 'security.users.reactivateBody')}
        confirmLabel={t(toggling?.active ? 'security.users.deactivate' : 'security.users.reactivate')}
        onConfirm={() =>
          toggling &&
          setActive.mutate(
            { employeeId: toggling.employeeId, active: !toggling.active },
            {
              onSuccess: () => {
                toast.success(t(toggling.active ? 'security.users.deactivated' : 'security.users.reactivated'));
                setToggling(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      {resetting && (
        <ConfirmDialog
          open
          onClose={() => setResetting(null)}
          title={t('security.admin.resetTitle')}
          description={t(
            isSensitiveRole(resetting.role) ? 'security.admin.resetRequired' : 'security.admin.resetOptional',
            {
              name: name(resetting.employeeId)
            }
          )}
          confirmLabel={t('security.admin.reset')}
          tone="danger"
          onConfirm={() =>
            reset.mutate(
              { userId: resetting.employeeId },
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
