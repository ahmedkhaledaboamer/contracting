import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LinkIcon, PackagePlusIcon, Unlink2Icon } from 'lucide-react';
import { z } from 'zod';
import { useCommand, useList } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { itemLinkKeys } from '../../../lib/api/queryKeys';
import { mayCall } from '../../../lib/accessPolicy';
import { optionalText, text } from '../../../lib/validation';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { usePermission } from '../../../hooks/usePermission';
import { useCatalogList } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { storeRepository } from '../../store/repository';
import { presalesRepository } from '../repository';
import type { ItemLinkRow } from '../../items/engine';

const linkSchema = z.object({ itemId: text() });
const itemSchema = z.object({ sku: optionalText(), minStock: optionalText() });

/**
 * PRE-03: the "link items" review. Catalog materials without a store item and store items without a catalog
 * material: link a pair (the material takes the store item's code and shared fields, a pair with the same model is
 * suggested), or create the counterpart on the other side. Linked materials can be unlinked from here too.
 */
export function ItemLinksPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const { data, isLoading } = useList(itemLinkKeys.list(), presalesRepository.listItemLinks);
  const catalog = useCatalogList();
  const link = useCommand(presalesRepository.linkItem);
  const fromItem = useCommand(presalesRepository.createMaterialFromItem);
  const fromMaterial = useCommand(storeRepository.createItemFromMaterial);
  const [linking, setLinking] = useState<ItemLinkRow | null>(null);
  const [creatingItem, setCreatingItem] = useState<ItemLinkRow | null>(null);
  const mayLink = mayCall(role, 'presales', 'linkItem', false);
  const mayCreateMaterial = mayCall(role, 'presales', 'createMaterialFromItem', false);
  const mayCreateItem = mayCall(role, 'store', 'createItemFromMaterial', false);
  const done = (close?: () => void) => ({
    onSuccess: () => {
      toast.success(t('common.updated'));
      close?.();
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  });
  const label = (r: ItemLinkRow) => `${f.l(r.name)} · ${r.brand} ${r.model}`;
  const suggested = (materialId: string) => data?.suggestions.find((s) => s.materialId === materialId)?.itemId;
  const linked = catalog.filter((m) => m.itemId);

  const row = (r: ItemLinkRow, actions: React.ReactNode, hint?: string) => (
    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 text-[13px]">
      <span className="min-w-0">
        <span className="block truncate">{f.l(r.name)}</span>
        <span className="block font-mono text-xs text-fg-subtle">
          {[r.sku, r.brand, r.model].filter(Boolean).join(' · ')}
        </span>
        {hint && <span className="block text-xs text-accent">{hint}</span>}
      </span>
      <span className="flex flex-wrap gap-1">{actions}</span>
    </li>
  );

  return (
    <div className={page}>
      <PageHeader title={t('itemMaster.links.title')} description={t('itemMaster.links.subtitle')} />
      {isLoading || !data ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title={t('itemMaster.links.materials')} subtitle={f.number(data.materials.length)} />
            {data.materials.length === 0 ? (
              <EmptyState icon={LinkIcon} title={t('itemMaster.links.allLinked')} />
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {data.materials.map((m) => {
                  const itemId = suggested(m.id);
                  const item = data.items.find((i) => i.id === itemId);
                  return row(
                    m,
                    <>
                      {mayLink && item && (
                        <Button
                          size="xs"
                          variant="primary"
                          icon={<LinkIcon />}
                          loading={link.isPending}
                          onClick={() => link.mutate({ materialId: m.id, itemId: item.id }, done())}
                        >
                          {t('itemMaster.links.linkSuggested')}
                        </Button>
                      )}
                      {mayLink && (
                        <Button size="xs" variant="ghost" icon={<LinkIcon />} onClick={() => setLinking(m)}>
                          {t('itemMaster.links.link')}
                        </Button>
                      )}
                      {mayCreateItem && (
                        <Button size="xs" variant="ghost" icon={<PackagePlusIcon />} onClick={() => setCreatingItem(m)}>
                          {t('itemMaster.links.createItem')}
                        </Button>
                      )}
                    </>,
                    item ? t('itemMaster.links.sameModel', { sku: item.sku }) : undefined
                  );
                })}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title={t('itemMaster.links.items')} subtitle={f.number(data.items.length)} />
            {data.items.length === 0 ? (
              <EmptyState icon={LinkIcon} title={t('itemMaster.links.allLinked')} />
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {data.items.map((i) =>
                  row(
                    i,
                    mayCreateMaterial && (
                      <Button
                        size="xs"
                        variant="ghost"
                        icon={<PackagePlusIcon />}
                        loading={fromItem.isPending}
                        onClick={() => fromItem.mutate({ itemId: i.id }, done())}
                      >
                        {t('itemMaster.links.createMaterial')}
                      </Button>
                    )
                  )
                )}
              </ul>
            )}
          </Card>
          {mayLink && linked.length > 0 && (
            <Card className="xl:col-span-2">
              <CardHeader title={t('itemMaster.links.linked')} subtitle={f.number(linked.length)} />
              <ul className="max-h-80 divide-y divide-line overflow-y-auto border-t border-line">
                {linked.map((m) =>
                  row(
                    { id: m.id, sku: m.sku, system: m.system, name: m.name, brand: m.brand, model: m.model },
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<Unlink2Icon />}
                      loading={link.isPending}
                      onClick={() => link.mutate({ materialId: m.id, itemId: null }, done())}
                    >
                      {t('itemMaster.links.unlink')}
                    </Button>
                  )
                )}
              </ul>
            </Card>
          )}
        </div>
      )}

      {linking && data && (
        <FormDialog
          schema={linkSchema}
          serverError={link.error}
          open
          onClose={() => setLinking(null)}
          title={t('itemMaster.links.link')}
          description={label(linking)}
          submitLabel={t('itemMaster.links.link')}
          busy={link.isPending}
          fields={[
            {
              name: 'itemId',
              label: t('itemMaster.links.item'),
              type: 'select',
              required: true,
              full: true,
              hint: t('itemMaster.links.linkHint'),
              options: data.items.map((i) => ({ value: i.id, label: `${i.sku} · ${label(i)}` }))
            }
          ]}
          onSubmit={(v) =>
            link.mutate(
              { materialId: linking.id, itemId: v.itemId },
              done(() => setLinking(null))
            )
          }
        />
      )}
      {creatingItem && (
        <FormDialog
          schema={itemSchema}
          serverError={fromMaterial.error}
          open
          onClose={() => setCreatingItem(null)}
          title={t('itemMaster.links.createItem')}
          description={label(creatingItem)}
          submitLabel={t('common.add')}
          busy={fromMaterial.isPending}
          fields={[
            ...(creatingItem.sku
              ? []
              : [{ name: 'sku', label: t('itemMaster.sku'), hint: t('itemMaster.links.skuHint'), full: true }]),
            { name: 'minStock', label: t('itemMaster.links.minStock'), type: 'quantity' as const }
          ]}
          onSubmit={(v) =>
            fromMaterial.mutate(
              {
                materialId: creatingItem.id,
                sku: v.sku || undefined,
                minStock: v.minStock ? Number(v.minStock) : undefined
              },
              done(() => setCreatingItem(null))
            )
          }
        />
      )}
    </div>
  );
}
