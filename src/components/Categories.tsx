import { Anchor, Button, Group, NativeSelect, Paper, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { useState, useSyncExternalStore } from 'react';
import { loadMassiveKey } from '../lib/apiKey';
import { CATEGORIES, CATEGORY_KEYS, categorize, type Category, type CategorySource } from '../lib/categories';
import { fetchCategories, fetchState, items, needs, stopAll, subscribeFetch } from '../lib/fetchAll';
import { loadCache } from '../lib/market';
import type { Holding } from '../lib/types';
import DataTable from './DataTable';
import SymbolLink from './SymbolLink';

const SOURCES: Record<CategorySource, string> = {
  you: 'You chose it',
  cash: 'Cash',
  list: 'Built-in fund list',
  lookup: 'Looked up',
  setting: 'Assumed (your setting)',
  none: 'Not categorized',
};

/** Neither you, the list nor a lookup has said what these are. */
const unsettled = (h: Holding) => ['setting', 'none'].includes(categorize(h).source);

interface Props {
  holdings: Holding[];
  onCategory: (symbol: string, category: Category | undefined) => void;
  onSettings: () => void;
}

export default function Categories({ holdings, onCategory, onSettings }: Props) {
  const toReview = holdings.filter(unsettled);
  const [show, setShow] = useState(toReview.length ? 'review' : 'all');
  // Kept so a row does not vanish from under you as you choose its category.
  const [reviewing] = useState(() => new Set(toReview.map((h) => h.symbol)));
  const { running, step, message } = useSyncExternalStore(subscribeFetch, fetchState);
  const rows = show === 'all' ? holdings : holdings.filter((h) => reviewing.has(h.symbol) || unsettled(h));

  const list = items([{ id: '', name: '', kind: 'current', updatedAt: '', holdings }]);
  const due = needs(list, loadCache()).details.length;
  const hasKey = !!loadMassiveKey().key;

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Categories
        </Title>
        <Text size="sm">
          {toReview.length
            ? `${toReview.length} of ${holdings.length} holdings are not categorized by you, the built-in list or a lookup.`
            : 'Every holding has a category.'}
        </Text>
        <Text size="sm" c="dimmed" mt="xs">
          Your choice comes first, then the built-in fund list, then a lookup, then your{' '}
          <Anchor component="button" type="button" size="sm" onClick={onSettings}>
            setting for holdings with no category
          </Anchor>
          . Choose "Automatic" to undo a choice of your own.
        </Text>

        <Group mt="md">
          {running ? (
            <Button variant="default" onClick={stopAll}>
              Stop
            </Button>
          ) : (
            <Button onClick={() => fetchCategories(list)} disabled={!hasKey || !due}>
              Look up categories
            </Button>
          )}
          <Text size="sm" role="status">
            {running
              ? step
              : !hasKey
                ? 'A lookup needs a Massive key, which you can add in Settings.'
                : due
                  ? `${due} to look up, about ${Math.ceil(due / 5)} min.`
                  : message || 'Nothing left to look up.'}
          </Text>
        </Group>
      </Paper>

      <Paper>
        <SegmentedControl
          aria-label="Which holdings"
          mb="sm"
          value={show}
          onChange={setShow}
          data={[
            { value: 'review', label: 'To review' },
            { value: 'all', label: 'All' },
          ]}
        />
        {rows.length ? (
          <DataTable
            rows={rows}
            rowKey={(h) => h.id}
            search={(h) => `${h.symbol} ${h.name ?? ''}`}
            columns={[
              { label: 'Symbol', value: (h) => h.symbol, cell: (h) => <SymbolLink symbol={h.symbol} /> },
              { label: 'Name', value: (h) => h.name ?? '', cell: (h) => h.name },
              {
                label: 'Category',
                value: (h) => categorize(h).category ?? '',
                cell: (h) => (
                  <NativeSelect
                    aria-label={`Category for ${h.symbol}`}
                    disabled={h.cash}
                    value={h.category ?? ''}
                    onChange={(e) => onCategory(h.symbol, (e.currentTarget.value || undefined) as Category | undefined)}
                    data={[
                      {
                        value: '',
                        label: `Automatic: ${CATEGORIES[categorize({ ...h, category: undefined }).category!] ?? 'none'}`,
                      },
                      ...CATEGORY_KEYS.map((k) => ({ value: k, label: CATEGORIES[k] })),
                    ]}
                  />
                ),
              },
              { label: 'Where from', value: (h) => SOURCES[categorize(h).source], cell: (h) => SOURCES[categorize(h).source] },
            ]}
          />
        ) : (
          <Text size="sm">Nothing to review.</Text>
        )}
      </Paper>
    </Stack>
  );
}
