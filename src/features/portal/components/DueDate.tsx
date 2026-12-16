import { useTranslation } from 'react-i18next';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { businessDay } from '../../../utils/periods';

/** A due date on a customer page, tagged "Overdue" once it has passed (Dubai business date) and money is still due. */
export function DueDate({ date, open = true }: { date: string; open?: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const overdue = open && date.slice(0, 10) < businessDay(currentTime());
  return (
    <span className="inline-flex items-center gap-2">
      {f.date(date)}
      {overdue && (
        <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">
          {t('portal.pay.overdue')}
        </span>
      )}
    </span>
  );
}
