import { useId, useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../lib/format';
import { parseAmount } from '../../utils/amount';
import { cn } from '../../lib/cn';
import { Input } from './Input';

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Plain numeric text, such as `12` or `12.5`. */
  value: string;
  onChange: (value: string) => void;
  /** Decimal places allowed; 0 allows whole numbers only. */
  decimals?: number;
  invalid?: boolean;
  /** Renders a plain input for compact table cells, which bring their own styling. */
  bare?: boolean;
  /** Groups thousands while the field is not being edited. */
  grouped?: boolean;
}

/**
 * Numeric field that only accepts digits and, when decimals are allowed, one decimal point.
 * Signs and exponents such as `-5` or `1e5` never reach the value. Limits are checked by the form schema.
 */
export function NumberInput({
  value,
  onChange,
  decimals = 0,
  invalid,
  bare,
  grouped = false,
  onFocus,
  onBlur,
  min,
  max,
  step = decimals > 0 ? 0.1 : 1,
  className,
  title,
  ...rest
}: NumberInputProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === '' || !grouped ? value : f.number(Number(value), { maximumFractionDigits: decimals });
  const current = draft ?? value;
  const numeric = current === '' ? null : Number(current);
  const tooSmall = numeric !== null && min !== undefined && numeric < Number(min);
  const tooLarge = numeric !== null && max !== undefined && numeric > Number(max);
  const rangeError = tooSmall
    ? t('validation.min', { n: f.number(Number(min)) })
    : tooLarge
      ? t('validation.max', { n: f.number(Number(max)) })
      : '';

  const props = {
    ...rest,
    type: 'text',
    inputMode: decimals > 0 ? ('decimal' as const) : ('numeric' as const),
    role: 'spinbutton',
    autoComplete: 'off',
    min,
    max,
    step,
    className: cn('text-end tabular-nums', className),
    title: rangeError || title,
    'aria-valuemin': min === undefined ? undefined : Number(min),
    'aria-valuemax': max === undefined ? undefined : Number(max),
    'aria-valuenow': numeric ?? undefined,
    'aria-errormessage': rangeError ? errorId : undefined,
    value: draft ?? shown,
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

/** A count, such as a quantity or a number of days: whole numbers only. */
export function QuantityInput(props: Omit<NumberInputProps, 'decimals'> & { decimals?: number }) {
  return <NumberInput decimals={0} {...props} />;
}

/** A percentage, such as a discount or a margin, with one decimal place. */
export function PercentInput(props: Omit<NumberInputProps, 'decimals'>) {
  return <NumberInput decimals={1} {...props} />;
}
