import { useTranslation } from 'react-i18next';
import { Dialog } from '../../../components/ui/Dialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import type { AttendanceRecord, AttendanceValues } from '../../../types/backoffice';

/** The original values of a corrected attendance day and every HR correction, oldest first. */
export function AttendanceHistoryDialog({ record, onClose }: { record: AttendanceRecord | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const values = (v: AttendanceValues) =>
    `${t(`status.${v.status}`)} · ${t('hr.att.in')} ${v.checkIn ?? '—'} · ${t('hr.att.out')} ${v.checkOut ?? '—'}`;
  return (
    <Dialog
      open={Boolean(record)}
      onClose={onClose}
      size="lg"
      title={t('hr.att.correct.historyTitle')}
      description={record ? `${f.l(employeeById(record.employeeId)?.name)} · ${f.date(record.date)}` : undefined}
    >
      {record && (
        <div className="space-y-4 text-[13px]">
          {record.original && (
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <p className="text-xs text-fg-subtle">{t('hr.att.correct.original')}</p>
              <p className="mt-0.5 font-medium">{values(record.original)}</p>
            </div>
          )}
          <ol className="space-y-3">
            {(record.corrections ?? []).map((c) => (
              <li key={c.at} className="rounded-lg border border-line p-3">
                <p className="text-xs text-fg-subtle">
                  {t('hr.att.correct.by', { name: f.l(employeeById(c.by)?.name), date: f.date(c.at) })}
                </p>
                <p className="mt-1">
                  <span className="text-fg-muted">{values(c.before)}</span>
                  <span className="mx-1.5 inline-block rtl:rotate-180">→</span>
                  <span className="font-medium">{values(c.after)}</span>
                </p>
                <p className="mt-1">
                  <span className="text-fg-subtle">{t('hr.att.correct.reason')}: </span>
                  {c.reason}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Dialog>
  );
}
