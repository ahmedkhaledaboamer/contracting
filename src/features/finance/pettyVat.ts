/** ACC-06: entertainment carries no recoverable VAT in the UAE. */
export const pettyVatBlocked = (category: string) => /hospital|entertain/i.test(category);

/** The 5% VAT inside an amount that includes it. */
export const vatInside = (amount: number) => Math.round((Math.round(amount * 100) / 100) * (5 / 105) * 100) / 100;
