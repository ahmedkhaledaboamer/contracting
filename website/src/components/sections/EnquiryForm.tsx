'use client';

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ChevronDown, CircleAlert, CircleCheckBig, LoaderCircle, Send } from 'lucide-react';
import { buttonClass } from '@/components/ui/Button';
import { budgetIds, budgets, emirateIds, emirates, enquiryTypeIds, enquiryTypes } from '@/content/options';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { sendEnquiry, type EnquiryField, type EnquiryState } from '@/lib/actions';
import { cn } from '@/lib/cn';
import { ESTIMATE_EVENT, type EstimateDetail } from '@/lib/estimate';

type Labels = Dictionary['contact'];

const control =
  'w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-fg placeholder:text-fg-subtle transition hover:border-line-strong focus:border-brand-ink focus:outline-none focus-visible:outline-none focus:ring-4 focus:ring-brand/15 aria-invalid:border-red-400/80 aria-invalid:ring-red-500/10';

function Field({
  id,
  label,
  error,
  className,
  children
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-2 block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
          <CircleAlert aria-hidden className="size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

function Sent({ reference, labels, onAnother }: { reference: string; labels: Labels; onAnother: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <motion.div
      ref={box}
      tabIndex={-1}
      role="status"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex min-h-[32rem] flex-col items-center justify-center p-8 text-center focus:outline-none"
    >
      <span className="grid size-20 place-items-center rounded-full bg-success/15 text-success ring-8 ring-success/5">
        <CircleCheckBig aria-hidden className="size-10" />
      </span>
      <h3 className="mt-6 font-display text-2xl font-semibold">{labels.successTitle}</h3>
      <p className="mt-3 max-w-sm leading-relaxed text-fg-muted">
        {labels.successText.split('{ref}').map((part, i) =>
          i === 0 ? (
            part
          ) : (
            <span key={i}>
              <b dir="ltr" className="font-semibold text-fg">
                {reference}
              </b>
              {part}
            </span>
          )
        )}
      </p>
      <button type="button" onClick={onAnother} className={buttonClass('secondary', 'mt-8')}>
        {labels.another}
      </button>
    </motion.div>
  );
}

function Form({ lang, labels, onAnother }: { lang: Locale; labels: Labels; onAnother: () => void }) {
  const [state, action, pending] = useActionState(sendEnquiry, { status: 'idle' } as EnquiryState);
  const form = useRef<HTMLFormElement>(null);
  const [fromEstimate, setFromEstimate] = useState(false);

  // After a failed attempt, take the visitor to the first field to fix.
  useEffect(() => {
    if (state.status === 'invalid') form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  // The estimator fills in the type, emirate, budget and a summary of its result.
  useEffect(() => {
    const fill = (event: Event) => {
      const detail = (event as CustomEvent<EstimateDetail>).detail;
      const fields = form.current?.elements;
      if (!fields) return;
      const set = (name: string, value: string) => {
        const field = fields.namedItem(name);
        if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)
          field.value = value;
      };
      set('type', detail.type);
      set('emirate', detail.emirate);
      set('budget', detail.band);
      set('message', detail.message);
      setFromEstimate(true);
    };
    window.addEventListener(ESTIMATE_EVENT, fill);
    return () => window.removeEventListener(ESTIMATE_EVENT, fill);
  }, []);

  if (state.status === 'sent') return <Sent reference={state.ref} labels={labels} onAnother={onAnother} />;

  const values = state.status === 'invalid' || state.status === 'failed' ? state.values : {};
  const errorOf = (field: EnquiryField) =>
    state.status === 'invalid' && state.errors.includes(field) ? labels.fieldErrors[field] : undefined;
  const a11y = (field: EnquiryField) => {
    const error = errorOf(field);
    return { 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `enquiry-${field}-error` : undefined };
  };

  return (
    <form
      ref={form}
      action={action}
      // With JavaScript, send it ourselves: React's automatic reset after a form action would put every <select>
      // back to its first default and lose what the visitor chose. Without JavaScript, `action` still posts it.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      noValidate
      className="relative p-6 sm:p-8"
    >
      <input type="hidden" name="lang" value={lang} />
      {/* Hidden from people, tempting to bots. */}
      <div aria-hidden className="absolute -start-[9999px] size-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {(state.status === 'invalid' || state.status === 'failed') && (
        <p
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {state.status === 'invalid' ? labels.error : labels.failed}
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field id="enquiry-name" label={labels.name} error={errorOf('name')}>
          <input
            id="enquiry-name"
            name="name"
            autoComplete="name"
            required
            defaultValue={values.name}
            className={control}
            {...a11y('name')}
          />
        </Field>
        <Field id="enquiry-company" label={labels.company}>
          <input
            id="enquiry-company"
            name="company"
            autoComplete="organization"
            defaultValue={values.company}
            className={control}
          />
        </Field>
        <Field id="enquiry-email" label={labels.email} error={errorOf('email')}>
          <input
            id="enquiry-email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            required
            defaultValue={values.email}
            className={cn(control, 'rtl:text-end')}
            {...a11y('email')}
          />
        </Field>
        <Field id="enquiry-phone" label={labels.phone} error={errorOf('phone')}>
          <input
            id="enquiry-phone"
            name="phone"
            type="tel"
            dir="ltr"
            autoComplete="tel"
            required
            placeholder="+971"
            defaultValue={values.phone}
            className={cn(control, 'rtl:text-end')}
            {...a11y('phone')}
          />
        </Field>
        <Field id="enquiry-type" label={labels.type} error={errorOf('type')}>
          <div className="relative">
            <select
              id="enquiry-type"
              name="type"
              required
              defaultValue={values.type ?? ''}
              className={cn(control, 'cursor-pointer appearance-none pe-10')}
              {...a11y('type')}
            >
              <option value="" disabled>
                {labels.select}
              </option>
              {enquiryTypeIds.map((id) => (
                <option key={id} value={id}>
                  {tr(enquiryTypes[id], lang)}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          </div>
        </Field>
        <Field id="enquiry-emirate" label={labels.emirate}>
          <div className="relative">
            <select
              id="enquiry-emirate"
              name="emirate"
              defaultValue={values.emirate ?? ''}
              className={cn(control, 'cursor-pointer appearance-none pe-10')}
            >
              <option value="">{labels.select}</option>
              {emirateIds.map((id) => (
                <option key={id} value={id}>
                  {tr(emirates[id], lang)}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          </div>
        </Field>
        <Field id="enquiry-budget" label={labels.budget} className="sm:col-span-2">
          <div className="relative">
            <select
              id="enquiry-budget"
              name="budget"
              defaultValue={values.budget ?? ''}
              className={cn(control, 'cursor-pointer appearance-none pe-10')}
            >
              <option value="">{labels.select}</option>
              {budgetIds.map((id) => (
                <option key={id} value={id}>
                  {tr(budgets[id], lang)}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          </div>
        </Field>
        <Field id="enquiry-message" label={labels.message} error={errorOf('message')} className="sm:col-span-2">
          <textarea
            id="enquiry-message"
            name="message"
            rows={5}
            required
            placeholder={labels.messagePh}
            defaultValue={values.message}
            className={cn(control, 'resize-y', fromEstimate && 'border-brand/50')}
            {...a11y('message')}
          />
        </Field>
      </div>

      <div className="mt-6">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-fg-muted">
          <input
            type="checkbox"
            name="consent"
            required
            defaultChecked={values.consent}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[#9333ea]"
            {...a11y('consent')}
          />
          {labels.consent}
        </label>
        {errorOf('consent') && (
          <p id="enquiry-consent-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <CircleAlert aria-hidden className="size-3.5 shrink-0" />
            {errorOf('consent')}
          </p>
        )}
      </div>

      <button type="submit" disabled={pending} className={buttonClass('primary', 'mt-8 w-full', 'xl')}>
        {pending ? (
          <>
            <LoaderCircle aria-hidden className="size-5 animate-spin" />
            {labels.sending}
          </>
        ) : (
          <>
            <Send aria-hidden className="size-[18px] rtl:-scale-x-100" />
            {labels.submit}
          </>
        )}
      </button>
    </form>
  );
}

/** The enquiry form; after a successful send, "send another" starts a fresh one. */
export function EnquiryForm({ lang, labels }: { lang: Locale; labels: Labels }) {
  const [round, setRound] = useState(0);
  return <Form key={round} lang={lang} labels={labels} onAnother={() => setRound((r) => r + 1)} />;
}
