/** How a document sequence prints its codes: PREFIX-NNN, or PREFIX-YYYY-NNN for a sequence numbered per year. */
export interface CodeFormat {
  prefix: string;
  /** Digits of the running number, zero-padded (a longer number is printed in full). */
  width: number;
  /** Numbered per calendar year: the year sits between the prefix and the number. */
  yearly: boolean;
  /** SRF-04: numbered per month: PREFIX-YYYYMM-NNN. */
  monthly?: boolean;
}

/** Formats running number `n` of a sequence, e.g. CUS-001, SUP-06 or OP-2026-001. */
export function formatCode(format: CodeFormat, n: number, year?: number, month?: number): string {
  const number = String(n).padStart(format.width, '0');
  if (format.monthly) {
    const now = new Date();
    const mm = String(month ?? now.getMonth() + 1).padStart(2, '0');
    return `${format.prefix}-${year ?? now.getFullYear()}${mm}-${number}`;
  }
  return format.yearly
    ? `${format.prefix}-${year ?? new Date().getFullYear()}-${number}`
    : `${format.prefix}-${number}`;
}
