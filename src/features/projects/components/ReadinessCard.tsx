import { useTranslation } from 'react-i18next';
import { CircleCheckIcon, CircleDashedIcon } from 'lucide-react';
import type { Project } from '../../../types/operations';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { systemProgress } from '../../../utils/projects';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useChecklists } from '../../operations/api';
import { readiness } from '../readiness';

/** PRJ-02 / SAL-04: what handover still waits for, and where each system stands (devices, work, tests). */
export function ReadinessCard({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const lists = useChecklists();
  if (!lists.data) return null;
  const state = readiness(p, lists.data);
  const own = lists.data.filter((c) => c.projectId === p.id && c.kind === 'testing');
  return (
    <Card className="lg:col-span-3">
      <CardHeader title={t('projects.ready.title')} />
      <div className="grid gap-5 px-5 pb-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13px]">
          {Object.entries(state).map(([key, done]) => {
            const Icon = done ? CircleCheckIcon : CircleDashedIcon;
            return (
              <li key={key} className="flex items-center gap-2">
                <Icon className={done ? 'size-4 text-success' : 'size-4 text-fg-subtle'} aria-hidden />
                {t(`projects.ready.${key}`)}
                <span className="sr-only">{t(done ? 'projects.ready.done' : 'projects.ready.open')}</span>
              </li>
            );
          })}
        </ul>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="text-start font-medium">{t('projects.ready.system')}</th>
                <th className="text-end font-medium">{t('projects.ready.devices')}</th>
                <th className="text-end font-medium">{t('common.progress')}</th>
                <th className="text-end font-medium">{t('projects.ready.passed')}</th>
              </tr>
            </thead>
            <tbody>
              {p.systems.map((s) => {
                const items = own.filter((c) => c.system === s).flatMap((c) => c.items);
                const devices = p.boqItems.filter((i) => i.system === s).reduce((n, i) => n + i.qty, 0);
                return (
                  <tr key={s} className="border-t border-line tabular-nums">
                    <td className="py-1.5">{f.l(systemById[s].label)}</td>
                    <td className="text-end">{f.number(devices)}</td>
                    <td className="text-end">{f.percent(systemProgress(p, s))}</td>
                    <td className="text-end">
                      {items.length
                        ? `${f.number(items.filter((i) => i.state === 'pass').length)} / ${f.number(items.length)}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
