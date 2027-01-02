import { NativeSelect } from '@mantine/core';
import { CATEGORIES, CATEGORY_KEYS, categorize, type Category } from '../lib/categories';
import type { Holding } from '../lib/types';

interface Props {
  holding: Holding;
  onCategory: (symbol: string, category: Category | undefined) => void;
}

/** Your category for a holding, showing what it would be if you made no choice. */
export default function CategorySelect({ holding: h, onCategory }: Props) {
  const automatic = categorize({ ...h, category: undefined }).category;
  return (
    <NativeSelect
      aria-label={`Category for ${h.symbol}`}
      disabled={h.cash}
      value={h.category ?? ''}
      onChange={(e) => onCategory(h.symbol, (e.currentTarget.value || undefined) as Category | undefined)}
      data={[
        { value: '', label: `Automatic: ${automatic ? CATEGORIES[automatic] : 'none'}` },
        ...CATEGORY_KEYS.map((k) => ({ value: k, label: CATEGORIES[k] })),
      ]}
    />
  );
}
