import { useId, useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../lib/format';
import { AMOUNT_DECIMALS, parseAmount } from '../../utils/amount';
import { cn } from '../../lib/cn';
import { Input } from './Input';

interface AmountInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Plain numeric text, such as `1234.5`. */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** Renders a plain input for compact table cells, which bring their own styling. */
  bare?: boolean;
}

/** Money field: digits and one decimal point only. Shows the formatted figure until it is focused. */
export function AmountInput({
  value,
  onChange,
  invalid,
  bare,
  onFocus,
  onBlur,
  min = 0,
  max,
  step,
  className,
  title,
  ...rest
}: AmountInputProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const errorId = useId();
  const decimals = AMOUNT_DECIMALS;
  const [draft, setDraft] = useState<string | null>(null);
  const formatted = value === '' ? '' : f.number(Number(value), { maximumFractionDigits: decimals });
  const current = draft ?? value;
  const numeric = current === '' ? null : Number(current);
  const tooSmall = numeric !== null && numeric < Number(min);
  const tooLarge = numeric !== null && max !== undefined && numeric > Number(max);
  const rangeError = tooSmall
    ? t('validation.min', { n: f.number(Number(min)) })
    : tooLarge
      ? t('validation.max', { n: f.number(Number(max)) })
      : '';

  const props = {
    ...rest,
    type: 'text',
    inputMode: 'decimal' as const,
    role: 'spinbutton',
    autoComplete: 'off',
    min,
    max,
    step: step ?? 10 ** -decimals,
    className: cn('text-end tabular-nums', className),
    title: rangeError || title,
    'aria-valuemin': Number(min),
    'aria-valuemax': max === undefined ? undefined : Number(max),
    'aria-valuenow': numeric ?? undefined,
    'aria-errormessage': rangeError ? errorId : undefined,
    value: draft ?? formatted,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      setDraft(value);
      onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      setDraft(null);
      onBlur?.(e);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = parseAmount(e.target.value, decimals);
      if (next === null) return;
      setDraft(next);
      onChange(next);
    }
  };

  if (bare)
    return (
      <>
        <input {...props} aria-invalid={invalid || Boolean(rangeError) || undefined} />
        {rangeError && (
          <span id={errorId} role="alert" className="sr-only">
            {rangeError}
          </span>
        )}
      </>
    );

  return (
    <div className="w-full space-y-1">
      <Input {...props} invalid={invalid || Boolean(rangeError)} />
      {rangeError && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {rangeError}
        </p>
      )}
    </div>
  );
}
