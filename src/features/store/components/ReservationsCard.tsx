import { useState } from 'react';
import { ArrowLeftRightIcon, CheckIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useProjectCode, useWarehouseById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ReservationRow } from '../../../types/operations';
import { useReservationMoves, useReservations } from '../../operations/api';
import { storeRepository } from '../repository';
import { reservationMoveSchema } from '../schemas';

/** STR-01: stock set aside for projects, and moving it to another project that still misses it (with approval). */
export function ReservationsCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const codeOf = useProjectCode();
  const warehouseById = useWarehouseById();
  const rows = useReservations();
  const moves = useReservationMoves();
  const ask = useCommand(storeRepository.requestReservationMove);
  const decide = useCommand(storeRepository.decideReservationMove);
  const [moving, setMoving] = useState<ReservationRow | null>(null);
  const place = (projectId: string) => (projectId ? codeOf(projectId) : t('svc.parts.service'));
  const pending = (moves.data ?? []).filter((m) => m.status === 'pending');
  const held = rows.data ?? [];
  if (held.length === 0 && pending.length === 0) return null;
  const canDecide = mayCall(role, 'store', 'decideReservationMove', false);
  const failed = (e: unknown) => toast.error(errorText(t, e));
  const answer = (id: string, approve: boolean) =>
    decide.mutate({ id, approve }, { onSuccess: () => toast.success(t('common.updated')), onError: failed });

  return (
    <Card>
      <CardHeader title={t('proc.move.title')} subtitle={t('proc.move.subtitle')} />
      <ul className="max-h-96 divide-y divide-line overflow-y-auto text-[13px]">
        {pending.map((m) => {
          const blocked = !canDecide
            ? t('common.noPermission')
            : m.requestedBy === user.id
              ? t('proc.rules.ownRequestHint')
              : undefined;
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-3 bg-warning-soft px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block">
                  {t('proc.move.line', {
                    n: f.number(m.qty),
                    model: m.model,
                    from: place(m.fromProjectId),
                    to: place(m.toProjectId)
                  })}
                </span>
                <span className="block text-xs text-fg-subtle">{m.reason}</span>
              </span>
              <Button
                size="xs"
                variant="primary"
                icon={<CheckIcon />}
                disabledReason={blocked}
                onClick={() => answer(m.id, true)}
              >
                {t('approvals.approve')}
              </Button>
              <Button
                size="xs"
                variant="ghost"
                icon={<XIcon />}
                disabledReason={blocked}
                onClick={() => answer(m.id, false)}
              >
                {t('approvals.reject')}
              </Button>
            </li>
          );
        })}
        {held.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1 truncate">
              {f.number(r.qty)} × {f.l(r.name)} <span className="font-mono text-xs text-fg-subtle">{r.model}</span>
              <span className="block text-xs text-fg-subtle">
                {place(r.projectId)} · {r.mrCode} · {f.l(warehouseById(r.warehouseId)?.name)}
              </span>
            </span>
            {mayCall(role, 'store', 'requestReservationMove', false) && r.targets.length > 0 && (
              <Button
                size="xs"
                variant="ghost"
                icon={<ArrowLeftRightIcon />}
                disabledReason={pending.some((m) => m.reservationId === r.id) ? t('proc.move.err.pending') : undefined}
                onClick={() => setMoving(r)}
              >
                {t('proc.move.ask')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <FormDialog
        key={moving?.id ?? 'none'}
        size="sm"
        schema={reservationMoveSchema}
        serverError={ask.error}
        open={moving !== null}
        onClose={() => setMoving(null)}
        title={t('proc.move.ask')}
        description={t('proc.move.hint')}
        submitLabel={t('proc.move.send')}
        busy={ask.isPending}
        initial={{ toMrId: moving?.targets[0]?.mrId ?? '', qty: String(moving?.targets[0]?.qty ?? 1) }}
        fields={[
          {
            name: 'toMrId',
            label: t('proc.move.to'),
            type: 'select',
            required: true,
            full: true,
            options: (moving?.targets ?? []).map((x) => ({
              value: x.mrId,
              label: `${place(x.projectId)} · ${x.code} · ${t('proc.move.misses', { n: f.number(x.qty) })}`
            }))
          },
          { name: 'qty', label: t('boq.col.qty'), type: 'quantity', required: true },
          { name: 'reason', label: t('stk.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          moving &&
          ask.mutate(
            { reservationId: moving.id, ...v },
            {
              onSuccess: () => {
                toast.success(t('proc.move.sent'));
                setMoving(null);
              },
              onError: failed
            }
          )
        }
      />
    </Card>
  );
}
