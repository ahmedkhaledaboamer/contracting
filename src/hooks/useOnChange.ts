import { useState } from 'react';

/**
 * Runs `onChange` during render whenever `value` changes, including the first render.
 * This is React's "adjust state when a prop changes" pattern, so it only sets the caller's own state.
 */
export function useOnChange<T>(value: T, onChange: (value: T) => void): void {
  const [seen, setSeen] = useState<{ value: T } | null>(null);
  if (!seen || !Object.is(seen.value, value)) {
    setSeen({ value });
    onChange(value);
  }
}
