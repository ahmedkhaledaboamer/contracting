import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { CheckIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import { useForm, useStore } from '@tanstack/react-form';
import type { z } from 'zod';
import { isApiError } from '../../lib/api';
import { errorText } from '../../lib/validation';
import { useOnChange } from '../../hooks/useOnChange';
import { clearDraft, readDraft, saveDraft } from '../../lib/offline/formDraft';
import { Dialog } from './Dialog';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { Field, Input, Select, Textarea } from './Input';
import { AmountInput } from './AmountInput';
import { PercentInput, QuantityInput } from './NumberInput';
import { fileSize, readUpload, type UploadedFile } from '../../utils/readUpload';

export interface FormField {
  name: string;
  label: string;
  /**
   * 'file': the value is the uploaded file as JSON ({ name, type, size, dataUrl }), or '' when none is chosen.
   * 'multiselect': the value is the array of chosen option values (validate with `choices()`), shown as toggle chips.
   */
  type?: 'text' | 'amount' | 'quantity' | 'percent' | 'date' | 'select' | 'multiselect' | 'textarea' | 'file';
  /** File types a `file` field accepts, as in the input's accept attribute. */
  accept?: string;
  /** Decimal places allowed in an `amount`, or in a `quantity` that is not a whole number. */
  decimals?: number;
  /** A disabled option stays visible so people see it exists; its label should say why it cannot be picked. */
  options?: { value: string; label: string; disabled?: boolean }[];
  /** Shows the required marker. The schema decides what is actually required. */
  required?: boolean;
  hint?: string;
  placeholder?: string;
  full?: boolean;
  /** Shows the field only while this holds for the current values (a company-only field, say). */
  showWhen?: (values: Record<string, string | string[]>) => boolean;
}

type Values = Record<string, string | string[]>;

interface FormDialogProps<S extends z.ZodType> {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  submitLabel: string;
  /** Use 'danger' when submitting removes or closes something. */
  submitTone?: 'primary' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fields: FormField[];
  /** Validates the text the user entered and turns it into the values `onSubmit` receives. */
  schema: S;
  initial?: Values;
  busy?: boolean;
  /** The last error from saving. Field errors from a 422 response are shown on their fields. */
  serverError?: unknown;
  /**
   * UX-01: keeps what is typed on this device until it is saved or cancelled, under this name (say which record:
   * `visit-tk-4`). Text only; never for a form about money. The dialog must stay mounted while it is closed.
   */
  draft?: string;
  /** Shown under the fields: an editor the form's own fields cannot hold. */
  children?: ReactNode;
  onSubmit: (values: z.output<S>) => void;
}

/** Fields that failed the schema, keyed by field name, with the first message for each. */
function fieldErrors(schema: z.ZodType, value: Values) {
  const result = schema.safeParse(value);
  if (result.success) return undefined;
  const fields: Record<string, string> = {};
  result.error.issues.forEach((issue) => {
    const name = String(issue.path[0] ?? '');
    if (name && !fields[name]) fields[name] = issue.message;
  });
  return { fields };
}

const isDraftable = (fd: FormField) => !['file', 'amount', 'percent'].includes(fd.type ?? 'text');

const initialValues = (fields: FormField[], initial: Values | undefined, kept?: Values | null): Values =>
  Object.fromEntries(
    fields.map((fd) => [fd.name, kept?.[fd.name] ?? initial?.[fd.name] ?? (fd.type === 'multiselect' ? [] : '')])
  );

/** Record form built from the standard Dialog and Field components, validated with a Zod schema. */
export function FormDialog<S extends z.ZodType>({
  open,
  onClose,
  title,
  description,
  submitLabel,
  submitTone = 'primary',
  size,
  fields,
  schema,
  initial,
  busy,
  serverError,
  draft,
  children,
  onSubmit
}: FormDialogProps<S>) {
  const { t } = useTranslation();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The draft this form opened with, if one was kept.
  const [kept, setKept] = useState<Values | null>(null);
  const blank = () => initialValues(fields, initial, kept);

  const form = useForm({
    defaultValues: blank(),
    validators: {
      onChange: ({ value }) => fieldErrors(schema, value),
      onSubmit: ({ value }) => fieldErrors(schema, value)
    },
    onSubmit: ({ value }) => onSubmit(schema.parse(value))
  });
  const values = useStore(form.store, (state) => state.values);

  useOnChange(open, (isOpen) => {
    const found = isOpen && draft ? readDraft(draft) : null;
    setKept(found);
    if (isOpen) form.reset(initialValues(fields, initial, found));
  });

  const isDirty = useStore(form.store, (state) => state.isDirty);
  const typed =
    open && draft && isDirty
      ? JSON.stringify(Object.fromEntries(fields.filter(isDraftable).map((fd) => [fd.name, values[fd.name]])))
      : null;
  useEffect(() => {
    if (draft && typed) saveDraft(draft, JSON.parse(typed) as Values);
  }, [draft, typed]);

  // Saved or cancelled: the draft goes. A lost session or a reload unmounts the form instead, and keeps it.
  const openDraft = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (open) openDraft.current = draft;
    else if (openDraft.current) {
      clearDraft(openDraft.current);
      openDraft.current = undefined;
    }
  }, [open, draft]);

  // A 422 from the server marks the fields it names.
  useOnChange(serverError, (error) => {
    if (!isApiError(error) || error.kind !== 'validation' || !error.fieldErrors) return;
    Object.entries(error.fieldErrors).forEach(([name, message]) => {
      if (!fields.some((fd) => fd.name === name)) return;
      form.setFieldMeta(name, (meta) => ({
        ...meta,
        isTouched: true,
        errorMap: { ...meta.errorMap, onServer: message }
      }));
    });
  });

  const requestClose = () => {
    if (form.state.isDirty || kept) setConfirmDiscard(true);
    else onClose();
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={requestClose}
        size={size}
        title={title}
        description={description}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={requestClose}>
              {t('common.cancel')}
            </Button>
            <Button variant={submitTone} size="sm" loading={busy} onClick={() => void form.handleSubmit()}>
              {submitLabel}
            </Button>
          </>
        }
      >
        <form
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          {kept && draft && (
            <p role="status" className="text-xs text-fg-muted sm:col-span-2">
              {t('common.draftRestored')}{' '}
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={() => {
                  clearDraft(draft);
                  setKept(null);
                  form.reset(initialValues(fields, initial));
                }}
              >
                {t('common.draftDiscard')}
              </button>
            </p>
          )}
          {fields
            .filter((fd) => !fd.showWhen || fd.showWhen(values))
            .map((fd) => (
              <form.Field key={fd.name} name={fd.name}>
                {(field) => {
                  const id = `form-${fd.name}`;
                  const shown = field.state.meta.isTouched || form.state.submissionAttempts > 0;
                  const message = shown ? errorText(t, field.state.meta.errors[0]) : '';
                  const invalid = Boolean(message);
                  const raw = field.state.value;
                  const value = typeof raw === 'string' ? raw : '';
                  const set = (v: string | string[]) => {
                    // A new value clears the server's message for this field.
                    if (field.state.meta.errorMap.onServer) {
                      form.setFieldMeta(fd.name, (meta) => ({
                        ...meta,
                        errorMap: { ...meta.errorMap, onServer: undefined }
                      }));
                    }
                    field.handleChange(v);
                  };
                  return (
                    <Field
                      label={fd.label}
                      htmlFor={fd.type === 'multiselect' ? undefined : id}
                      required={fd.required}
                      error={message || undefined}
                      hint={fd.hint}
                      className={fd.full || fd.type === 'textarea' ? 'sm:col-span-2' : undefined}
                    >
                      {fd.type === 'multiselect' ? (
                        <MultiSelectChips
                          id={id}
                          label={fd.label}
                          options={fd.options ?? []}
                          value={Array.isArray(raw) ? raw : []}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={set}
                        />
                      ) : fd.type === 'select' ? (
                        <Select
                          id={id}
                          value={value}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={(e) => set(e.target.value)}
                        >
                          <option value="">{t('common.choose')}</option>
                          {fd.options?.map((o) => (
                            <option key={o.value} value={o.value} disabled={o.disabled}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      ) : fd.type === 'amount' ? (
                        <AmountInput id={id} value={value} invalid={invalid} onBlur={field.handleBlur} onChange={set} />
                      ) : fd.type === 'quantity' ? (
                        <QuantityInput
                          id={id}
                          value={value}
                          decimals={fd.decimals ?? 0}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={set}
                        />
                      ) : fd.type === 'percent' ? (
                        <PercentInput
                          id={id}
                          value={value}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={set}
                        />
                      ) : fd.type === 'file' ? (
                        <FileValueInput
                          id={id}
                          accept={fd.accept}
                          value={value}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={set}
                        />
                      ) : fd.type === 'textarea' ? (
                        <Textarea
                          id={id}
                          value={value}
                          placeholder={fd.placeholder}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={(e) => set(e.target.value)}
                        />
                      ) : (
                        <Input
                          id={id}
                          type={fd.type ?? 'text'}
                          value={value}
                          invalid={invalid}
                          onBlur={field.handleBlur}
                          onChange={(e) => set(e.target.value)}
                        />
                      )}
                    </Field>
                  );
                }}
              </form.Field>
            ))}
          {children && <div className="sm:col-span-2">{children}</div>}
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        title={t('common.discardTitle')}
        description={t('common.discardBody')}
        confirmLabel={t('common.discard')}
      />
    </>
  );
}

/**
 * Multi-select as a group of toggle chips. Each chip is a native checkbox, so Tab moves between them and Space
 * toggles one; the chips wrap and follow the reading direction, so the group works in Arabic (RTL) as well.
 */
function MultiSelectChips({
  id,
  label,
  options,
  value,
  invalid,
  onBlur,
  onChange
}: {
  id: string;
  label: string;
  options: { value: string; label: string; disabled?: boolean }[];
  value: string[];
  invalid: boolean;
  onBlur: () => void;
  onChange: (value: string[]) => void;
}) {
  const toggle = (option: string, checked: boolean) =>
    onChange(
      checked
        ? options.map((o) => o.value).filter((v) => v === option || value.includes(v))
        : value.filter((v) => v !== option)
    );
  return (
    <div
      id={id}
      role="group"
      aria-label={label}
      className={cn(
        'flex flex-wrap gap-1.5 rounded-lg',
        invalid && 'ring-1 ring-danger ring-offset-2 ring-offset-surface'
      )}
    >
      {options.map((o) => {
        const checked = value.includes(o.value);
        return (
          <label
            key={o.value}
            className={cn(
              'inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/25',
              checked ? 'border-accent bg-accent/10 text-accent' : 'border-line bg-surface text-fg-muted hover:text-fg',
              o.disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={checked}
              disabled={o.disabled}
              onBlur={onBlur}
              onChange={(e) => toggle(o.value, e.target.checked)}
            />
            {checked && <CheckIcon aria-hidden className="size-3.5" />}
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

/** File picker whose form value is the read file as JSON, so the schema can validate and parse it. */
function FileValueInput({
  id,
  accept,
  value,
  invalid,
  onBlur,
  onChange
}: {
  id: string;
  accept?: string;
  value: string;
  invalid: boolean;
  onBlur: () => void;
  onChange: (value: string) => void;
}) {
  const chosen = parseUpload(value);
  return (
    <div className="space-y-1">
      <Input
        id={id}
        type="file"
        accept={accept}
        invalid={invalid}
        onBlur={onBlur}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return onChange('');
          void readUpload(file).then((upload) => onChange(JSON.stringify(upload)));
        }}
      />
      {chosen && (
        <p className="truncate text-xs text-fg-muted">
          {chosen.name} · {fileSize(chosen.size)}
        </p>
      )}
    </div>
  );
}

function parseUpload(value: string): UploadedFile | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as UploadedFile;
  } catch {
    return null;
  }
}
