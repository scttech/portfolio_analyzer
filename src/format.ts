export const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const number = (n: number) => String(Number(n.toFixed(6)));
