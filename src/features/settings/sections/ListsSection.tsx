import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { GripVerticalIcon, LockIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import type { FixedListId, ListItem, ListItemChanges } from '../../../types/settings';
import { fixedListDefs, stageKinds, stageRequirements, type FixedListDef } from '../../../config/fixedLists';
import { useFixedLists } from '../../../hooks/useFixedLists';
import { errorText } from '../../../lib/api/errorText';
import { cn } from '../../../lib/cn';
import { Tabs } from '../../../components/ui/Tabs';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { Tooltip } from '../../../components/ui/Tooltip';
import { SettingsCard } from '../components/SettingsCard';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { ActiveSwitch } from '../components/ActiveSwitch';
import { moveItem } from '../listsEngine';
import {
  useAddListItem,
  useCanEditSettings,
  useRemoveListItem,
  useReorderList,
  useUpdateListItem
} from '../useSettingsApi';

const DEFAULT_COLOR = '#64748b';

/** Settings › Fixed lists: every pick list in the system, one tab each. */
export default function ListsSection() {
  const { t } = useTranslation();
  const lists = useFixedLists();
  const [tab, setTab] = useState<FixedListId>('pipelineStages');
  const canEdit = useCanEditSettings('updateListItem');
  const def = fixedListDefs.find((d) => d.id === tab) ?? fixedListDefs[0];

  return (
    <div className="space-y-4">
      {!canEdit && <ReadOnlyNotice reason={t('settings.lists.readOnly')} />}
      <SettingsCard title={t('settings.section.lists.title')} description={t('settings.lists.description')}>
        <Tabs
          tabs={fixedListDefs.map((d) => ({
            id: d.id,
            label: t(`settings.lists.tab.${d.id}`),
            count: lists[d.id].length
          }))}
          value={tab}
          onChange={setTab}
        />
        <p className="mt-3 text-sm text-fg-muted">{t(`settings.lists.hint.${tab}`)}</p>
        <ListTable key={tab} def={def} items={lists[tab]} canEdit={canEdit} />
        <p className="mt-3 text-xs text-fg-subtle">{t('settings.lists.inactiveNote')}</p>
      </SettingsCard>
    </div>
  );
}

function ListTable({ def, items, canEdit }: { def: FixedListDef; items: ListItem[]; canEdit: boolean }) {
  const { t } = useTranslation();
  const reorder = useReorderList();
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    const next = moveItem(items, from, to);
    if (next === items) return;
    reorder.mutate(
      { list: def.id, ids: next.map((i) => i.id) },
      { onError: (error) => toast.error(errorText(t, error)) }
    );
  };
  const onDrop = (event: DragEvent, to: number) => {
    event.preventDefault();
    if (dragging !== null) move(dragging, to);
    setDragging(null);
    setOver(null);
  };
  const onHandleKey = (event: KeyboardEvent, index: number) => {
    if (event.key === 'ArrowUp' && index > 0) {
      event.preventDefault();
      move(index, index - 1);
    }
    if (event.key === 'ArrowDown' && index < items.length - 1) {
      event.preventDefault();
      move(index, index + 1);
    }
  };

  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-surface-2 text-xs text-fg-subtle">
          <tr>
            <th className="w-10" aria-label={t('settings.lists.col.order')} />
            <th className="px-3 py-2 text-start font-medium">{t('settings.lists.col.name')}</th>
            {def.stage && (
              <>
                <th className="px-3 py-2 text-start font-medium">
                  {t('settings.lists.col.kind')} / {t('settings.lists.col.requires')}
                </th>
                <th className="px-3 py-2 text-start font-medium">{t('settings.lists.col.probability')}</th>
              </>
            )}
            {def.color && <th className="px-3 py-2 text-start font-medium">{t('settings.lists.col.color')}</th>}
            {def.decimals && <th className="px-3 py-2 text-start font-medium">{t('settings.lists.col.decimals')}</th>}
            <th className="px-3 py-2 text-start font-medium">{t('settings.lists.col.active')}</th>
            {def.extensible && <th className="w-12" aria-label={t('settings.lists.col.actions')} />}
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <ItemRow
              key={item.id}
              def={def}
              item={item}
              canEdit={canEdit}
              dragging={dragging === index}
              dropTarget={over === index && dragging !== null && dragging !== index}
              onDragStart={() => setDragging(index)}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(index);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
              onDrop={(event) => onDrop(event, index)}
              onHandleKey={(event) => onHandleKey(event, index)}
            />
          ))}
        </tbody>
      </table>
      <NewItemRow def={def} canEdit={canEdit} />
    </div>
  );
}

function ItemRow({
  def,
  item,
  canEdit,
  dragging,
  dropTarget,
  onDragStart,
  onDragOver,
  onDragEnd,
  onDrop,
  onHandleKey
}: {
  def: FixedListDef;
  item: ListItem;
  canEdit: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onDragStart: () => void;
  onDragOver: (event: DragEvent) => void;
  onDragEnd: () => void;
  onDrop: (event: DragEvent) => void;
  onHandleKey: (event: KeyboardEvent) => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateListItem();
  const remove = useRemoveListItem();
  const [probability, setProbability] = useState(String(item.probability ?? 0));
  const [color, setColor] = useState(item.color ?? DEFAULT_COLOR);
  const readOnly = canEdit ? undefined : t('settings.lists.readOnly');
  const name = item.label.en;

  const save = (changes: ListItemChanges) =>
    update.mutate({ list: def.id, id: item.id, ...changes }, { onError: (error) => toast.error(errorText(t, error)) });
  const saveName = (lang: 'en' | 'ar', value: string) => {
    if (value.trim() === item.label[lang]) return;
    save({ label: { ...item.label, [lang]: value } });
  };
  const builtInReason = item.builtIn ? t('settings.lists.builtInKind') : readOnly;

  return (
    <tr
      data-testid={`list-item-${item.id}`}
      draggable={canEdit}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDrop={onDrop}
      className={cn(
        'border-t border-line',
        !item.active && 'bg-surface-2/60 text-fg-muted',
        dragging && 'opacity-50',
        dropTarget && 'border-t-2 border-t-accent'
      )}
    >
      <td className="px-2 py-2 text-center">
        <button
          type="button"
          aria-label={t('settings.lists.drag', { name })}
          title={t('settings.lists.dragHint')}
          disabled={!canEdit}
          onKeyDown={onHandleKey}
          className="cursor-grab rounded p-1 text-fg-subtle hover:bg-surface-2 hover:text-fg disabled:cursor-default disabled:opacity-40"
        >
          <GripVerticalIcon className="size-4" />
        </button>
      </td>
      <td className="px-3 py-2">
        <div className={cn('flex gap-2', def.stage ? 'flex-col' : 'flex-wrap items-center')}>
          <div className="flex items-center gap-2">
            {def.color && (
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
            )}
            <Input
              key={item.label.en}
              defaultValue={item.label.en}
              aria-label={t('settings.lists.col.nameEn')}
              disabled={!canEdit}
              onBlur={(e) => saveName('en', e.target.value)}
              className={cn('h-8', def.stage ? 'w-40' : 'w-44')}
            />
            {item.builtIn && (
              <Tooltip content={t('settings.lists.builtInHint')}>
                <Badge tone="neutral" className="gap-1">
                  <LockIcon className="size-3" aria-label={def.stage ? t('settings.lists.builtIn') : undefined} />
                  {!def.stage && t('settings.lists.builtIn')}
                </Badge>
              </Tooltip>
            )}
          </div>
          <Input
            key={item.label.ar}
            dir="rtl"
            defaultValue={item.label.ar}
            aria-label={t('settings.lists.col.nameAr')}
            disabled={!canEdit}
            onBlur={(e) => saveName('ar', e.target.value)}
            className={cn('h-8', def.stage ? 'ms-[18px] w-40' : 'w-44')}
          />
        </div>
      </td>
      {def.stage && (
        <>
          <td className="px-3 py-2">
            <Select
              aria-label={t('settings.lists.col.kind')}
              value={item.kind ?? 'open'}
              disabled={Boolean(builtInReason)}
              title={builtInReason}
              onChange={(e) => save({ kind: e.target.value as ListItem['kind'] })}
              className="h-8 w-40"
            >
              {stageKinds.map((k) => (
                <option key={k} value={k}>
                  {t(`settings.lists.kind.${k}`)}
                </option>
              ))}
            </Select>
            <Select
              wrapperClassName="mt-2"
              aria-label={t('settings.lists.col.requires')}
              value={item.requires ?? 'none'}
              disabled={Boolean(builtInReason)}
              title={builtInReason}
              onChange={(e) => save({ requires: e.target.value as ListItem['requires'] })}
              className="h-8 w-40"
            >
              {stageRequirements.map((r) => (
                <option key={r} value={r}>
                  {t(`settings.lists.requires.${r}`)}
                </option>
              ))}
            </Select>
          </td>
          <td className="px-3 py-2">
            <div className="flex w-32 items-center gap-2">
              <NumberInput
                value={probability}
                onChange={setProbability}
                aria-label={t('settings.lists.probabilityOf', { name })}
                disabled={!canEdit || item.kind === 'won' || item.kind === 'lost'}
                title={item.kind === 'won' || item.kind === 'lost' ? t('settings.lists.probabilityFixed') : undefined}
                max={100}
                onBlur={() => {
                  const v = Math.min(100, Math.max(0, Number(probability) || 0));
                  setProbability(String(v));
                  if (v !== item.probability) save({ probability: v });
                }}
                className="h-8 w-14 text-end"
              />
              <ProgressBar value={Number(probability) || 0} label={t('settings.lists.col.probability')} />
            </div>
          </td>
        </>
      )}
      {def.color && (
        <td className="px-3 py-2">
          <input
            type="color"
            value={color}
            aria-label={t('settings.lists.colorOf', { name })}
            disabled={!canEdit}
            onChange={(e) => setColor(e.target.value)}
            onBlur={() => color !== item.color && save({ color })}
            className="h-8 w-10 cursor-pointer rounded-md border border-line bg-surface p-0.5 disabled:cursor-not-allowed"
          />
        </td>
      )}
      {def.decimals && (
        <td className="px-3 py-2">
          <Select
            value={String(item.decimals ?? 0)}
            aria-label={t('settings.lists.decimalsOf', { name })}
            disabled={!canEdit}
            title={t('settings.lists.decimalsHint')}
            onChange={(e) => save({ decimals: Number(e.target.value) })}
            className="h-8 w-20"
          >
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </td>
      )}
      <td className="px-3 py-2">
        <ActiveSwitch
          checked={item.active}
          label={t('settings.lists.activeOf', { name })}
          disabledReason={readOnly ?? (item.required && item.active ? t('settings.lists.requiredHint') : undefined)}
          onChange={(active) => save({ active })}
        />
      </td>
      {def.extensible && (
        <td className="px-2 py-2 text-end">
          {!item.builtIn && (
            <Button
              size="iconSm"
              variant="ghost"
              icon={<Trash2Icon />}
              aria-label={t('settings.lists.deleteOf', { name })}
              disabledReason={readOnly}
              onClick={() =>
                remove.mutate(
                  { list: def.id, id: item.id },
                  {
                    onSuccess: () => toast.success(t('settings.lists.deleted', { name })),
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            />
          )}
        </td>
      )}
    </tr>
  );
}

function NewItemRow({ def, canEdit }: { def: FixedListDef; canEdit: boolean }) {
  const { t } = useTranslation();
  const add = useAddListItem();
  const [en, setEn] = useState('');
  const [ar, setAr] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const reason = !canEdit
    ? t('settings.lists.readOnly')
    : !def.extensible
      ? t('settings.lists.fixedList')
      : !en.trim()
        ? t('settings.lists.nameFirst')
        : undefined;
  const submit = () => {
    if (reason) return;
    add.mutate(
      { list: def.id, label: { en, ar }, color: def.color ? color : undefined },
      {
        onSuccess: () => {
          toast.success(t('settings.lists.added', { name: en.trim() }));
          setEn('');
          setAr('');
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  };
  return (
    <form
      className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        value={en}
        onChange={(e) => setEn(e.target.value)}
        placeholder={t(`settings.lists.new.${def.id}`)}
        aria-label={t(`settings.lists.new.${def.id}`)}
        disabled={!canEdit || !def.extensible}
        className="h-8 w-56"
      />
      <Input
        value={ar}
        dir="rtl"
        onChange={(e) => setAr(e.target.value)}
        placeholder={t('settings.lists.newAr')}
        aria-label={t('settings.lists.newAr')}
        disabled={!canEdit || !def.extensible}
        className="h-8 w-48"
      />
      {def.color && (
        <input
          type="color"
          value={color}
          aria-label={t('settings.lists.col.color')}
          disabled={!canEdit || !def.extensible}
          onChange={(e) => setColor(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded-md border border-line bg-surface p-0.5 disabled:cursor-not-allowed"
        />
      )}
      <Button
        type="submit"
        size="sm"
        variant="primary"
        icon={<PlusIcon />}
        loading={add.isPending}
        disabledReason={reason}
      >
        {t('settings.lists.add')}
      </Button>
      {!def.extensible && <span className="text-xs text-fg-subtle">{t('settings.lists.fixedList')}</span>}
    </form>
  );
}
