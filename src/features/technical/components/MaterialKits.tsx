import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { MaterialKit } from '../../../types/operations';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { useMaterialKits } from '../../operations/api';
import { technicalRepository } from '../repository';

/** STR-03: ready lists of materials, added to a request in one step; `lines` is what the request holds now. */
export function MaterialKits({
  lines,
  onAdd
}: {
  lines: MaterialKit['lines'];
  onAdd: (lines: MaterialKit['lines']) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const reads = mayCall(role, 'technical', 'listMaterialKits', true);
  const manages = reads && mayCall(role, 'technical', 'saveMaterialKits', false);
  const kits = useMaterialKits({ enabled: reads }).data ?? [];
  const save = useCommand(technicalRepository.saveMaterialKits);
  const [kitId, setKitId] = useState('');
  const [name, setName] = useState('');
  const kit = kits.find((k) => k.id === kitId);
  if (!reads || (!kits.length && !manages)) return null;
  const store = (next: (Omit<MaterialKit, 'id'> & { id?: string })[]) =>
    save.mutate(
      { kits: next },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          setName('');
          setKitId('');
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {kits.length > 0 && (
        <>
          <Select
            aria-label={t('stk.kit.pick')}
            className="w-52"
            value={kitId}
            onChange={(e) => setKitId(e.target.value)}
          >
            <option value="">{t('stk.kit.pick')}</option>
            {kits.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} ({f.number(k.lines.length)})
              </option>
            ))}
          </Select>
          <Button size="sm" disabled={!kit} onClick={() => kit && onAdd(kit.lines)}>
            {t('stk.kit.add')}
          </Button>
          {manages && (
            <Button
              size="sm"
              variant="ghost"
              disabled={!kit}
              loading={save.isPending}
              onClick={() => store(kits.filter((k) => k.id !== kitId))}
            >
              {t('stk.kit.remove')}
            </Button>
          )}
        </>
      )}
      {manages && lines.length > 0 && (
        <>
          <Input
            aria-label={t('stk.kit.name')}
            placeholder={t('stk.kit.name')}
            className="w-44"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            size="sm"
            disabled={name.trim().length < 2}
            loading={save.isPending}
            onClick={() => store([...kits, { name: name.trim(), lines }])}
          >
            {t('stk.kit.save')}
          </Button>
        </>
      )}
    </div>
  );
}
