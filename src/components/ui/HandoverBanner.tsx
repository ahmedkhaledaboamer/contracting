import { useTranslation } from 'react-i18next';
import { ArrowUpRightIcon, CornerDownRightIcon } from 'lucide-react';
import type { DeptId } from '../../types/domain';
import { departmentById } from '../../config/departments';
import { useFormat } from '../../lib/format';
import { cn } from '../../lib/cn';

interface HandoverBannerProps {
  fromDept: DeptId;
  fromStep: string;
  code?: string;
  by: string;
  date?: string;
  onView?: () => void;
  className?: string;
}

/** "Handed over from" banner shown on every task received from a previous department. */
export function HandoverBanner({ fromDept, fromStep, code, by, date, onView, className }: HandoverBannerProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const d = departmentById[fromDept];
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-accent/20 bg-primary-soft px-3.5 py-2.5',
        className
      )}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface text-accent shadow-card">
        <CornerDownRightIcon className="size-4 rtl:-scale-x-100" />
      </span>
      <p className="min-w-0 flex-1 text-[13px] text-fg-muted">
        <span className="font-medium text-fg">
          {t('handover.from')} {fromStep}
        </span>
        <span className="mx-1.5 text-fg-subtle">·</span>
        <span className={d.text}>{f.l(d.label)}</span>
        <span className="mx-1.5 text-fg-subtle">·</span>
        {t('handover.by', { name: by })}
        {date && (
          <>
            <span className="mx-1.5 text-fg-subtle">·</span>
            {f.relative(date)}
          </>
        )}
      </p>
      {code && (
        <span className="rounded-md bg-surface px-1.5 py-0.5 font-mono text-[11px] text-fg-muted ring-1 ring-line">
          {code}
        </span>
      )}
      {onView && (
        <button
          type="button"
          onClick={onView}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline"
        >
          {t('handover.viewSource')}
          <ArrowUpRightIcon className="size-3.5 rtl:-scale-x-100" />
        </button>
      )}
    </div>
  );
}
