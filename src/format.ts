export const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const number = (n: number) => String(Number(n.toFixed(6)));
/** A dollar figure for a box that shows the sign itself: at least cents, more where there are more. */
export const amount = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
/** A fraction as a percentage, so 0.035 reads 3.5%. A dash when there is none. */
export const percent = (n: number | undefined, digits = 1) => (n === undefined ? '—' : `${(n * 100).toFixed(digits)}%`);
/** Money with its sign, and no "-$0.00" from rounding. */
export const signed = (n: number) => (Math.abs(n) < 0.005 ? money(0) : `${n > 0 ? '+' : ''}${money(n)}`);
/** To the nearest cent. */
export const cents = (n: number) => Math.round(n * 100) / 100;
