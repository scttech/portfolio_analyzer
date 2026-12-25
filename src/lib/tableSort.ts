export interface TableSort {
  key: string;
  descending: boolean;
}

export type SortValue = number | string | undefined;

/** Blank values go last whichever way the column is sorted; ties keep their order. */
export function sortRows<T>(rows: T[], value: (row: T) => SortValue, descending: boolean): T[] {
  const direction = descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
    return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * direction;
  });
}
