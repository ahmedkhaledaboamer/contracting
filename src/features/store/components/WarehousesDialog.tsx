import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PencilIcon, PlusIcon } from 'lucide-react';
import type { Warehouse } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useEmployeeList, useWarehouseList } from '../../../hooks/useLookups';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { warehouseSchema } from '../schemas';
import { cities } from '../../../config/cities';
import { storeRepository } from '../repository';

/** Warehouses are added, renamed and closed here, without code. */
export function WarehousesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const warehouses = useWarehouseList();
  const employees = useEmployeeList();
  const create = useCommand(storeRepository.createWarehouse);
  const update = useCommand(storeRepository.updateWarehouse);
  const [editing, setEditing] = useState<Warehouse | 'new' | null>(null);
  const w = editing === 'new' ? null : editing;
  return (
    <>
      <Dialog
        open={open && editing === null}
        onClose={onClose}
        title={t('store.inv.warehouses')}
        footer={
          <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setEditing('new')}>
            {t('common.add')}
          </Button>
        }
      >
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {warehouses.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 truncate">{f.l(x.name)}</span>
              {x.isDefault && <Badge>{t('stk.wh.default')}</Badge>}
              {x.active === false && <Badge>{t('stk.wh.closed')}</Badge>}
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('stk.wh.edit', { name: f.l(x.name) })}
                onClick={() => setEditing(x)}
              >
                <PencilIcon />
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>
      <FormDialog
        key={w?.id ?? 'new'}
        schema={warehouseSchema}
        serverError={w ? update.error : create.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={w ? t('stk.wh.edit', { name: f.l(w.name) }) : t('stk.wh.new')}
        submitLabel={t('common.save')}
        busy={create.isPending || update.isPending}
        initial={
          w
            ? {
                nameEn: w.name.en,
                nameAr: w.name.ar,
                manager: w.manager ?? '',
                active: w.active === false ? 'no' : 'yes',
                cities: w.cities ?? [],
                isDefault: w.isDefault ? 'yes' : 'no'
              }
            : { manager: '', active: 'yes', cities: [], isDefault: 'no' }
        }
        fields={[
          { name: 'nameEn', label: t('stk.wh.nameEn'), required: true },
          { name: 'nameAr', label: t('stk.wh.nameAr'), required: true },
          {
            name: 'manager',
            label: t('stk.wh.manager'),
            type: 'select',
            options: employees.map((x) => ({ value: x.id, label: f.l(x.name) }))
          },
          {
            name: 'active',
            label: t('stk.wh.active'),
            type: 'select',
            hint: t('stk.wh.activeHint'),
            options: [
              { value: 'yes', label: t('opsForms.yes') },
              { value: 'no', label: t('opsForms.no') }
            ]
          },
          {
            name: 'cities',
            label: t('stk.wh.cities'),
            type: 'multiselect',
            full: true,
            hint: t('stk.wh.citiesHint'),
            options: cities.map((c) => ({ value: c.id, label: f.l(c.name) }))
          },
          {
            name: 'isDefault',
            label: t('stk.wh.isDefault'),
            type: 'select',
            hint: t('stk.wh.defaultHint'),
            options: [
              { value: 'yes', label: t('opsForms.yes') },
              { value: 'no', label: t('opsForms.no') }
            ]
          }
        ]}
        onSubmit={(v) => {
          const input = {
            name: { en: v.nameEn, ar: v.nameAr },
            manager: v.manager || undefined,
            active: v.active === 'yes',
            cities: v.cities,
            isDefault: v.isDefault === 'yes'
          };
          const done = {
            onSuccess: () => {
              toast.success(t('common.updated'));
              setEditing(null);
            },
            onError: (e: unknown) => toast.error(errorText(t, e))
          };
          if (w) update.mutate({ id: w.id, ...input }, done);
          else create.mutate(input, done);
        }}
      />
    </>
  );
}
