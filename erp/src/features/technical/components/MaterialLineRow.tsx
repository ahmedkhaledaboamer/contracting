import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeftRightIcon, CheckIcon, XIcon } from 'lucide-react';
import { z } from 'zod';
import { shortageOf, type MaterialLine, type MaterialRequest } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand, useList } from '../../../lib/api/useCommand';
import { itemAlternativeKeys } from '../../../lib/api/queryKeys';
import { mayCall, seesStockBalances } from '../../../lib/accessPolicy';
import { minText, text } from '../../../lib/validation';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { useInventoryList } from '../../../hooks/useLookups';
import { useProjects } from '../../operations/api';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { materialRequestBlocker } from '../../procurement/approval';
import { procurementRepository } from '../../procurement/repository';

const proposeSchema = z.object({ model: text(), reason: minText(3) });
const rejectSchema = z.object({ reason: minText(3) });

/**
 * PRJ-05: one line of a material request: its status and what was issued of it, a substitute proposed or approved
 * (the BOQ still counts the original), the purchase it was consolidated into, and the substitute's actions.
 */
export function MaterialLineRow({
  mr,
  line,
  seesStock
}: {
  mr: MaterialRequest;
  line: MaterialLine;
  seesStock: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const [asking, setAsking] = useState<'propose' | 'reject' | null>(null);
  const items = useInventoryList(asking === 'propose' && seesStockBalances(role));
  // PRE-03: the alternatives approved in the catalog for the line's item come first.
  const approved = useList(itemAlternativeKeys.list(), procurementRepository.listItemAlternatives, {
    enabled: asking === 'propose' && mayCall(role, 'procurement', 'listItemAlternatives', true)
  });
  const suggested = (
    approved.data?.find((r) => r.model.toLowerCase() === line.model.toLowerCase())?.alternatives ?? []
  ).filter((a) => a.model.toLowerCase() !== line.model.toLowerCase());
  const projects = useProjects();
  const propose = useCommand(procurementRepository.proposeMaterialSubstitute);
  const decide = useCommand(procurementRepository.decideMaterialSubstitute);
  const sub = line.substitute;
  const open =
    ['pending', 'reserved', 'inProcurement'].includes(mr.status) &&
    !line.consolidatedInto &&
    (line.issuedQty ?? 0) === 0;
  const mayPropose =
    open &&
    sub?.status !== 'proposed' &&
    mayCall(role, 'procurement', 'proposeMaterialSubstitute', false) &&
    (mr.requestedBy === user.id || role === 'storekeeper');
  const project = projects.data?.find((p) => p.id === mr.projectId);
  const blocked =
    materialRequestBlocker(mr, project, role, user.id, false) ??
    (sub?.by === user.id ? 'proc.rules.ownRequest' : undefined);
  const mayDecide =
    open && sub?.status === 'proposed' && mayCall(role, 'procurement', 'decideMaterialSubstitute', false);
  const done = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      setAsking(null);
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  };
  return (
    <li className="flex flex-wrap justify-between gap-3 px-3 py-2">
      <span className="min-w-0">
        <span className="block truncate">
          {f.l(line.name)} <span className="font-mono text-xs text-fg-subtle">{line.model}</span>
        </span>
        {line.original && (
          <span className="block text-xs text-fg-subtle">{t('proc.sub.replaces', { model: line.original.model })}</span>
        )}
        {sub && sub.status !== 'approved' && (
          <span className="block text-xs text-fg-subtle">
            {t(sub.status === 'proposed' ? 'proc.sub.proposed' : 'proc.sub.rejected', { model: sub.model })} ·{' '}
            {sub.note ?? sub.reason}
            {sub.approvedAlternative && ` · ${t('itemMaster.alt.approved')}`}
          </span>
        )}
        {line.consolidatedInto && (
          <span className="block text-xs text-fg-subtle">
            {t('proc.sub.consolidated', { code: line.consolidatedInto.prCode })}
          </span>
        )}
        {(mayPropose || mayDecide) && (
          <span className="mt-1 flex flex-wrap gap-1">
            {mayPropose && (
              <Button size="xs" variant="ghost" icon={<ArrowLeftRightIcon />} onClick={() => setAsking('propose')}>
                {t('proc.sub.propose')}
              </Button>
            )}
            {mayDecide && (
              <>
                <Button
                  size="xs"
                  variant="primary"
                  icon={<CheckIcon />}
                  loading={decide.isPending}
                  disabledReason={blocked ? t(blocked) : undefined}
                  onClick={() => decide.mutate({ id: mr.id, lineId: line.id, approve: true }, done)}
                >
                  {t('proc.sub.accept')}
                </Button>
                <Button
                  size="xs"
                  icon={<XIcon />}
                  disabledReason={blocked ? t(blocked) : undefined}
                  onClick={() => setAsking('reject')}
                >
                  {t('proc.sub.reject')}
                </Button>
              </>
            )}
          </span>
        )}
      </span>
      <span className="shrink-0 text-end tabular-nums">
        {line.lineStatus && <StatusBadge status={line.lineStatus} />}
        <span className="block">{f.number(line.qty)}</span>
        {line.issuedQty !== undefined && line.issuedQty > 0 && (
          <span className="block text-xs text-fg-subtle">
            {t('proc.sub.issued', { issued: f.number(line.issuedQty), qty: f.number(line.qty) })}
          </span>
        )}
        {seesStock && line.inStock !== undefined && (
          <span className="block text-xs text-fg-subtle">
            {t('tech.mr.stockSplit', { stock: f.number(line.inStock), buy: f.number(shortageOf(line)) })}
          </span>
        )}
      </span>
      {asking === 'propose' && (
        <FormDialog
          schema={proposeSchema}
          serverError={propose.error}
          open
          onClose={() => setAsking(null)}
          title={t('proc.sub.proposeTitle', { model: line.model })}
          submitLabel={t('proc.sub.propose')}
          busy={propose.isPending}
          fields={[
            items.length > 0 || suggested.length > 0
              ? {
                  name: 'model',
                  label: t('proc.sub.item'),
                  type: 'select',
                  required: true,
                  full: true,
                  hint: suggested.length > 0 ? t('itemMaster.alt.suggestedHint') : undefined,
                  options: [
                    ...suggested.map((a) => ({
                      value: a.model,
                      label: `${t('itemMaster.alt.approved')}: ${f.l(a.name)} · ${a.model}${a.note ? ` (${a.note})` : ''}`
                    })),
                    ...items
                      .filter(
                        (i) =>
                          i.model.toLowerCase() !== line.model.toLowerCase() &&
                          !suggested.some((a) => a.model.toLowerCase() === i.model.toLowerCase())
                      )
                      .map((i) => ({ value: i.model, label: `${f.l(i.name)} · ${i.model}` }))
                  ]
                }
              : { name: 'model', label: t('proc.sub.model'), required: true, full: true },
            { name: 'reason', label: t('stk.reason'), type: 'textarea', required: true, full: true }
          ]}
          onSubmit={(v) => propose.mutate({ id: mr.id, lineId: line.id, model: v.model, reason: v.reason }, done)}
        />
      )}
      {asking === 'reject' && (
        <FormDialog
          schema={rejectSchema}
          serverError={decide.error}
          open
          onClose={() => setAsking(null)}
          title={t('proc.sub.reject')}
          submitLabel={t('common.confirm')}
          submitTone="danger"
          busy={decide.isPending}
          fields={[{ name: 'reason', label: t('stk.reason'), type: 'textarea', required: true, full: true }]}
          onSubmit={(v) => decide.mutate({ id: mr.id, lineId: line.id, approve: false, comment: v.reason }, done)}
        />
      )}
    </li>
  );
}
