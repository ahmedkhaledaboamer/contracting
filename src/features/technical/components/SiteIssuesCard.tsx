import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PackageCheckIcon } from 'lucide-react';
import type { SiteIssue } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { mayCall } from '../../../lib/accessPolicy';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { useProjectCode } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Textarea } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { useMaterialIssues, useProjects } from '../../operations/api';
import { technicalRepository } from '../repository';

/** Material the store issued to this person's sites and nobody confirmed receiving yet. */
export function SiteIssuesCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const codeOf = useProjectCode();
  const projects = useProjects();
  const issues = useMaterialIssues({ enabled: mayCall(role, 'technical', 'listMaterialIssues', true) });
  const confirm = useCommand(technicalRepository.confirmMaterialIssue);
  const [open, setOpen] = useState<SiteIssue | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const mine = (projects.data ?? [])
    .filter((p) => [p.pmId, p.engineerId, p.supervisorId, ...p.technicianIds].includes(user.id))
    .map((p) => p.id);
  const waiting = (issues.data ?? []).filter((a) => !a.siteReceipt && mine.includes(a.projectId));
  if (waiting.length === 0) return null;
  const short = open?.lines.some((l) => (qty[l.model] ?? l.qty) < l.qty) ?? false;
  return (
    <Card>
      <CardHeader title={t('stk.site.title')} subtitle={t('stk.site.subtitle')} />
      <ul className="divide-y divide-line text-[13px]">
        {waiting.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="min-w-0">
              <span className="block font-mono text-xs">
                {a.code} · {codeOf(a.projectId)}
              </span>
              <span className="block truncate text-xs text-fg-subtle">
                {a.lines.map((l) => `${l.model} × ${f.number(l.qty)}`).join(' · ')}
              </span>
            </span>
            <Button
              size="xs"
              icon={<PackageCheckIcon />}
              onClick={() => {
                setQty({});
                setNote('');
                setOpen(a);
              }}
            >
              {t('stk.site.confirm')}
            </Button>
          </li>
        ))}
      </ul>
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={t('stk.site.confirm')}
        description={open?.code}
        footer={
          <Button
            size="sm"
            variant="primary"
            loading={confirm.isPending}
            disabled={short && note.trim().length < 3}
            onClick={() =>
              open &&
              confirm.mutate(
                {
                  id: open.id,
                  lines: open.lines.map((l) => ({ model: l.model, qty: qty[l.model] ?? l.qty })),
                  note: note.trim() || undefined
                },
                {
                  onSuccess: () => {
                    toast.success(t('stk.site.done', { code: open.code }));
                    setOpen(null);
                  },
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('stk.site.confirm')}
          </Button>
        }
      >
        {open && (
          <div className="space-y-4">
            <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
              {open.lines.map((l) => (
                <li key={l.model} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
                    </span>
                    {l.serials && (
                      <span className="block font-mono text-xs text-fg-subtle">{l.serials.join(', ')}</span>
                    )}
                  </span>
                  <QuantityInput
                    bare
                    min={0}
                    max={l.qty}
                    step={1}
                    aria-label={t('store.in.qty')}
                    value={String(qty[l.model] ?? l.qty)}
                    onChange={(value) => {
                      const n = Number(value);
                      if (Number.isInteger(n) && n >= 0 && n <= l.qty) setQty((s) => ({ ...s, [l.model]: n }));
                    }}
                    className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent"
                  />
                </li>
              ))}
            </ul>
            <Field label={t('stk.site.note')} htmlFor="site-note" required={short}>
              <Textarea id="site-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </Field>
          </div>
        )}
      </Dialog>
    </Card>
  );
}
