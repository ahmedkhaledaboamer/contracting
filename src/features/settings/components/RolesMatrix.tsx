import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DownloadIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field, Select } from '../../../components/ui/Input';
import { departments } from '../../../config/departments';
import { allowedRoles, readPolicy, writePolicy, type AccessRule } from '../../../lib/accessPolicy';
import { cn } from '../../../lib/cn';
import { exportCsv } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { roles } from '../../../lib/permissions';
import type { RoleId } from '../../../types/domain';
import { SettingsCard } from './SettingsCard';

const actions = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const;

interface ApiRow {
  endpoint: string;
  kind: 'write' | 'read';
  note: string;
  roles: Set<RoleId>;
}

const apiRows = (): ApiRow[] =>
  (
    [
      ['write', writePolicy],
      ['read', readPolicy]
    ] as const
  ).flatMap(([kind, table]) =>
    Object.entries(table as Record<string, Record<string, AccessRule>>).flatMap(([domain, ops]) =>
      Object.entries(ops).map(([op, rule]) => ({
        endpoint: `${domain}.${op}`,
        kind,
        note: rule.note ?? ('dept' in rule ? `${rule.dept}:${rule.action}` : ''),
        roles: new Set(allowedRoles(rule))
      }))
    )
  );

/**
 * Settings › Users & roles › Roles & permissions, read-only: what each role may do per department (permissions.ts)
 * and which API operations each role may call (accessPolicy.ts, the same source as docs/permissions-matrix.md).
 */
export function RolesMatrix() {
  const { t } = useTranslation();
  const f = useFormat();
  const [role, setRole] = useState<RoleId>('salesEngineer');
  const rows = useMemo(() => apiRows(), []);
  const mine = rows.filter((r) => r.roles.has(role));
  const cell = 'h-9 whitespace-nowrap border-b border-line px-3';
  const head =
    'h-9 whitespace-nowrap border-b border-line bg-surface-2/60 px-3 text-start text-xs font-medium text-fg-subtle';

  const download = () =>
    exportCsv({
      name: 'permissions-matrix',
      title: t('settings.users.apiMatrix'),
      rtl: f.isRtl,
      headers: [
        t('settings.users.endpoint'),
        t('settings.users.kind'),
        t('settings.users.rule'),
        ...roles.map((r) => f.l(r.label))
      ],
      rows: rows.map((r) => [
        r.endpoint,
        t(`settings.users.kinds.${r.kind}`),
        r.note,
        ...roles.map((x) => (r.roles.has(x.id) ? '✔' : ''))
      ])
    });

  return (
    <div className="space-y-6">
      <SettingsCard title={t('settings.users.matrixTitle')} description={t('settings.users.matrixHint')}>
        <div className="-m-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th scope="col" className={head}>
                  {t('insights.settings.role')}
                </th>
                {departments.map((d) => (
                  <th key={d.id} scope="col" className={head}>
                    {f.l(d.label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className={cn(cell, 'text-start font-medium')}>
                    {f.l(r.label)}
                  </th>
                  {departments.map((d) => {
                    const list = r.access === 'all' ? actions : (r.access[d.id] ?? []);
                    return (
                      <td
                        key={d.id}
                        className={cn(cell, 'font-mono text-[11px]', list.length ? 'text-fg' : 'text-fg-subtle')}
                        title={list.map((a) => t(`insights.action.${a}`)).join(t('settings.users.listSeparator'))}
                      >
                        {list.length ? list.map((a) => t(`insights.letter.${a}`)).join(' ') : '–'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-8 text-xs text-fg-subtle">
          {actions.map((a) => `${t(`insights.letter.${a}`)} = ${t(`insights.action.${a}`)}`).join(' · ')}
        </p>
      </SettingsCard>

      <SettingsCard
        title={t('settings.users.apiMatrix')}
        description={t('settings.users.apiMatrixHint')}
        actions={
          <Button size="sm" icon={<DownloadIcon />} onClick={download}>
            {t('settings.users.downloadMatrix')}
          </Button>
        }
      >
        <Field label={t('settings.users.showRole')} htmlFor="api-matrix-role" className="max-w-xs">
          <Select id="api-matrix-role" value={role} onChange={(e) => setRole(e.target.value as RoleId)}>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {f.l(r.label)}
              </option>
            ))}
          </Select>
        </Field>
        <p className="mt-3 text-sm text-fg-muted">
          {t('settings.users.apiCount', { n: f.number(mine.length), total: f.number(rows.length) })}
        </p>
        <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-line">
          <table className="w-full text-xs">
            <thead className="sticky top-0">
              <tr>
                <th scope="col" className={head}>
                  {t('settings.users.endpoint')}
                </th>
                <th scope="col" className={head}>
                  {t('settings.users.kind')}
                </th>
                <th scope="col" className={head}>
                  {t('settings.users.rule')}
                </th>
              </tr>
            </thead>
            <tbody>
              {mine.map((r) => (
                <tr key={`${r.kind}-${r.endpoint}`}>
                  <td className={cn(cell, 'font-mono text-[11px]')} dir="ltr">
                    {r.endpoint}
                  </td>
                  <td className={cell}>{t(`settings.users.kinds.${r.kind}`)}</td>
                  <td className="border-b border-line px-3 py-2 text-fg-muted" dir="ltr">
                    {r.note}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SettingsCard>
    </div>
  );
}
