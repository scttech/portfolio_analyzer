import { Paper, Stack, Text, Title } from '@mantine/core';
import { money, percent } from '../format';
import { ASSET_CLASSES, type AssetClass } from '../lib/assetClass';
import { CATEGORIES, categoryOf, type Category } from '../lib/categories';
import type { Holding } from '../lib/types';
import CategorySelect from './CategorySelect';
import DataTable from './DataTable';
import SymbolLink from './SymbolLink';

interface Props {
  assetClass: AssetClass;
  parts: { holding: Holding; value: number }[];
  /** Your money in the class. */
  value: number;
  onCategory?: (symbol: string, category: Category | undefined) => void;
}

const category = (h: Holding) => {
  const k = categoryOf(h);
  return k ? CATEGORIES[k] : 'None';
};

/** The holdings making up one slice of the asset allocation. */
export default function AssetDetail({ assetClass, parts, value, onCategory }: Props) {
  return (
    <Paper withBorder shadow="none">
      <Stack gap="sm">
        <Title order={3} size="h4">
          {ASSET_CLASSES[assetClass]}
        </Title>
        {parts.length ? (
          <DataTable
            rows={parts}
            rowKey={(p) => p.holding.id}
            search={parts.length > 8 ? (p) => `${p.holding.symbol} ${p.holding.name ?? ''}` : undefined}
            columns={[
              {
                label: 'Holding',
                value: (p) => p.holding.symbol,
                cell: (p) => (
                  <>
                    <SymbolLink symbol={p.holding.symbol} />
                    {p.holding.name && (
                      <Text size="xs" c="dimmed">
                        {p.holding.name}
                      </Text>
                    )}
                  </>
                ),
              },
              {
                label: 'Category',
                value: (p) => category(p.holding),
                cell: (p) => (onCategory ? <CategorySelect holding={p.holding} onCategory={onCategory} /> : category(p.holding)),
              },
              { label: 'Value', right: true, value: (p) => p.value, cell: (p) => money(p.value) },
              { label: 'Of this class', right: true, value: (p) => p.value, cell: (p) => percent(p.value / value) },
            ]}
          />
        ) : (
          <Text size="sm">Nothing is in this class now.</Text>
        )}
      </Stack>
    </Paper>
  );
}
