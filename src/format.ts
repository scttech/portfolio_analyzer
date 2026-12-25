export const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const number = (n: number) => String(Number(n.toFixed(6)));
/** A fraction as a percentage, so 0.035 reads 3.5%. A dash when there is none. */
export const percent = (n: number | undefined, digits = 1) => (n === undefined ? '—' : `${(n * 100).toFixed(digits)}%`);
/** To the nearest cent. */
export const cents = (n: number) => Math.round(n * 100) / 100;
