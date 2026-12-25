import { LineChart } from '@mantine/charts';
import { Alert, Autocomplete, Button, Group, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { money } from '../format';
import DataTable from './DataTable';
import DividendCheck from './DividendCheck';
import LimitNote from './LimitNote';
import SymbolLink from './SymbolLink';
import { LimitError } from '../lib/alphaVantage';
import { loadApiKey, loadMassiveKey } from '../lib/apiKey';
import { afterMassive, updateFromMassive } from '../lib/massive';
import { cleanSymbol, isMoneyMarket } from '../lib/cash';
import { describeCuts, dividendRecord } from '../lib/dividendGrowth';
import { KNOWN_SYMBOLS } from '../lib/categories';
import { isStock } from '../lib/funds';
import { lookupEarnings, needsEarnings } from '../lib/payout';
import { annualized, fundSteps, growth, lookupFunds, overlap, summary, worstDrop } from '../lib/fundCompare';
import { loadCache, mergeCaches, saveCache, type MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';
import { DAILY_LIMIT, markExhausted, recordRequest, usage } from '../lib/usage';

interface Props {
  holdings: Holding[];
  onData: (cache: MarketCache) => void;
}

const PARTS = {
  GLOBAL_QUOTE: 'prices',
  DIVIDENDS: 'dividends',
  SPLITS: 'split history',
  ETF_PROFILE: 'fees, holdings, overlap and sectors',
  TIME_SERIES_MONTHLY_ADJUSTED: 'total returns and the growth chart',
} as const;

const percent = (n: number | undefined, digits = 1) => (n === undefined ? '—' : `${(n * 100).toFixed(digits)}%`);
const compact = (n: number) => `$${Intl.NumberFormat('en-US', { notation: 'compact' }).format(n)}`;
const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

function Figures({ heads, rows }: { heads: string[]; rows: [string, string, string][] }) {
  return (
    <Table.ScrollContainer minWidth={280}>
      <Table striped className="figures">
        <Table.Thead>
          <Table.Tr>
            {heads.map((h, i) => (
              <Table.Th key={h} ta={i ? 'right' : undefined}>
                {h}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map(([label, x, y]) => (
            <Table.Tr key={label}>
              <Table.Th scope="row">{label}</Table.Th>
              <Table.Td ta="right">{x}</Table.Td>
              <Table.Td ta="right">{y}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

export default function FundCompare({ holdings, onData }: Props) {
  const [drafts, setDrafts] = useState(['', '']);
  const [cache, setCache] = useState(loadCache);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const symbols = drafts.map(cleanSymbol);
  const [a, b] = symbols;
  const cash = symbols.find((s) => s && isMoneyMarket(s));
  const ready = Boolean(a && b && a !== b && !cash);
  const { key } = loadApiKey();
  // Only a company has a payout ratio: what you call a stock, or one with no fund data.
  const isCompany = (s: string, latest: MarketCache) => {
    const held = holdings.find((h) => h.symbol === s);
    return held ? isStock(held) : latest[s]?.profile === null && isStock({ id: s, symbol: s, shares: 0 });
  };
  const noPayout = (latest: MarketCache) => symbols.filter((s) => isCompany(s, latest) && needsEarnings(latest[s]));
  const pending = ready && (symbols.some((s) => fundSteps(cache[s]).length > 0) || (Boolean(key) && noPayout(cache).length > 0));
  const estimate = afterMassive(cache, symbols);
  // What Alpha Vantage is still needed for.
  const requests = ready ? symbols.reduce((n, s) => n + fundSteps(estimate[s]).length, 0) + noPayout(cache).length : 0;
  const massive = loadMassiveKey().key;
  const { remaining } = usage();

  const suggestions = [
    ...new Set([...holdings.filter((h) => !h.cash).map((h) => h.symbol), ...KNOWN_SYMBOLS]),
  ]
    .filter((s) => !isMoneyMarket(s))
    .sort();

  async function fetchData() {
    setBusy(true);
    let latest = loadCache();
    let done = 0;
    try {
      if (massive) {
        setMessage('Getting prices and dividends from Massive…');
        await updateFromMassive(symbols, (next) => {
          setCache(next);
          onData(next);
        });
        latest = loadCache();
        setMessage('');
      }
      const store = (next: MarketCache, symbol: string) => {
        latest = mergeCaches(loadCache(), next);
        saveCache(latest);
        setCache(latest);
        onData(latest);
        setMessage(`Looked up ${symbol} (${++done} answers so far)…`);
      };
      const limits = () => ({ maxRequests: usage().remaining, onRequest: recordRequest });
      const { unknown } = await lookupFunds(key ? symbols : [], key, latest, store, limits());
      // Asked after the fund data, which is what shows whether a symbol is a company.
      if (key) {
        await lookupEarnings(noPayout(latest).filter((s) => !unknown.includes(s)), key, latest, store, limits());
      }
      setMessage(
        unknown.length
          ? `No price found for: ${unknown.join(', ')}. Check the symbols.`
          : usage().remaining === 0 && symbols.some((s) => fundSteps(latest[s]).length)
            ? "Today's requests are used up. Try again tomorrow for the rest."
            : '',
      );
    } catch (e) {
      if (e instanceof LimitError) markExhausted();
      setMessage(`Stopped: ${(e as Error).message} Anything already fetched has been kept.`);
    }
    setBusy(false);
  }

  const entries = symbols.map((s) => cache[s]);
  const facts = entries.map((e) => summary(e));
  const profiles = entries.map((e) => e?.profile ?? undefined);
  const series = growth(entries[0]?.history ?? [], entries[1]?.history ?? []);
  // What is still blank for either fund, in words.
  const missing = ready
    ? [...new Set(symbols.flatMap((s) => fundSteps(cache[s]).map((step) => PARTS[step])))].join(', ')
    : '';
  const known = ready && entries.some((e) => e && (e.price || e.profile || e.history));
  const heads = ['Measure', a, b];
  const pair = (label: string, show: (i: number) => string): [string, string, string] => [label, show(0), show(1)];

  const owned = (s: string) => {
    const shares = holdings.filter((h) => h.symbol === s).reduce((n, h) => Math.max(n, h.shares), 0);
    return shares ? 'Yes' : 'No';
  };

  const rows = [
    pair('Price', (i) => (facts[i].price === undefined ? '—' : money(facts[i].price!))),
    pair('Dividends per share, past year', (i) => (facts[i].dividend === undefined ? '—' : money(facts[i].dividend!))),
    pair('Dividend yield', (i) => percent(facts[i].yield, 2)),
    pair('Yearly income per $10,000', (i) => (facts[i].yield === undefined ? '—' : money(facts[i].yield! * 10_000))),
    pair('Dividend growth, 5 years (per year)', (i) => percent(dividendRecord(entries[i])?.growth[5])),
    pair('Dividend cuts', (i) => describeCuts(dividendRecord(entries[i]))),
    pair('Expense ratio', (i) => percent(profiles[i]?.expenseRatio, 2)),
    pair('Yearly fee per $10,000', (i) =>
      profiles[i]?.expenseRatio === undefined ? '—' : money(profiles[i]!.expenseRatio! * 10_000),
    ),
    pair('Fund size', (i) => (profiles[i]?.netAssets ? compact(profiles[i]!.netAssets!) : '—')),
    pair('Started', (i) => profiles[i]?.inception ?? '—'),
    ...[1, 3, 5, 10].map((y) =>
      pair(`Total return, ${y} ${y === 1 ? 'year' : 'years (per year)'}`, (i) =>
        percent(annualized(entries[i]?.history, y)),
      ),
    ),
    pair('You own it', (i) => owned(symbols[i])),
  ];

  const sectorNames = [...new Set(profiles.flatMap((p) => p?.sectors.map(([name]) => name) ?? []))];
  const sector = (i: number, name: string) =>
    profiles[i]?.sectors.length ? percent(profiles[i]!.sectors.find((s) => s[0] === name)?.[1] ?? 0) : '—';

  const common = profiles[0]?.holdings.length && profiles[1]?.holdings.length ? overlap(profiles[0], profiles[1]) : undefined;

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Compare two funds
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Pick from the list or type any ETF or stock symbol.
        </Text>
        <Group align="flex-end">
          {[0, 1].map((i) => (
            <Autocomplete
              key={i}
              label={i ? 'Second fund' : 'First fund'}
              placeholder={i ? 'VYM' : 'SCHD'}
              w={200}
              limit={20}
              disabled={busy}
              data={suggestions}
              value={drafts[i]}
              onChange={(v) => {
                setDrafts((d) => d.map((x, j) => (j === i ? v.toUpperCase() : x)));
                setMessage('');
              }}
            />
          ))}
          {pending && (key || massive) && (
            <Button onClick={fetchData} loading={busy} disabled={!massive && remaining === 0} leftSection={<IconSearch size={16} />}>
              Get data
            </Button>
          )}
        </Group>
        {pending && (
          <Text size="sm" mt="sm">
            {key
              ? `Needs ${requests} Alpha Vantage ${requests === 1 ? 'request' : 'requests'}; ${remaining} of ${DAILY_LIMIT} left today.`
              : massive
                ? 'Fees, holdings and returns also need an Alpha Vantage key.'
                : 'To fetch data, first save an API key on the Portfolio tab.'}
          </Text>
        )}
        {cash && <Text size="sm" mt="sm">{cash} is a money market fund, so there is nothing to compare.</Text>}
        {a && a === b && <Text size="sm" mt="sm">Choose two different symbols.</Text>}
        <Text role="status" size="sm" mt="sm">
          {message}
        </Text>
      </Paper>

      {missing && !busy && <LimitNote hasKey={Boolean(key)} missing={missing} />}

      {known && (
        <Paper>
          <Title order={3} size="h4" mb="sm">
            Side by side
          </Title>
          <Figures heads={heads} rows={rows} />
          <Text size="sm" c="dimmed" mt="sm">
            Total return includes reinvested dividends, before taxes. Past returns do not predict future returns. A dash
            means no data, or a fund too young for that period.
          </Text>
        </Paper>
      )}

      {known && (
        <Paper>
          <Title order={3} size="h4" mb="sm">
            Dividend safety signals
          </Title>
          <SimpleGrid cols={{ base: 1, xs: 2 }}>
            {symbols.map((s, i) => (
              <div key={s}>
                <Text fw={700} mb={4}>
                  {s}
                </Text>
                <DividendCheck entry={entries[i]} price={facts[i].price} stock={isCompany(s, cache)} />
              </div>
            ))}
          </SimpleGrid>
          <Text size="sm" c="dimmed" mt="sm">
            Based on past payments, prices and, for a company, its payout ratio. No signal does not mean a dividend is
            safe.
          </Text>
        </Paper>
      )}

      {known && series.length > 1 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            Growth of $10,000
          </Title>
          <Text size="sm" c="dimmed" mb="md">
            {series[0].month} to {series[series.length - 1].month}, the period both have data for, dividends reinvested.
            Worst drop from a high (month-end): {a} {percent(worstDrop(series.map((p) => p.a)))}, {b}{' '}
            {percent(worstDrop(series.map((p) => p.b)))}.
          </Text>
          <LineChart
            h={280}
            data={series.map((p) => ({ month: p.month, [a]: Math.round(p.a), [b]: Math.round(p.b) }))}
            dataKey="month"
            series={[
              { name: a, color: 'var(--series-1)' },
              { name: b, color: 'var(--series-2)' },
            ]}
            curveType="linear"
            withDots={false}
            strokeWidth={2}
            withLegend
            legendProps={{ itemSorter: null }}
            valueFormatter={money}
            yAxisProps={{ width: 70, tickFormatter: compact }}
            xAxisProps={{ minTickGap: 24 }}
          />
        </Paper>
      )}

      {known && entries.some((e) => e?.profile === null) && (
        <Alert color="blue">
          No fund holdings or fees for {symbols.filter((_, i) => entries[i]?.profile === null).join(' and ')}. This is
          normal for single companies and some mutual funds.
        </Alert>
      )}

      {known && common && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            Overlap: {percent(common.weight, 0)}
          </Title>
          <Text size="sm" mb="sm">
            About {percent(common.weight, 0)} of each dollar goes into the same companies in both ({common.shared.length}{' '}
            shared). The higher this is, the less holding both adds.
          </Text>
          {common.shared.length > 0 && (
            <DataTable
              key={`${a} ${b}`}
              rows={common.shared}
              rowKey={(s) => s.symbol}
              search={(s) => s.symbol}
              searchLabel="Find a shared holding"
              limit={10}
              columns={[
                { label: 'Shared holding', value: (s) => s.symbol, cell: (s) => <SymbolLink symbol={s.symbol} /> },
                { label: a, right: true, value: (s) => s.a, cell: (s) => percent(s.a) },
                { label: b, right: true, value: (s) => s.b, cell: (s) => percent(s.b) },
              ]}
            />
          )}
        </Paper>
      )}

      {known && profiles.some((p) => p?.holdings.length) && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {profiles.map((p, i) => (
            <Paper key={i}>
              <Title order={3} size="h4" mb="xs">
                <SymbolLink symbol={symbols[i]} /> top holdings
              </Title>
              <DataTable
                key={symbols[i]}
                rows={p?.holdings ?? []}
                rowKey={([symbol, , name]) => `${symbol} ${name}`}
                search={([symbol, , name]) => `${symbol} ${name}`}
                searchLabel="Find a holding"
                limit={10}
                columns={[
                  { label: 'Symbol', value: (h) => h[0], cell: (h) => <SymbolLink symbol={h[0]} /> },
                  { label: 'Name', value: (h) => h[2], cell: (h) => title(h[2]) },
                  { label: 'Weight', right: true, value: (h) => h[1], cell: (h) => percent(h[1]) },
                ]}
              />
              {!p?.holdings.length && <Text size="sm">No data.</Text>}
            </Paper>
          ))}
        </SimpleGrid>
      )}

      {known && sectorNames.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="sm">
            Sectors
          </Title>
          <DataTable
            key={`${a} ${b}`}
            rows={sectorNames}
            rowKey={(name) => name}
            columns={[
              { label: 'Sector', value: (name) => name, cell: (name) => title(name) },
              ...[0, 1].map((i) => ({
                label: symbols[i],
                right: true,
                value: (name: string) =>
                  profiles[i]?.sectors.length ? (profiles[i]!.sectors.find((s) => s[0] === name)?.[1] ?? 0) : undefined,
                cell: (name: string) => sector(i, name),
              })),
            ]}
          />
        </Paper>
      )}
    </Stack>
  );
}
