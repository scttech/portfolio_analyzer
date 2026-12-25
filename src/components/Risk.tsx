import { LineChart } from '@mantine/charts';
import { Alert, Button, Group, Paper, Progress, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useMemo, useSyncExternalStore } from 'react';
import { money } from '../format';
import DataTable from './DataTable';
import SymbolLink from './SymbolLink';
import { loadMassiveKey } from '../lib/apiKey';
import { fetchHistory, jobState, needsHistory, stopHistory, subscribe } from '../lib/historyJob';
import { loadCache, paymentsOf, type MarketCache } from '../lib/market';
import { positions } from '../lib/lookThrough';
import { analyze, correlation, MIN_WEEKS, pairs, weeklyReturns, type Asset } from '../lib/risk';
import type { Holding } from '../lib/types';

/** A total US market fund to compare against. */
const MARKET = 'VTI';
const MATRIX = 12;
const percent = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;
const compact = (n: number) => `$${Intl.NumberFormat('en-US', { notation: 'compact' }).format(n)}`;

/** Total return series; one-time dividends count here, since they were money received. */
function returnsOf(cache: MarketCache, symbol: string) {
  const entry = cache[symbol];
  const payments = entry?.payments;
  const all = payments && entry.adjusted ? payments : paymentsOf(entry);
  return weeklyReturns(entry?.weeks ?? [], all);
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Paper>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz="xl" fw={700}>
        {value}
      </Text>
      <Text size="xs" c="dimmed">
        {note}
      </Text>
    </Paper>
  );
}

function Matrix({ symbols, series }: { symbols: string[]; series: Map<string, number[]> }) {
  return (
    <Table.ScrollContainer minWidth={symbols.length * 56 + 60} type="native">
      <table className="matrix figures">
        <thead>
          <tr>
            <td />
            {symbols.map((s) => (
              <th key={s} scope="col">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {symbols.map((a) => (
            <tr key={a}>
              <th scope="row">{a}</th>
              {symbols.map((b) => {
                const r = correlation(series.get(a)!, series.get(b)!);
                if (a === b || r === undefined) return <td key={b}>—</td>;
                // Capped so the figure stays readable on the strongest colors.
                const strength = Math.round(Math.abs(r) * 70);
                return (
                  <td
                    key={b}
                    style={{ background: `color-mix(in srgb, var(${r < 0 ? '--apart' : '--together'}) ${strength}%, var(--unrelated))` }}
                  >
                    {r.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Table.ScrollContainer>
  );
}

export default function Risk({ holdings }: { holdings: Holding[] }) {
  const job = useSyncExternalStore(subscribe, jobState);
  // Read again as each symbol arrives.
  const cache = useMemo(() => loadCache(), [job]);
  const massive = loadMassiveKey().key;

  const { positions: list, unpriced } = positions(holdings, cache);
  const symbols = [...new Set([MARKET, ...list.filter((p) => p.kind !== 'cash').map((p) => p.symbol)])];
  const pending = symbols.filter((s) => needsHistory(cache[s]));

  const assets: Asset[] = list.map((p) => {
    if (p.kind !== 'cash') return { symbol: p.symbol, value: p.value, returns: returnsOf(cache, p.symbol) };
    const held = holdings.filter((h) => h.symbol === p.symbol);
    const income = held.reduce((s, h) => s + (h.annualDividend ?? 0) * h.shares, 0);
    return { symbol: p.symbol, value: p.value, returns: income / p.value };
  });
  const result = analyze(assets, returnsOf(cache, MARKET));

  if (!list.length) {
    return (
      <Paper>
        <Text>Add holdings with prices to see how they have moved.</Text>
      </Paper>
    );
  }

  const priceOnly = result?.holdings.filter((h) => !h.cash && !cache[h.symbol]?.payments).map((h) => h.symbol) ?? [];
  const covered = result ? result.total / list.reduce((s, p) => s + p.value, 0) : 0;

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Risk and correlation
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          How your holdings have moved over up to two years of weekly prices, dividends included. It describes the past,
          not what will happen.
        </Text>
        {job.running ? (
          <Stack gap="xs">
            <Progress value={job.total ? (job.done / job.total) * 100 : 0} aria-label="Price history fetched" />
            <Group>
              <Button variant="default" onClick={stopHistory}>
                Stop
              </Button>
              <Text size="sm">
                {job.total
                  ? `${job.done} of ${job.total} symbols, about ${Math.max(Math.ceil((job.total - job.done) / 5), 1)} min left.`
                  : ''}{' '}
                You can use other tabs while this runs; keep the page open.
              </Text>
            </Group>
          </Stack>
        ) : (
          pending.length > 0 && (
            <Group>
              {massive && (
                <Button onClick={() => fetchHistory(symbols)} leftSection={<IconSearch size={16} />}>
                  Get price history
                </Button>
              )}
              <Text size="sm">
                {massive
                  ? `${pending.length} ${pending.length === 1 ? 'symbol' : 'symbols'} to fetch, about ${Math.ceil(pending.length / 5)} min at Massive's 5 requests a minute. ${MARKET} is included for comparison.`
                  : 'To fetch price history, first save a Massive key on the Portfolio tab.'}
              </Text>
            </Group>
          )
        )}
        <Text role="status" size="sm" mt="sm">
          {job.message}
        </Text>
      </Paper>

      {!result ? (
        <Alert color="blue">
          Nothing to measure yet. This needs about a year of weekly prices for {MARKET} and at least one of your holdings.
        </Alert>
      ) : (
        <Results result={result} priceOnly={priceOnly} covered={covered} unpriced={unpriced} />
      )}
    </Stack>
  );
}

function Results({ result, priceOnly, covered, unpriced }: {
  result: NonNullable<ReturnType<typeof analyze>>;
  priceOnly: string[];
  covered: number;
  unpriced: string[];
}) {
  const { portfolio, market, weeks, holdings, series, total, leftOut } = result;
  const mine = portfolio.stats;
  const all = pairs(series);
  const average = all.length ? all.reduce((s, p) => s + p.r, 0) / all.length : undefined;
  const largest = holdings
    .filter((h) => series.has(h.symbol))
    .sort((a, b) => b.value - a.value)
    .slice(0, MATRIX)
    .map((h) => h.symbol);

  let a = 10_000;
  let b = 10_000;
  const growth = weeks.map((week, i) => {
    a *= 1 + portfolio.returns[i];
    b *= 1 + market.returns[i];
    return { week, 'Your mix': Math.round(a), [MARKET]: Math.round(b) };
  });

  return (
    <>
      {(leftOut.length > 0 || priceOnly.length > 0 || unpriced.length > 0) && (
        <Alert color="blue" title={`This covers ${percent(covered, 0)} of your priced holdings`}>
          {leftOut.length > 0 && `Left out, with less than ${MIN_WEEKS} weeks of history (mutual funds have none): ${leftOut.join(', ')}. `}
          {priceOnly.length > 0 && `Price changes only, dividends not looked up: ${priceOnly.join(', ')}. `}
          {unpriced.length > 0 && `No price: ${unpriced.join(', ')}.`}
        </Alert>
      )}

      <Text size="sm">
        {weeks.length} weeks to {weeks[weeks.length - 1]}, as if you had held today's mix the whole time. A period this
        short may not include a serious crash, so expect that things can get worse than shown.
      </Text>

      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }}>
        <Stat label="Typical yearly swing" value={percent(mine.swing)} note={`${MARKET}: ${percent(market.stats.swing)}. Lower is steadier.`} />
        <Stat
          label="Worst drop from a high"
          value={percent(mine.drop)}
          note={`${MARKET}: ${percent(market.stats.drop)}. On ${money(total)} today that is ${money(-mine.drop * total)}${mine.dropFrom ? `. ${mine.dropFrom} to ${mine.dropTo}` : ''}.`}
        />
        <Stat label="For each 1% market move" value={`${portfolio.beta.toFixed(2)}%`} note={`How far your mix has tended to move when ${MARKET} moves 1%.`} />
        <Stat label="Return per year" value={percent(mine.annual)} note={`${MARKET}: ${percent(market.stats.annual)}. Worst week: ${percent(mine.worstWeek)}.`} />
      </SimpleGrid>

      <Paper>
        <Title order={3} size="h4" mb="sm">
          $10,000 in your mix and in {MARKET}
        </Title>
        <LineChart
          h={260}
          data={growth}
          dataKey="week"
          series={[
            { name: 'Your mix', color: 'var(--series-1)' },
            { name: MARKET, color: 'var(--series-2)' },
          ]}
          curveType="linear"
          withDots={false}
          strokeWidth={2}
          withLegend
          legendProps={{ itemSorter: null }}
          valueFormatter={money}
          yAxisProps={{ width: 70, tickFormatter: compact, domain: ['auto', 'auto'] }}
          xAxisProps={{ minTickGap: 24 }}
        />
      </Paper>

      <Paper>
        <Title order={3} size="h4" mb="xs">
          Where the swings come from
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          A holding with a larger share of swings than of money adds more than its size in risk.
        </Text>
        <DataTable
          rows={holdings}
          rowKey={(h) => h.symbol}
          search={(h) => h.symbol}
          searchLabel="Find a holding"
          minWidth={560}
          columns={[
            { label: 'Holding', value: (h) => h.symbol, cell: (h) => <SymbolLink symbol={h.symbol} /> },
            { label: 'Share of money', right: true, value: (h) => h.weight, cell: (h) => percent(h.weight) },
            { label: 'Share of swings', right: true, value: (h) => h.contribution, cell: (h) => percent(h.contribution) },
            { label: 'Yearly swing', right: true, value: (h) => h.stats.swing, cell: (h) => percent(h.stats.swing) },
            { label: 'Worst drop', right: true, value: (h) => h.stats.drop, cell: (h) => percent(h.stats.drop) },
            { label: 'Per 1% market', right: true, value: (h) => h.beta, cell: (h) => `${h.beta.toFixed(2)}%` },
          ]}
        />
      </Paper>

      {all.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            What moves together
          </Title>
          <Text size="sm" c="dimmed" mb="sm">
            1.00 means two holdings rose and fell in step, 0 means no relation and below 0 means they tended to move in
            opposite directions. Holdings near 1.00 add little variety to each other. Average across all pairs:{' '}
            {average!.toFixed(2)}.
          </Text>
          {largest.length > 1 && (
            <>
              <Text size="sm" fw={700} mb={4}>
                Your {largest.length} largest
              </Text>
              <Matrix symbols={largest} series={series} />
            </>
          )}
          <Text size="sm" fw={700} mt="md" mb={4}>
            All pairs
          </Text>
          <DataTable
            rows={all}
            rowKey={(p) => `${p.a} ${p.b}`}
            search={(p) => `${p.a} ${p.b}`}
            searchLabel="Find a holding's pairs"
            limit={15}
            columns={[
              {
                label: 'Holdings',
                value: (p) => p.a,
                cell: (p) => (
                  <>
                    <SymbolLink symbol={p.a} /> and <SymbolLink symbol={p.b} />
                  </>
                ),
              },
              { label: 'Correlation', right: true, value: (p) => p.r, cell: (p) => p.r.toFixed(2) },
            ]}
          />
        </Paper>
      )}
    </>
  );
}
