import { ActionIcon, Button, Group, NativeSelect, Paper, Table, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { IconArrowDown, IconArrowsSort, IconArrowUp, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { amount, money, number } from '../format';
import DividendFlag from './DividendFlag';
import SymbolLink from './SymbolLink';
import { cleanSymbol, isMoneyMarket } from '../lib/cash';
import { CATEGORIES } from '../lib/categories';
import { categoriesIn, filterHoldings, NO_FILTER, sortHoldings, type Sort, type SortKey } from '../lib/holdingsView';
import { parseNumber, SYMBOL_PATTERN } from '../lib/csv';
import { loadCache, sizeToTarget } from '../lib/market';
import { safety } from '../lib/safety';
import { newId } from '../lib/portfolio';
import type { Holding } from '../lib/types';

const COLUMNS = [
  ['shares', 'Shares'],
  ['price', 'Price'],
  ['costPerShare', 'Avg cost'],
  ['annualDividend', 'Annual div / share'],
] as const;

/** Marks a value as typed (or cleared) by the user. */
function typed(h: Holding, key: (typeof COLUMNS)[number][0], value: number | undefined): Holding {
  const next = { ...h, [key]: value };
  if (key === 'price') Object.assign(next, { priceManual: value !== undefined, priceAsOf: undefined });
  if (key === 'annualDividend') Object.assign(next, { dividendManual: value !== undefined, dividendAsOf: undefined });
  // Typing shares ends automatic sizing; typing a price resizes.
  if (key === 'shares') next.targetAmount = undefined;
  return sizeToTarget(next);
}

function source(h: Holding, key: string) {
  const [manual, asOf] =
    key === 'price' ? [h.priceManual, h.priceAsOf] : key === 'annualDividend' ? [h.dividendManual, h.dividendAsOf] : [];
  if (h.cash && key === 'shares') return 'dollars';
  if (h.cash && key === 'annualDividend') return h.annualDividend === undefined ? 'enter yield %' : 'yield %, typed by you';
  if (h.targetAmount !== undefined && key === 'shares') {
    return h.price ? `sized to ${money(h.targetAmount)}` : `${money(h.targetAmount)}, needs a price`;
  }
  if (h.cash) return undefined;
  if (manual) return 'typed by you';
  if (!asOf) return undefined;
  return key === 'annualDividend' && h.annualDividend === 0 ? `none reported, ${asOf}` : `as of ${asOf}`;
}

interface Props {
  holdings: Holding[];
  onAdd: (h: Holding) => void;
  onChange: (h: Holding) => void;
  onRemove: (id: string) => void;
}

function SortHeader({ column, label, sort, onSort, right }: {
  column: SortKey;
  label: string;
  sort: Sort | undefined;
  onSort: (s: Sort) => void;
  right?: boolean;
}) {
  const active = sort?.key === column;
  const Icon = !active ? IconArrowsSort : sort.descending ? IconArrowDown : IconArrowUp;
  // Text starts A to Z; numbers start with the largest.
  const descending = active ? !sort.descending : column !== 'symbol';
  return (
    <Table.Th ta={right ? 'right' : undefined} aria-sort={!active ? undefined : sort.descending ? 'descending' : 'ascending'}>
      <UnstyledButton fz="sm" fw={700} onClick={() => onSort({ key: column, descending })}>
        {label} <Icon size={14} opacity={active ? 1 : 0.4} aria-hidden />
      </UnstyledButton>
    </Table.Th>
  );
}

export default function HoldingsTable({ holdings, onAdd, onChange, onRemove }: Props) {
  const [symbol, setSymbol] = useState('');
  const [shares, setShares] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState(NO_FILTER);
  const [sort, setSort] = useState<Sort>();
  const cache = loadCache();

  const shown = sortHoldings(filterHoldings(holdings, filter), sort);
  const filtered = filter.text || filter.category || filter.missing;
  const shownValue = shown.reduce((sum, h) => sum + (h.price ?? 0) * h.shares, 0);
  const shownIncome = shown.reduce((sum, h) => sum + (h.annualDividend ?? 0) * h.shares, 0);

  function submit(e: FormEvent) {
    e.preventDefault();
    const s = cleanSymbol(symbol);
    const n = parseNumber(shares);
    if (!SYMBOL_PATTERN.test(s)) return setError('Enter a ticker symbol such as VTI or BRK.B.');
    if (n === undefined || n <= 0) return setError('Enter a share count greater than zero.');
    const cash = isMoneyMarket(symbol);
    onAdd({ id: newId(), symbol: s, shares: n, ...(cash && { cash, price: 1 }) });
    setSymbol('');
    setShares('');
    setError('');
    setFilter(NO_FILTER); // so the new row is visible
  }

  return (
    <Paper>
      <Title order={2} size="h3" mb="sm">
        Holdings
      </Title>
      <form onSubmit={submit}>
        <Group align="flex-end">
          <TextInput label="Symbol" value={symbol} onChange={(e) => setSymbol(e.currentTarget.value)} />
          <TextInput
            label="Shares (dollars for cash)"
            inputMode="decimal"
            value={shares}
            onChange={(e) => setShares(e.currentTarget.value)}
          />
          <Button type="submit" leftSection={<IconPlus size={16} />}>
            Add holding
          </Button>
        </Group>
      </form>
      {error && (
        <Text c="red" size="sm" mt="xs" role="alert">
          {error}
        </Text>
      )}

      {holdings.length === 0 ? (
        <Text c="dimmed" mt="md">
          No holdings yet. Add one above or import a CSV file.
        </Text>
      ) : (
        <>
        <Group align="flex-end" mt="md">
          <TextInput
            label="Search"
            placeholder="Symbol or name"
            leftSection={<IconSearch size={16} />}
            value={filter.text}
            onChange={(e) => setFilter({ ...filter, text: e.currentTarget.value })}
          />
          <NativeSelect
            label="Category"
            value={filter.category}
            onChange={(e) => setFilter({ ...filter, category: e.currentTarget.value as typeof filter.category })}
            data={[
              { value: '', label: 'All' },
              ...categoriesIn(holdings).map((k) => ({ value: k, label: k === 'none' ? 'No category' : CATEGORIES[k] })),
            ]}
          />
          <NativeSelect
            label="Show"
            value={filter.missing}
            onChange={(e) => setFilter({ ...filter, missing: e.currentTarget.value as typeof filter.missing })}
            data={[
              { value: '', label: 'All holdings' },
              { value: 'dividend', label: 'Missing a dividend' },
              { value: 'price', label: 'Missing a price' },
            ]}
          />
          {(filtered || sort) && (
            <Button
              variant="subtle"
              color="gray"
              onClick={() => {
                setFilter(NO_FILTER);
                setSort(undefined);
              }}
            >
              Reset
            </Button>
          )}
        </Group>
        {filtered && (
          <Text size="sm" mt="xs" role="status">
            Showing {shown.length} of {holdings.length}: value {money(shownValue)}, annual income {money(shownIncome)}.
          </Text>
        )}
        <Table.ScrollContainer minWidth={760} mt="md">
          <Table striped highlightOnHover verticalSpacing="xs" className="figures">
            <Table.Thead>
              <Table.Tr>
                <SortHeader column="symbol" label="Symbol" sort={sort} onSort={setSort} />
                {COLUMNS.map(([key, label]) => (
                  <SortHeader key={key} column={key} label={label} sort={sort} onSort={setSort} />
                ))}
                <SortHeader column="value" label="Value" sort={sort} onSort={setSort} right />
                <SortHeader column="income" label="Annual income" sort={sort} onSort={setSort} right />
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((h) => (
                <Table.Tr key={h.id}>
                  <Table.Th scope="row" title={h.name}>
                    <SymbolLink symbol={h.symbol} />
                    {!h.cash && <DividendFlag symbol={h.symbol} safety={safety(cache[h.symbol], h.price)} />}
                  </Table.Th>
                  {COLUMNS.map(([key, label]) => {
                    if (h.cash && (key === 'price' || key === 'costPerShare')) {
                      return (
                        <Table.Td key={key}>
                          <Text size="sm" c="dimmed">
                            {key === 'price' ? '$1.00' : 'cash'}
                          </Text>
                        </Table.Td>
                      );
                    }
                    // Cash shows its yield as a percentage; it is stored per $1.
                    const scale = h.cash && key === 'annualDividend' ? 100 : 1;
                    const stored = h[key];
                    const dollars = key !== 'shares' && scale === 1;
                    const shown = stored === undefined ? '' : (dollars ? amount : number)(stored * scale);
                    return (
                      <Table.Td key={key}>
                        <TextInput
                          // Remount when the stored value changes, e.g. after an import.
                          key={stored ?? ''}
                          w={120}
                          aria-label={`${scale === 100 ? 'Yield percent' : label} for ${h.symbol}`}
                          inputMode="decimal"
                          leftSection={dollars ? '$' : undefined}
                          rightSection={scale === 100 ? '%' : undefined}
                          defaultValue={shown}
                          onBlur={(e) => {
                            const text = e.target.value.trim().replace(/%$/, '');
                            const n = parseNumber(text);
                            if (text === shown) return;
                            const clear = text === '' && key !== 'shares';
                            if (clear || (n !== undefined && n >= 0)) {
                              onChange(typed(h, key, n === undefined ? undefined : n / scale));
                            } else e.target.value = shown;
                          }}
                        />
                        {source(h, key) && (
                          <Text size="xs" c="dimmed">
                            {source(h, key)}
                          </Text>
                        )}
                      </Table.Td>
                    );
                  })}
                  <Table.Td ta="right">{h.price === undefined ? '—' : money(h.shares * h.price)}</Table.Td>
                  <Table.Td ta="right">
                    {h.annualDividend === undefined ? '—' : money(h.shares * h.annualDividend)}
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      onClick={() => onRemove(h.id)}
                      aria-label={`Remove ${h.symbol}`}
                      title={`Remove ${h.symbol}`}
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        </>
      )}
    </Paper>
  );
}
