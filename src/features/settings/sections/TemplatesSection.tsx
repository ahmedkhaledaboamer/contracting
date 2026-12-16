import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  AlertTriangleIcon,
  FileTextIcon,
  MailIcon,
  MessageSquareIcon,
  PlusIcon,
  SaveIcon,
  SearchIcon,
  SendIcon,
  StarIcon
} from 'lucide-react';
import type {
  MessageTemplate,
  TemplateChannel,
  TemplateInput,
  TemplateSample,
  TemplateUse
} from '../../../types/settings';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { cn } from '../../../lib/cn';
import { Tabs } from '../../../components/ui/Tabs';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import { SettingsCard } from '../components/SettingsCard';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { ActiveSwitch } from '../components/ActiveSwitch';
import {
  renderTemplate,
  smsLength,
  type RenderedPart,
  templateUses,
  templateVariables,
  variablesIn
} from '../templateEngine';
import {
  useCanEditSettings,
  useCreateTemplate,
  useSendTestTemplate,
  useTemplateSamples,
  useTemplates,
  useUpdateTemplate
} from '../useSettingsApi';
import { useFeature } from '../../../hooks/useLookups';

const channels: TemplateChannel[] = ['email', 'sms', 'document'];
const demoLink: Partial<Record<TemplateUse, string>> = {
  signingLink: '/sign/demo-sign',
  handoverLink: '/handover/demo-handover'
};
const channelIcon = { email: MailIcon, sms: MessageSquareIcon, document: FileTextIcon };
type Lang = 'en' | 'ar';

const blank = (channel: TemplateChannel): TemplateInput => ({
  channel,
  usedFor: templateUses[channel][0],
  name: '',
  subject: channel === 'email' ? { en: '', ar: '' } : undefined,
  body: { en: '', ar: '' },
  isDefault: false,
  active: true
});

const toInput = ({ channel, usedFor, name, subject, body, isDefault, active }: MessageTemplate): TemplateInput => ({
  channel,
  usedFor,
  name,
  subject: channel === 'email' ? (subject ?? { en: '', ar: '' }) : undefined,
  body,
  isDefault,
  active
});

/** Settings › Templates: email and SMS messages the system sends, and the texts printed on documents. */
export default function TemplatesSection() {
  const { t } = useTranslation();
  const canEdit = useCanEditSettings('updateTemplate');
  const { data: templates, isLoading } = useTemplates();
  const { data: samples } = useTemplateSamples();
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const sendTest = useSendTestTemplate();

  const [channel, setChannel] = useState<TemplateChannel>('email');
  const [search, setSearch] = useState('');
  // `null` opens the first template of the channel; 'new' is a template not saved yet.
  const [selection, setSelection] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<MessageTemplate | null>(null);
  const [edits, setEdits] = useState<{ key: string; draft: TemplateInput } | null>(null);
  const [lang, setLang] = useState<Lang>('en');
  const [sampleId, setSampleId] = useState('');
  const [highlight, setHighlight] = useState(true);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const ofChannel = (templates ?? []).filter((x) => x.channel === channel);
  const selected =
    selection === 'new'
      ? undefined
      : (ofChannel.find((x) => x.id === selection) ??
        (lastSaved?.id === selection && lastSaved?.channel === channel ? lastSaved : undefined) ??
        (selection === null ? ofChannel[0] : undefined));
  const selectedId = selected?.id ?? null;
  const key = selectedId ?? `new:${channel}`;
  const base = selected ? toInput(selected) : blank(channel);
  const draft = edits?.key === key ? edits.draft : base;
  const setDraft = (change: (d: TemplateInput) => TemplateInput) => setEdits({ key, draft: change(draft) });
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const readOnly = canEdit ? undefined : t('settings.templates.readOnly');

  const open = (template: MessageTemplate) => {
    setSelection(template.id);
    setEdits(null);
  };
  const setSelectedId = (id: string | null) => {
    setSelection(id);
    setEdits(null);
  };

  const sample = samples?.find((s) => s.id === sampleId) ?? samples?.[0];

  const save = () => {
    if (!canEdit) return;
    const after = {
      onSuccess: (saved: MessageTemplate) => {
        toast.success(t('settings.templates.saved', { name: saved.name }));
        setLastSaved(saved);
        open(saved);
      },
      onError: (error: unknown) => toast.error(errorText(t, error))
    };
    if (selectedId) update.mutate({ id: selectedId, ...draft }, after);
    else create.mutate(draft, after);
  };
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const insertVariable = (name: string) => {
    const token = `{{${name}}}`;
    const el = bodyRef.current;
    const text = draft.body[lang];
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + token + text.slice(end);
    setDraft((d) => ({ ...d, body: { ...d.body, [lang]: next } }));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const unknown = variablesIn(`${draft.subject?.[lang] ?? ''} ${draft.body[lang]}`).filter(
    (v) => !(templateVariables as readonly string[]).includes(v)
  );
  const sms = draft.channel === 'sms' ? smsLength(draft.body[lang]) : null;
  const saveReason =
    readOnly ??
    (!draft.name.trim() ? t('settings.templates.nameFirst') : !dirty ? t('settings.templates.noChanges') : undefined);
  // With SMS off (Settings › Features) an SMS template is the text shared by hand on WhatsApp: nothing to test-send.
  const smsOn = useFeature('sms');
  const testReason =
    readOnly ??
    (draft.channel === 'document'
      ? t('settings.templates.testDocument')
      : draft.channel === 'sms' && !smsOn
        ? t('settings.templates.smsOff')
        : !selectedId || dirty
          ? t('settings.templates.saveFirst')
          : undefined);

  return (
    <div className="space-y-4">
      {!canEdit && <ReadOnlyNotice reason={t('settings.templates.readOnly')} />}
      <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)] 2xl:grid-cols-[280px_minmax(0,1fr)_minmax(0,1fr)]">
        <TemplateList
          templates={templates}
          isLoading={isLoading}
          channel={channel}
          onChannel={(c) => {
            setChannel(c);
            setSelectedId(null);
          }}
          search={search}
          onSearch={setSearch}
          selectedId={selectedId}
          onOpen={open}
          canEdit={canEdit}
          onNew={() => setSelectedId('new')}
        />

        <SettingsCard
          title={selectedId ? t('settings.templates.editTitle') : t('settings.templates.newTitle')}
          description={t(`settings.templates.channelHint.${draft.channel}`)}
          actions={
            <SegmentedControl
              ariaLabel={t('settings.templates.language')}
              value={lang}
              onChange={setLang}
              options={[
                { value: 'en', label: t('settings.templates.english') },
                { value: 'ar', label: t('settings.templates.arabic') }
              ]}
            />
          }
        >
          <div className="space-y-4">
            <Field label={t('settings.templates.name')} htmlFor="tpl-name" required>
              <Input
                id="tpl-name"
                value={draft.name}
                disabled={!canEdit}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </Field>
            <Field label={t('settings.templates.usedFor')} htmlFor="tpl-use">
              <Select
                id="tpl-use"
                value={draft.usedFor}
                disabled={!canEdit}
                onChange={(e) => setDraft((d) => ({ ...d, usedFor: e.target.value as TemplateUse }))}
              >
                {templateUses[draft.channel].map((u) => (
                  <option key={u} value={u}>
                    {t(`settings.templates.use.${u}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {draft.channel === 'email' && (
              <Field label={t('settings.templates.subject')} htmlFor="tpl-subject" required>
                <Input
                  id="tpl-subject"
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  value={draft.subject?.[lang] ?? ''}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      subject: { ...(d.subject ?? { en: '', ar: '' }), [lang]: e.target.value }
                    }))
                  }
                />
              </Field>
            )}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="tpl-body" className="text-[13px] font-medium text-fg">
                  {t('settings.templates.body')}
                </label>
                <Select
                  aria-label={t('settings.templates.insertVariable')}
                  value=""
                  disabled={!canEdit}
                  onChange={(e) => e.target.value && insertVariable(e.target.value)}
                  className="h-8 text-xs"
                >
                  <option value="">{t('settings.templates.insertVariable')}</option>
                  {templateVariables.map((v) => (
                    <option key={v} value={v}>
                      {`{{${v}}}`} · {t(`settings.templates.var.${v}`)}
                    </option>
                  ))}
                </Select>
              </div>
              <Textarea
                id="tpl-body"
                ref={bodyRef}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                rows={draft.channel === 'sms' ? 5 : 10}
                value={draft.body[lang]}
                disabled={!canEdit}
                onChange={(e) => setDraft((d) => ({ ...d, body: { ...d.body, [lang]: e.target.value } }))}
                className="font-mono text-[13px]"
              />
              <p className="text-xs text-fg-subtle" data-testid="template-count">
                {sms
                  ? t('settings.templates.smsCount', {
                      chars: sms.units,
                      segments: sms.segments,
                      left: sms.remaining
                    }) + (sms.encoding === 'unicode' ? ` · ${t('settings.templates.unicode')}` : '')
                  : t('settings.templates.charCount', { chars: draft.body[lang].length })}
              </p>
              {unknown.length > 0 && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-danger">
                  <AlertTriangleIcon className="size-3.5" />
                  {t('settings.templates.unknownVariables', { names: unknown.map((v) => `{{${v}}}`).join(', ') })}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
              <Button
                size="sm"
                variant={draft.isDefault ? 'soft' : 'outline'}
                icon={<StarIcon className={cn(draft.isDefault && 'fill-current')} />}
                aria-pressed={draft.isDefault}
                disabledReason={readOnly ?? (!draft.active ? t('settings.templates.inactiveDefault') : undefined)}
                onClick={() => setDraft((d) => ({ ...d, isDefault: !d.isDefault }))}
              >
                {draft.isDefault ? t('settings.templates.isDefault') : t('settings.templates.setDefault')}
              </Button>
              <span className="flex items-center gap-2 text-sm">
                <ActiveSwitch
                  checked={draft.active}
                  label={t('settings.templates.active')}
                  disabledReason={readOnly}
                  onChange={(active) => setDraft((d) => ({ ...d, active, isDefault: active ? d.isDefault : false }))}
                />
                {t('settings.templates.active')}
              </span>
              <div className="ms-auto flex gap-2">
                <Button
                  size="sm"
                  icon={<SendIcon />}
                  loading={sendTest.isPending}
                  disabledReason={testReason}
                  onClick={() =>
                    selectedId &&
                    sendTest.mutate(
                      { id: selectedId },
                      {
                        onSuccess: ({ to }) => toast.success(t('settings.templates.testSent', { to })),
                        onError: (error) => toast.error(errorText(t, error))
                      }
                    )
                  }
                >
                  {t('settings.templates.sendTest')}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<SaveIcon />}
                  loading={create.isPending || update.isPending}
                  disabledReason={saveReason}
                  onClick={save}
                  title={t('settings.templates.saveShortcut')}
                >
                  {t('settings.templates.save')}
                </Button>
              </div>
            </div>
          </div>
        </SettingsCard>

        <TemplatePreview
          draft={draft}
          lang={lang}
          samples={samples}
          sample={sample}
          onSample={setSampleId}
          highlight={highlight}
          onHighlight={setHighlight}
        />
      </div>
    </div>
  );
}

function TemplateList({
  templates,
  isLoading,
  channel,
  onChannel,
  search,
  onSearch,
  selectedId,
  onOpen,
  canEdit,
  onNew
}: {
  templates: MessageTemplate[] | undefined;
  isLoading: boolean;
  channel: TemplateChannel;
  onChannel: (c: TemplateChannel) => void;
  search: string;
  onSearch: (v: string) => void;
  selectedId: string | null;
  onOpen: (x: MessageTemplate) => void;
  canEdit: boolean;
  onNew: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = (templates ?? []).filter(
      (x) =>
        x.channel === channel &&
        (!q || x.name.toLowerCase().includes(q) || t(`settings.templates.use.${x.usedFor}`).toLowerCase().includes(q))
    );
    return templateUses[channel]
      .map((use) => ({ use, rows: rows.filter((x) => x.usedFor === use) }))
      .filter((g) => g.rows.length > 0);
  }, [templates, channel, search, t]);

  return (
    <div className="rounded-2xl border border-line bg-elevated lg:row-span-2 2xl:row-span-1">
      <Tabs
        className="px-3 pt-2"
        tabs={channels.map((c) => ({
          id: c,
          label: t(`settings.templates.channel.${c}`),
          count: (templates ?? []).filter((x) => x.channel === c).length
        }))}
        value={channel}
        onChange={onChannel}
      />
      <div className="flex gap-2 p-3">
        <Input
          icon={<SearchIcon />}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t('settings.templates.search')}
          aria-label={t('settings.templates.search')}
          className="h-8"
        />
        <Button
          size="sm"
          variant="primary"
          icon={<PlusIcon />}
          disabledReason={canEdit ? undefined : t('settings.templates.readOnly')}
          onClick={onNew}
        >
          {t('settings.templates.new')}
        </Button>
      </div>
      <div className="max-h-[640px] space-y-3 overflow-y-auto px-3 pb-3">
        {isLoading && <Skeleton className="h-40 w-full" />}
        {!isLoading && groups.length === 0 && (
          <p className="px-1 py-6 text-center text-sm text-fg-subtle">{t('settings.templates.none')}</p>
        )}
        {groups.map(({ use, rows }) => (
          <div key={use}>
            <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">
              {t(`settings.templates.use.${use}`)}
            </p>
            <ul className="space-y-1">
              {rows.map((x) => {
                const Icon = channelIcon[x.channel];
                return (
                  <li key={x.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(x)}
                      aria-current={x.id === selectedId ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-start text-sm transition-colors',
                        x.id === selectedId
                          ? 'border-accent bg-surface shadow-sm'
                          : 'border-transparent hover:bg-surface-2'
                      )}
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-medium">{x.name}</span>
                          {x.isDefault && (
                            <StarIcon
                              className="size-3.5 shrink-0 fill-current text-warning"
                              aria-label={t('settings.templates.isDefault')}
                            />
                          )}
                        </span>
                        <span className="text-xs text-fg-subtle">{f.date(x.updatedAt)}</span>
                      </span>
                      {!x.active && <Badge tone="neutral">{t('settings.templates.inactive')}</Badge>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function TemplatePreview({
  draft,
  lang,
  samples,
  sample,
  onSample,
  highlight,
  onHighlight
}: {
  draft: TemplateInput;
  lang: Lang;
  samples: TemplateSample[] | undefined;
  sample: TemplateSample | undefined;
  onSample: (id: string) => void;
  highlight: boolean;
  onHighlight: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  // The demo customer pages stand in for the link, so the preview shows where it leads.
  const values = { ...(sample?.values[lang] ?? {}), link: demoLink[draft.usedFor] ?? '/pay/demo-pay' };
  const body = renderTemplate(draft.body[lang], values);
  const subject = draft.channel === 'email' ? renderTemplate(draft.subject?.[lang] ?? '', values) : null;
  const missing = [...new Set([...(subject?.missing ?? []), ...body.missing])];

  return (
    <SettingsCard
      title={t('settings.templates.preview')}
      description={t('settings.templates.previewHint')}
      actions={
        <span className="flex items-center gap-2 text-xs text-fg-muted">
          <ActiveSwitch checked={highlight} label={t('settings.templates.highlight')} onChange={onHighlight} />
          {t('settings.templates.highlight')}
        </span>
      }
    >
      <div className="space-y-4">
        <Field label={t('settings.templates.previewRecord')} htmlFor="tpl-sample">
          <Select id="tpl-sample" value={sample?.id ?? ''} onChange={(e) => onSample(e.target.value)}>
            {(samples ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <div
          data-testid="template-preview"
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className={cn(
            'whitespace-pre-wrap break-words text-sm leading-relaxed',
            draft.channel === 'sms'
              ? 'max-w-[320px] rounded-2xl rounded-ss-sm bg-surface-2 px-4 py-3'
              : draft.channel === 'document'
                ? 'rounded-lg border border-line bg-surface px-6 py-5 font-serif'
                : 'rounded-lg border border-line bg-surface'
          )}
        >
          {subject && (
            <p className="border-b border-line px-4 py-2.5 font-semibold">
              <span className="me-2 text-xs font-normal text-fg-subtle">{t('settings.templates.subject')}</span>
              <Parts parts={subject.parts} highlight={highlight} />
            </p>
          )}
          <div className={cn(draft.channel === 'email' && 'px-4 py-3')}>
            {draft.body[lang].trim() ? (
              <Parts parts={body.parts} highlight={highlight} />
            ) : (
              <span className="text-fg-subtle">{t('settings.templates.emptyBody')}</span>
            )}
          </div>
        </div>
        {missing.length > 0 && (
          <ul className="space-y-1" aria-label={t('settings.templates.warnings')}>
            {missing.map((v) => (
              <li key={v} className="flex items-center gap-1.5 text-xs text-warning">
                <AlertTriangleIcon className="size-3.5 shrink-0" />
                {t('settings.templates.notSet', { name: t(`settings.templates.var.${v}`) })}
              </li>
            ))}
          </ul>
        )}
      </div>
    </SettingsCard>
  );
}

function Parts({ parts, highlight }: { parts: RenderedPart[]; highlight: boolean }) {
  return (
    <>
      {parts.map((p, i) =>
        p.variable ? (
          <mark
            key={i}
            data-variable={p.variable}
            className={cn(
              'rounded px-0.5 text-inherit',
              p.missing
                ? 'bg-danger-soft text-danger'
                : highlight
                  ? 'bg-primary-soft ring-1 ring-inset ring-accent/30'
                  : 'bg-transparent'
            )}
          >
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  );
}
