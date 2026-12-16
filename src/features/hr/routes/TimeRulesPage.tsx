import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PencilLineIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import type { LeaveTypeRule, Shift, TimePolicyInput } from '../../../types/time';
import { overtimeKinds } from '../../../types/time';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useEmployeeList } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useProfiles } from '../../backoffice/api';
import { todayDay } from '../payUi';
import { hrRepository } from '../repository';
import { ruleFor, shiftOn } from '../timeRules';
import {
  balanceSchema,
  leaveTypeSchema,
  overtimeRulesSchema,
  ruleSchema,
  shiftAssignSchema,
  shiftSchema,
  useLeaveTypes,
  useTimePolicy
} from '../timeUi';

type Editing =
  | { kind: 'rule' | 'overtime' | 'assign' | 'balance' }
  | { kind: 'shift'; row?: Shift }
  | { kind: 'leaveType'; row?: LeaveTypeRule };

/** One line of a card: what it is, its values and its buttons. */
function Line({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-2.5 text-[13px]">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-xs text-fg-subtle">{detail}</p>
      </div>
      {children && <div className="flex gap-1">{children}</div>}
    </div>
  );
}

const newId = (rows: { id: string }[], prefix: string) => {
  let n = rows.length + 1;
  while (rows.some((r) => r.id === `${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
};

/** HR › Time rules (HR-04, HR-07, HR-09): shifts, leave types, overtime rates and what a day's pay is. */
export function TimeRulesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const { data: policy, isError, refetch } = useTimePolicy();
  const { data: profiles } = useProfiles();
  const employees = useEmployeeList();
  const { withBalance } = useLeaveTypes();
  const [editing, setEditing] = useState<Editing | null>(null);
  const save = useCommand(hrRepository.setTimePolicy);
  const assign = useCommand(hrRepository.setShift);
  const adjust = useCommand(hrRepository.adjustLeaveBalance);
  const close = () => setEditing(null);
  const said = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      close();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  };
  const put = (input: TimePolicyInput) => save.mutate(input, said);

  if (isError)
    return (
      <div className={page}>
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  if (!policy)
    return (
      <div className={page}>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );

  const mayEdit = mayCall(role, 'hr', 'setTimePolicy', false);
  const isHr = mayCall(role, 'hr', 'setShift', false);
  const today = todayDay();
  const rule = ruleFor(policy, today.slice(0, 7));
  const weekday = (d: number) =>
    new Date(Date.UTC(2023, 0, 1 + d)).toLocaleDateString(t('hrRules.locale'), { weekday: 'short', timeZone: 'UTC' });
  const yesNo = [
    { value: 'yes', label: t('hrRules.yes') },
    { value: 'no', label: t('hrRules.no') }
  ];
  const onShift = (profiles ?? []).flatMap((p) => {
    const shift = shiftOn(p.shifts, policy, today);
    return shift ? [{ id: p.employeeId, shift }] : [];
  });
  const button = (label: string, to: Editing, show = mayEdit) =>
    show && (
      <Button size="xs" icon={<PlusIcon />} onClick={() => setEditing(to)}>
        {label}
      </Button>
    );
  const rowButtons = (to: Editing, remove: () => void) =>
    mayEdit && (
      <>
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          aria-label={t('hrRules.change')}
          onClick={() => setEditing(to)}
        />
        <Button size="xs" variant="ghost" icon={<Trash2Icon />} aria-label={t('hrRules.remove')} onClick={remove} />
      </>
    );
  const shift = editing?.kind === 'shift' ? editing.row : undefined;
  const type = editing?.kind === 'leaveType' ? editing.row : undefined;
  const form = { onClose: close, submitLabel: t('common.save'), busy: save.isPending, serverError: save.error };

  return (
    <div className={page}>
      <PageHeader title={t('hrRules.title')} description={t('hrRules.subtitle')} />
      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
        <span className={policy.confirmed ? 'text-fg-muted' : 'text-warning'}>
          {t(policy.confirmed ? 'hrRules.confirmed' : 'hrRules.notConfirmed')}
        </span>
        {mayEdit && (
          <Button size="xs" loading={save.isPending} onClick={() => put({ confirmed: !policy.confirmed })}>
            {t(policy.confirmed ? 'hrRules.unconfirm' : 'hrRules.confirm')}
          </Button>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('hrRules.day')} action={button(t('hrRules.change'), { kind: 'rule' })} />
          {policy.rules.map((r) => (
            <Line
              key={r.from}
              title={t('hrRules.ruleLine', { divisor: f.number(r.dayDivisor), late: f.number(r.lateFraction) })}
              detail={r.from === rule.from ? t('hrRules.now') : t('hrRules.from', { month: r.from })}
            />
          ))}
        </Card>

        <Card>
          <CardHeader
            title={t('hrRules.overtime')}
            subtitle={t('hrRules.overtimeHint')}
            action={button(t('hrRules.change'), { kind: 'overtime' })}
          />
          <Line title={t('hrRules.hoursPerDay')} detail={f.number(policy.overtime.hoursPerDay)} />
          {overtimeKinds.map((k) => (
            <Line key={k} title={t(`hrTime.kinds.${k}`)} detail={`× ${f.number(policy.overtime.rates[k])}`} />
          ))}
        </Card>

        <Card>
          <CardHeader
            title={t('hrRules.shifts')}
            subtitle={t('hrRules.shiftsHint')}
            action={button(t('common.add'), { kind: 'shift' })}
          />
          {policy.shifts.map((s) => (
            <Line
              key={s.id}
              title={f.l(s.name)}
              detail={`${s.start} – ${s.end} · ${t('hrRules.graceLine', { n: s.graceMinutes })} · ${s.days.map(weekday).join(' ')}`}
            >
              {rowButtons({ kind: 'shift', row: s }, () => put({ shifts: policy.shifts.filter((x) => x.id !== s.id) }))}
            </Line>
          ))}
          <div className="border-t border-line px-5 py-3">
            {button(t('hrRules.assign'), { kind: 'assign' }, isHr && policy.shifts.length > 0)}
            <ul className="mt-2 space-y-1 text-xs text-fg-subtle">
              {onShift.map(({ id, shift: s }) => (
                <li key={id}>
                  {f.l(employees.find((e) => e.id === id)?.name)} · {f.l(s.name)}
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <Card>
          <CardHeader
            title={t('hrRules.leaveTypes')}
            subtitle={t('hrRules.leaveHint')}
            action={button(t('common.add'), { kind: 'leaveType' })}
          />
          {policy.leaveTypes.map((x) => (
            <Line
              key={x.id}
              title={`${f.l(x.name)}${x.active ? '' : ` · ${t('hrRules.off')}`}`}
              detail={[
                x.days === null ? t('hrRules.noBalance') : t('hrRules.daysYear', { n: f.number(x.days) }),
                t('hrRules.paid', { n: f.number(x.payPercent) }),
                t(`hrRules.accruals.${x.accrual}`),
                ...(x.carryOver === null ? [] : [t('hrRules.carryLine', { n: f.number(x.carryOver) })])
              ].join(' · ')}
            >
              {rowButtons({ kind: 'leaveType', row: x }, () =>
                put({ leaveTypes: policy.leaveTypes.filter((y) => y.id !== x.id) })
              )}
            </Line>
          ))}
          <div className="border-t border-line px-5 py-3">{button(t('hrRules.adjust'), { kind: 'balance' }, isHr)}</div>
        </Card>
      </div>

      <FormDialog
        key={editing?.kind === 'rule' ? 'rule' : 'rule-closed'}
        {...form}
        open={editing?.kind === 'rule'}
        title={t('hrRules.day')}
        description={t('hrRules.ruleHint')}
        schema={ruleSchema}
        initial={{
          from: today.slice(0, 7),
          dayDivisor: String(rule.dayDivisor),
          lateFraction: String(rule.lateFraction)
        }}
        fields={[
          { name: 'from', label: t('hrRules.fromMonth'), required: true, placeholder: 'YYYY-MM', full: true },
          { name: 'dayDivisor', label: t('hrRules.divisor'), type: 'quantity', decimals: 2, required: true },
          { name: 'lateFraction', label: t('hrRules.late'), type: 'quantity', decimals: 4, required: true }
        ]}
        onSubmit={(v) => put({ rule: v })}
      />
      <FormDialog
        key={editing?.kind === 'overtime' ? 'ot' : 'ot-closed'}
        {...form}
        open={editing?.kind === 'overtime'}
        title={t('hrRules.overtime')}
        description={t('hrRules.overtimeHint')}
        schema={overtimeRulesSchema}
        initial={{
          hoursPerDay: String(policy.overtime.hoursPerDay),
          ...Object.fromEntries(overtimeKinds.map((k) => [k, String(policy.overtime.rates[k])]))
        }}
        fields={[
          { name: 'hoursPerDay', label: t('hrRules.hoursPerDay'), type: 'quantity', decimals: 2, required: true },
          ...overtimeKinds.map((k) => ({
            name: k,
            label: t(`hrTime.kinds.${k}`),
            type: 'quantity' as const,
            decimals: 2,
            required: true
          }))
        ]}
        onSubmit={({ hoursPerDay, ...rates }) => put({ overtime: { hoursPerDay, rates } })}
      />
      <FormDialog
        key={editing?.kind === 'shift' ? `shift-${shift?.id ?? 'new'}` : 'shift-closed'}
        {...form}
        open={editing?.kind === 'shift'}
        title={t('hrRules.shift')}
        schema={shiftSchema}
        initial={{
          nameEn: shift?.name.en ?? '',
          nameAr: shift?.name.ar ?? '',
          start: shift?.start ?? '',
          end: shift?.end ?? '',
          graceMinutes: String(shift?.graceMinutes ?? 0),
          breakMinutes: String(shift?.breakMinutes ?? 0),
          days: (shift?.days ?? []).map(String)
        }}
        fields={[
          { name: 'nameEn', label: t('hrRules.nameEn'), required: true },
          { name: 'nameAr', label: t('hrRules.nameAr') },
          { name: 'start', label: t('hrRules.start'), required: true, placeholder: t('hr.att.correct.timeHint') },
          { name: 'end', label: t('hrRules.end'), required: true, placeholder: t('hr.att.correct.timeHint') },
          { name: 'graceMinutes', label: t('hrRules.grace'), type: 'quantity', required: true },
          { name: 'breakMinutes', label: t('hrRules.break'), type: 'quantity', required: true },
          {
            name: 'days',
            label: t('hrRules.days'),
            type: 'multiselect',
            full: true,
            options: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: String(d), label: weekday(d) }))
          }
        ]}
        onSubmit={({ nameEn, nameAr, days, ...v }) => {
          const row: Shift = {
            ...v,
            id: shift?.id ?? newId(policy.shifts, 'shift'),
            name: { en: nameEn, ar: nameAr || nameEn },
            days: days.map(Number)
          };
          put({ shifts: shift ? policy.shifts.map((s) => (s.id === row.id ? row : s)) : [...policy.shifts, row] });
        }}
      />
      <FormDialog
        key={editing?.kind === 'leaveType' ? `type-${type?.id ?? 'new'}` : 'type-closed'}
        {...form}
        open={editing?.kind === 'leaveType'}
        title={t('hrRules.leaveType')}
        description={t('hrRules.leaveHint')}
        schema={leaveTypeSchema}
        initial={{
          nameEn: type?.name.en ?? '',
          nameAr: type?.name.ar ?? '',
          days: type?.days === null || !type ? '' : String(type.days),
          payPercent: String(type?.payPercent ?? 100),
          accrual: type?.accrual ?? 'none',
          carryOver: type?.carryOver === null || !type ? '' : String(type.carryOver),
          active: type?.active === false ? 'no' : 'yes'
        }}
        fields={[
          { name: 'nameEn', label: t('hrRules.nameEn'), required: true },
          { name: 'nameAr', label: t('hrRules.nameAr') },
          { name: 'days', label: t('hrRules.yearDays'), type: 'quantity', decimals: 1, hint: t('hrRules.emptyDays') },
          { name: 'payPercent', label: t('hrRules.payPercent'), type: 'percent', required: true },
          {
            name: 'accrual',
            label: t('hrRules.accrual'),
            type: 'select',
            required: true,
            options: (['none', 'monthly', 'yearly'] as const).map((v) => ({
              value: v,
              label: t(`hrRules.accruals.${v}`)
            }))
          },
          {
            name: 'carryOver',
            label: t('hrRules.carry'),
            type: 'quantity',
            decimals: 1,
            hint: t('hrRules.emptyCarry')
          },
          { name: 'active', label: t('hrRules.active'), type: 'select', required: true, options: yesNo }
        ]}
        onSubmit={({ nameEn, nameAr, active, ...v }) => {
          const row: LeaveTypeRule = {
            ...v,
            id: type?.id ?? newId(policy.leaveTypes, 'leave'),
            name: { en: nameEn, ar: nameAr || nameEn },
            active: active === 'yes'
          };
          const rows = policy.leaveTypes;
          put({ leaveTypes: type ? rows.map((x) => (x.id === row.id ? row : x)) : [...rows, row] });
        }}
      />
      <FormDialog
        key={editing?.kind === 'assign' ? 'assign' : 'assign-closed'}
        {...form}
        busy={assign.isPending}
        serverError={assign.error}
        open={editing?.kind === 'assign'}
        title={t('hrRules.assign')}
        description={t('hrRules.assignHint')}
        schema={shiftAssignSchema}
        initial={{ from: today }}
        fields={[
          {
            name: 'employeeId',
            label: t('hr.col.employee'),
            type: 'select',
            required: true,
            full: true,
            options: employees.map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          {
            name: 'shiftId',
            label: t('hrRules.shift'),
            type: 'select',
            options: [
              { value: '', label: t('hrRules.noShift') },
              ...policy.shifts.map((s) => ({ value: s.id, label: f.l(s.name) }))
            ]
          },
          { name: 'from', label: t('hrRules.fromDay'), type: 'date', required: true }
        ]}
        onSubmit={(v) => assign.mutate({ id: v.employeeId, shiftId: v.shiftId || null, from: v.from }, said)}
      />
      <FormDialog
        key={editing?.kind === 'balance' ? 'balance' : 'balance-closed'}
        {...form}
        busy={adjust.isPending}
        serverError={adjust.error}
        open={editing?.kind === 'balance'}
        title={t('hrRules.adjust')}
        description={t('hrRules.adjustHint')}
        schema={balanceSchema}
        fields={[
          {
            name: 'employeeId',
            label: t('hr.col.employee'),
            type: 'select',
            required: true,
            full: true,
            options: employees.filter((e) => e.id !== user.id).map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          { name: 'type', label: t('hr.leave.type'), type: 'select', required: true, options: withBalance },
          { name: 'days', label: t('hr.leave.days'), required: true, placeholder: '-1.5' },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={({ employeeId, ...v }) => adjust.mutate({ id: employeeId, ...v }, said)}
      />
    </div>
  );
}
