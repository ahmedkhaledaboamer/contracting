import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import '../../lib/i18n';
import { store } from '../../store';
import { parseAmount } from '../../utils/amount';
import { AmountInput } from './AmountInput';

function Harness({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <Provider store={store}>
      <AmountInput aria-label="amount" value={value} onChange={setValue} />
      <output>{value}</output>
    </Provider>
  );
}

const type = (text: string) => {
  const input = screen.getByLabelText('amount');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: text } });
};

describe('parseAmount', () => {
  it.each(['1e5', '1E5', '-5', '+5', '1.2.3', 'abc', '1.234'])('refuses %s', (text) => {
    expect(parseAmount(text, 2)).toBeNull();
  });

  it.each([
    ['1234.50', '1234.50'],
    ['1,234.5', '1234.5'],
    ['٣٤٥٫٥', '345.5'],
    ['', ''],
    ['12.', '12.']
  ])('accepts %s', (text, expected) => {
    expect(parseAmount(text, 2)).toBe(expected);
  });

  it('allows no decimal point when no decimals are allowed', () => {
    expect(parseAmount('12.5', 0)).toBeNull();
    expect(parseAmount('125', 0)).toBe('125');
  });
});

describe('AmountInput', () => {
  it.each(['1e5', '-5', '1.2.3'])('keeps the previous value when %s is entered', (text) => {
    render(<Harness start="10" />);
    type(text);
    expect(screen.getByRole('status')).toHaveTextContent('10');
  });

  it('passes on a valid amount as plain text', () => {
    render(<Harness />);
    type('1,500.25');
    expect(screen.getByRole('status')).toHaveTextContent('1500.25');
  });

  it('shows the formatted figure once it loses focus', () => {
    render(<Harness start="1234567.5" />);
    expect(screen.getByLabelText('amount')).toHaveValue('1,234,567.5');
  });

  it('is a decimal text field, so the browser cannot add an exponent', () => {
    render(<Harness />);
    const input = screen.getByLabelText('amount');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputmode', 'decimal');
  });
});
