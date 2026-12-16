import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { PlusIcon, RouteIcon, XIcon } from 'lucide-react';
import { z } from 'zod';
import type { CatalogProduct } from '../../../types/domain';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { itemLinkKeys } from '../../../lib/api/queryKeys';
import { mayCall } from '../../../lib/accessPolicy';
import { optionalText, text } from '../../../lib/validation';
import { usePermission } from '../../../hooks/usePermission';
import { useEmployeeById } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Skeleton } from '../../../components/ui/Skeleton';
import { presalesRepository } from '../repository';

const addSchema = z.object({ materialId: text(), note: optionalText() });

/**
 * PRE-03: the item code and store item a catalog material is linked to, its approved alternatives (with who approved
 * each and when; the Technical Manager adds and removes them) and the trace of its code across documents.
 */
export function MaterialAlternatives({ material, catalog }: { material: CatalogProduct; catalog: CatalogProduct[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const [adding, setAdding] = useState(false);
  const [tracing, setTracing] = useState(false);
  const save = useCommand(presalesRepository.saveMaterialAlternatives);
  const mayApprove = mayCall(role, 'presales', 'saveMaterialAlternatives', false);
  const mayTrace = mayCall(role, 'presales', 'traceItem', true);
  const list = material.alternatives ?? [];
  const nameOf = (id: string) => {
    const m = catalog.find((p) => p.id === id);
    return m ? `${f.l(m.name)} · ${m.brand} ${m.model}` : id;
  };
  const store = (next: { materialId: string; note?: string }[], close?: () => void) =>
    save.mutate(
      { id: material.id, alternatives: next },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          close?.();
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  const kept = list.map((a) => ({ materialId: a.materialId, note: a.note }));

  return (
    <div className="space-y-3 text-[13px]">
      <p className="text-xs text-fg-subtle">
        {material.itemId ? t('itemMaster.sharedHint') : t('itemMaster.notLinked')}
        {mayTrace && material.sku && (
          <Button size="xs" variant="ghost" icon={<RouteIcon />} onClick={() => setTracing((v) => !v)}>
            {t('itemMaster.trace.button')}
          </Button>
        )}
      </p>
      {tracing && material.sku && <ItemTracePanel sku={material.sku} />}
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-medium">{t('itemMaster.alt.title')}</h4>
        {mayApprove && (
          <Button size="xs" variant="ghost" icon={<PlusIcon />} onClick={() => setAdding(true)}>
            {t('itemMaster.alt.add')}
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-fg-subtle">{t('itemMaster.alt.none')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {list.map((a) => (
            <li key={a.materialId} className="flex items-start justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate">{nameOf(a.materialId)}</span>
                {a.note && <span className="block text-xs text-fg-subtle">{a.note}</span>}
                <span className="block text-xs text-fg-subtle">
                  {t('itemMaster.alt.approvedBy', {
                    name: f.l(employeeById(a.approvedBy)?.name) || a.approvedBy,
                    date: f.date(a.approvedAt)
                  })}
                </span>
              </span>
              {mayApprove && (
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<XIcon />}
                  aria-label={t('itemMaster.alt.remove')}
                  loading={save.isPending}
                  onClick={() => store(kept.filter((k) => k.materialId !== a.materialId))}
                >
                  {t('itemMaster.alt.remove')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <FormDialog
          schema={addSchema}
          serverError={save.error}
          open
          onClose={() => setAdding(false)}
          title={t('itemMaster.alt.add')}
          description={`${material.brand} · ${material.model}`}
          submitLabel={t('common.save')}
          busy={save.isPending}
          fields={[
            {
              name: 'materialId',
              label: t('itemMaster.alt.item'),
              type: 'select',
              required: true,
              full: true,
              options: catalog
                .filter((p) => p.id !== material.id && !list.some((a) => a.materialId === p.id))
                .map((p) => ({ value: p.id, label: `${f.l(p.name)} · ${p.brand} ${p.model}` }))
            },
            { name: 'note', label: t('itemMaster.alt.note'), type: 'textarea', full: true }
          ]}
          onSubmit={(v) =>
            store([...kept, { materialId: v.materialId, note: v.note || undefined }], () => setAdding(false))
          }
        />
      )}
    </div>
  );
}

/** PRE-03: the documents whose lines carry an item code: BOQs, quotations, projects, requests and orders. */
export function ItemTracePanel({ sku }: { sku: string }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: [...itemLinkKeys.detail(sku), 'trace'],
    queryFn: ({ signal }) => presalesRepository.traceItem({ sku }, signal)
  });
  if (isLoading) return <Skeleton className="h-16 w-full" />;
  if (!data) return null;
  const groups = (['boqs', 'quotations', 'projects', 'materialRequests', 'purchaseOrders'] as const).filter(
    (k) => data[k].length > 0
  );
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="mb-1 font-mono text-xs">{data.sku}</p>
      {groups.length === 0 ? (
        <p className="text-fg-subtle">{t('itemMaster.trace.none')}</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {groups.map((k) => (
            <div key={k} className="contents">
              <dt className="text-fg-subtle">{t(`itemMaster.trace.${k}`)}</dt>
              <dd className="font-mono text-xs">{data[k].join(', ')}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
