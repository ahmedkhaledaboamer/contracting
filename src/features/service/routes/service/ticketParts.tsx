import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from 'lucide-react';
import type { Ticket } from '../../../../types/backoffice';
import { warrantyTone } from '../../warranty';
import { useFormat } from '../../../../lib/format';
import { Badge } from '../../../../components/ui/Badge';
import { cn } from '../../../../lib/cn';
import { currentTime } from '../../../../lib/dates';

export function WarrantyBadge({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  if (!ticket.warranty) return null;
  return (
    <Badge tone={warrantyTone[ticket.warranty]} dot>
      <ShieldCheckIcon className="size-3" />
      {t(`svc.warrantyStatus.${ticket.warranty}`)}
    </Badge>
  );
}

/** Live countdown to the first-response SLA deadline. */
export function SlaTimer({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [nowMs, setNow] = useState(Date.now);
  useEffect(() => {
    if (ticket.firstResponseAt) return undefined;
    const id = window.setInterval(() => setNow(currentTime()), 30_000);
    return () => window.clearInterval(id);
  }, [ticket.firstResponseAt]);
  if (ticket.firstResponseAt) {
    const met = ticket.firstResponseAt <= ticket.slaDue;
    return (
      <span className={cn('text-xs font-medium', met ? 'text-success' : 'text-danger')}>
        {met ? t('svc.sla.met') : t('svc.sla.missed')}
      </span>
    );
  }
  const left = new Date(ticket.slaDue).getTime() - nowMs;
  const hours = Math.floor(Math.abs(left) / 3_600_000);
  const minutes = Math.floor((Math.abs(left) % 3_600_000) / 60_000);
  // Long overruns read as days and hours (19d 6h), short ones as hours and minutes (3:05).
  const text =
    hours >= 24
      ? t('svc.sla.daysHours', { days: f.number(Math.floor(hours / 24)), hours: f.number(hours % 24) })
      : `${f.number(hours)}:${String(minutes).padStart(2, '0')}`;
  return (
    <span
      className={cn(
        'text-xs font-medium tabular-nums',
        left < 0 ? 'text-danger' : left < 4 * 3_600_000 ? 'text-warning' : 'text-success'
      )}
    >
      {left < 0 ? t('svc.sla.over', { time: text }) : t('svc.sla.left', { time: text })}
    </span>
  );
}
