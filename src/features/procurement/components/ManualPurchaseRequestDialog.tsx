import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { useFormat } from '../../../lib/format';
import { daysFromNow } from '../../../lib/dates';
import { errorText } from '../../../lib/api/errorText';
import { errorText as fieldErrorText } from '../../../lib/validation';
import { useCommand } from '../../../lib/api/useCommand';
import { useInventoryList, useProjectList } from '../../../hooks/useLookups';
import { useFixedList } from '../../../hooks/useFixedLists';
import { purchasePurposes, type PurchasePurpose } from '../../../types/operations';
import { procurementRepository } from '../repository';
import { manualPurchaseRequestSchema } from '../schemas';

interface Line {
  key: number;
  itemId: string;
  qty: string;
}

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, itemId: '', qty: '1' });

/**
 * A purchase request raised by hand: project optional (stock otherwise), catalogue lines, the date needed and the
 * reason. It goes to the Procurement Manager as pending; the requester can never approve it.
 */
export function ManualPurchaseRequestDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  // Loaded only while the dialog is open: the page that holds it is also seen by roles without stock access.
  const items = useInventoryList(open);
  const projects = useProjectList().filter((p) => p.status !== 'completed');
  const create = useCommand(procurementRepository.createPurchaseRequest);
  const [projectId, setProjectId] = useState('');
  const [neededBy, setNeededBy] = useState(daysFromNow(14).slice(0, 10));
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<Line[]>(() => [blankLine()]);
  const [tried, setTried] = useState(false);
  const [purpose, setPurpose] = useState<PurchasePurpose>('stock');
  const [shares, setShares] = useState<Record<string, string>>({});
  const centres = useFixedList('costCentres').filter((c) => c.active);

  const close = () => {
    setProjectId('');
    setNeededBy(daysFromNow(14).slice(0, 10));
    setReason('');
    setLines([blankLine()]);
    setPurpose('stock');
    setShares({});
    setTried(false);
    onClose();
  };
  const value = {
    projectId,
    neededBy,
    reason,
    lines: lines.filter((l) => l.itemId).map((l) => ({ itemId: l.itemId, qty: Number(l.qty) })),
    purpose: projectId ? ('project' as const) : purpose,
    costCentres: Object.entries(shares)
      .filter(([, percent]) => Number(percent) > 0)
      .map(([id, percent]) => ({ id, percent: Number(percent) }))
  };
  const parsed = manualPurchaseRequestSchema.safeParse(value);
  const issue = (path: string) =>
    tried && !parsed.success ? parsed.error.issues.find((i) => i.path[0] === path)?.message : undefined;
  const total = value.lines.reduce(
    (s, l) => s + (items.find((i) => i.id === l.itemId)?.unitCost ?? 0) * (Number.isFinite(l.qty) ? l.qty : 0),
    0
  );
  const setLine = (key: number, patch: Partial<Line>) =>
    setLines((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const submit = () => {
    setTried(true);
    if (!parsed.success) return;
    create.mutate(
      { ...parsed.data, projectId: parsed.data.projectId || undefined },
      {
        onSuccess: (pr) => {
          toast.success(t('opsForms.pr.createdToast', { code: pr.code }), {
            description: t('opsForms.pr.createdBody')
          });
          close();
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  };
  const message = (key?: string) => (key ? fieldErrorText(t, key) : undefined);

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={t('opsForms.pr.new')}
      description={t('opsForms.pr.hint')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="primary" loading={create.isPending} onClick={submit}>
            {t('opsForms.pr.submit')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('projects.pick')} htmlFor="mpr-project" hint={t('opsForms.pr.projectHint')}>
            <Select id="mpr-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">{t('opsForms.pr.forStock')}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {f.l(p.title)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('tech.mr.neededBy')} htmlFor="mpr-needed" required error={message(issue('neededBy'))}>
            <Input id="mpr-needed" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
          </Field>
          {!projectId && (
            <Field label={t('proc.pr.purpose')} htmlFor="mpr-purpose" required>
              <Select id="mpr-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value as PurchasePurpose)}>
                {purchasePurposes
                  .filter((v) => v !== 'project')
                  .map((v) => (
                    <option key={v} value={v}>
                      {t(`proc.pr.purposes.${v}`)}
                    </option>
                  ))}
              </Select>
            </Field>
          )}
          {!projectId && purpose !== 'stock' && (
            <Field
              label={t('proc.pr.costCentres')}
              required
              className="sm:col-span-2"
              hint={t('proc.pr.costCentresHint')}
              error={message(issue('costCentres'))}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                {centres.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate">{f.l(c.label)}</span>
                    <QuantityInput
                      aria-label={f.l(c.label)}
                      min={0}
                      max={100}
                      step={1}
                      value={shares[c.id] ?? ''}
                      onChange={(v) => setShares((rows) => ({ ...rows, [c.id]: v }))}
                      className="w-20"
                    />
                    %
                  </label>
                ))}
              </div>
            </Field>
          )}
          <Field
            label={t('opsForms.pr.reason')}
            htmlFor="mpr-reason"
            required
            className="sm:col-span-2"
            error={message(issue('reason'))}
          >
            <Textarea id="mpr-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">
            {t('opsForms.pr.items')}
            <span className="ms-0.5 text-danger">*</span>
          </p>
          <ul className="space-y-2">
            {lines.map((l, index) => (
              <li key={l.key} className="flex items-center gap-2">
                <Select
                  aria-label={t('opsForms.pr.item', { n: index + 1 })}
                  value={l.itemId}
                  className="min-w-0 flex-1"
                  onChange={(e) => setLine(l.key, { itemId: e.target.value })}
                >
                  <option value="">{t('common.choose')}</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.sku} · {i.brand} {i.model} · {f.l(i.name)}
                    </option>
                  ))}
                </Select>
                <QuantityInput
                  aria-label={t('boq.col.qty')}
                  min={1}
                  step={1}
                  value={l.qty}
                  onChange={(qty) => setLine(l.key, { qty })}
                  className="w-24"
                />
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('opsForms.pr.removeItem')}
                  disabled={lines.length === 1}
                  onClick={() => setLines((rows) => rows.filter((r) => r.key !== l.key))}
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
          {issue('lines') && (
            <p role="alert" className="mt-1.5 text-xs text-danger">
              {message(issue('lines'))}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between gap-3">
            <Button
              size="xs"
              variant="ghost"
              icon={<PlusIcon />}
              onClick={() => setLines((rows) => [...rows, blankLine()])}
            >
              {t('opsForms.pr.addItem')}
            </Button>
            <span className="text-[13px] text-fg-muted">
              {t('opsForms.pr.estimate')}: <span className="font-semibold tabular-nums">{f.money(total)}</span>
            </span>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
