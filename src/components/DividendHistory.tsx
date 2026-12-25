import { BarChart } from '@mantine/charts';
import { Alert, Badge, Box, Button, Group, Paper, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { money } from '../format';
import DataTable from './DataTable';
import LimitNote from './LimitNote';
import PayoutRatios from './PayoutRatios';
import SafetySignals from './SafetySignals';
import { isStock } from '../lib/funds';
import { safety } from '../lib/safety';
import SymbolLink from './SymbolLink';
import { LimitError } from '../lib/alphaVantage';
import { loadApiKey, loadMassiveKey } from '../lib/apiKey';
import { afterMassive, updateFromMassive } from '../lib/massive';
import { dividendRecord, verdict, type Verdict } from '../lib/dividendGrowth';
import { dividendSteps, lookupDividends } from '../lib/dividendLookup';
import { loadCache, mergeCaches, saveCache, type MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';
import { DAILY_LIMIT, markExhausted, recordRequest, usage } from '../lib/usage';

interface Props {
  holdings: Holding[];
  onData: (cache: MarketCache) => void;
}

const percent = (n: number | undefined) => (n === undefined ? '—' : `${n > 0 ? '+' : ''}${(n * 100).toFixed(1)}%`);

// Listed in the legend in this order, worst first. The meanings mirror verdict().
const BADGES: Record<Verdict, { label: string; color: string; meaning: string }> = {
  falling: {
    label: 'Cut recently',
    color: 'red',
    meaning: 'Payments have stopped, the latest is more than 5% below a year earlier, or last year was a cut.',
  },
  cut: { label: 'Has cut before', color: 'yellow', meaning: 'An earlier year paid over 5% less than the year before it.' },
  steady: { label: 'No cuts', color: 'teal', meaning: 'At least 3 full years of history, with no cut found.' },
  short: { label: 'Short history', color: 'gray', meaning: 'Fewer than 3 full years, too few to judge.' },
  none: { label: 'No dividends', color: 'gray', meaning: 'No regular payments found.' },
};

export default function DividendHistory({ holdings, onData }: Props) {
  const [cache, setCache] = useState(loadCache);
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const rows = holdings
    // Zero income stays in: a holding that stopped paying is the worst kind of cut.
    .filter((h) => !h.cash)
    .map((h) => {
      const record = dividendRecord(cache[h.symbol]);
      return {
        symbol: h.symbol,
        income: h.annualDividend === undefined ? undefined : h.annualDividend * h.shares,
        record,
        status: record && verdict(record),
        safety: safety(cache[h.symbol], h.price),
      };
    })
    .sort((a, b) => (b.income ?? 0) - (a.income ?? 0));

  const isDirect = new Set(holdings.filter((h) => !h.cash && isStock(h)).map((h) => h.symbol));
  // A stock known to pay nothing has no ratio worth a request.
  const stocks = rows.filter((r) => isDirect.has(r.symbol) && r.income !== 0);

  // Largest income first, so a limited number of requests covers what matters most.
  const symbols = rows.map((r) => r.symbol);
  const pending = symbols.filter((s) => dividendSteps(cache[s])).length;
  const estimate = afterMassive(cache, symbols);
  // What Alpha Vantage is still needed for.
  const requests = symbols.reduce((n, s) => n + dividendSteps(estimate[s]), 0);
  const massive = loadMassiveKey().key;
  const { remaining } = usage();
  const { key } = loadApiKey();
  const chosen = rows.find((r) => r.symbol === selected && r.record) ?? rows.find((r) => r.record?.years.length);

  async function fetchHistory() {
    setBusy(true);
    let latest = loadCache();
    let done = 0;
    try {
      if (massive) {
        setMessage('Getting dividends from Massive…');
        await updateFromMassive(symbols, (next) => {
          setCache(next);
          onData(next);
        });
        latest = loadCache();
      }
      await lookupDividends(
        key ? symbols : [],
        key,
        latest,
        (next, symbol) => {
          latest = mergeCaches(loadCache(), next);
          saveCache(latest);
          setCache(latest);
          onData(latest);
          setMessage(`Looked up ${symbol} (${++done} answers so far)…`);
        },
        { maxRequests: usage().remaining, onRequest: recordRequest },
      );
      setMessage(
        !symbols.some((s) => dividendSteps(latest[s]))
          ? 'Up to date.'
          : key
            ? "Today's Alpha Vantage requests are used up. Run it again tomorrow to continue."
            : 'Add an Alpha Vantage key for the symbols Massive does not cover.',
      );
    } catch (e) {
      if (e instanceof LimitError) markExhausted();
      setMessage(`Stopped: ${(e as Error).message} Anything already fetched has been kept.`);
    }
    setBusy(false);
  }

  const known = rows.filter((r) => r.record);
  const income = known.reduce((s, r) => s + (r.income ?? 0), 0);
  const falling = known.filter((r) => r.status === 'falling');
  const growing = known.filter((r) => r.record!.growth[5] !== undefined && r.income);
  const growingIncome = growing.reduce((s, r) => s + r.income!, 0);
  const averageGrowth = growingIncome
    ? growing.reduce((s, r) => s + r.record!.growth[5]! * r.income!, 0) / growingIncome
    : undefined;
  const record = chosen?.record;

  if (!rows.length) {
    return (
      <Paper>
        <Text>No holdings to check in this portfolio yet.</Text>
      </Paper>
    );
  }

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Dividend growth and cuts
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          History is available for {known.length} of {rows.length} holdings.
        </Text>
        {pending > 0 && (
          <Group>
            {(key || massive) && (
              <Button onClick={fetchHistory} loading={busy} disabled={!massive && remaining === 0} leftSection={<IconSearch size={16} />}>
                Get dividend history
              </Button>
            )}
            <Text size="sm">
              {massive ? 'Massive covers most symbols in about a minute. ' : ''}
              {key
                ? requests > 0 && `About ${requests} Alpha Vantage ${requests === 1 ? 'request' : 'requests'}; ${remaining} of ${DAILY_LIMIT} left today. Largest income goes first.`
                : !massive && 'To fetch history, first save a Massive or Alpha Vantage key on the Portfolio tab.'}
            </Text>
          </Group>
        )}
        <Text role="status" size="sm" mt="sm">
          {message}
        </Text>
      </Paper>

      {requests > 0 && !busy && (
        <LimitNote
          hasKey={Boolean(key)}
          missing={`dividend history for ${symbols.filter((s) => dividendSteps(estimate[s])).join(', ')}`}
        />
      )}

      {falling.length > 0 && (
        <Alert color="red" title={`Dividends recently cut: ${falling.map((r) => r.symbol).join(', ')}`}>
          Together that is {money(falling.reduce((s, r) => s + (r.income ?? 0), 0))} of the {money(income)} yearly income
          checked so far. Select one below to see its history before deciding anything.
        </Alert>
      )}

      {known.length > 0 && (
        <Paper>
          {averageGrowth !== undefined && (
            <Text mb="sm">
              Weighted by income, dividends per share have grown {percent(averageGrowth)} a year over 5 years.
            </Text>
          )}
          <DataTable
            rows={known}
            rowKey={(r) => r.symbol}
            search={(r) => r.symbol}
            searchLabel="Find a symbol"
            filters={[
              {
                label: 'Record',
                options: Object.entries(BADGES).map(([status, badge]) => ({
                  label: badge.label,
                  test: (r: (typeof known)[number]) => r.status === status,
                })),
              },
            ]}
            minWidth={520}
            columns={[
              {
                label: 'Symbol',
                value: (r) => r.symbol,
                cell: (r) => (
                  <Group gap={6} wrap="nowrap">
                    <UnstyledButton
                      fw={700}
                      fz="sm"
                      td="underline"
                      aria-pressed={r.symbol === chosen?.symbol}
                      onClick={() => setSelected(r.symbol)}
                    >
                      {r.symbol}
                    </UnstyledButton>
                    <SymbolLink symbol={r.symbol} iconOnly />
                  </Group>
                ),
              },
              {
                label: 'Record',
                // Worst first, in the legend's order.
                value: (r) => Object.keys(BADGES).indexOf(r.status!),
                cell: (r) => (
                  <Badge variant="light" color={BADGES[r.status!].color}>
                    {BADGES[r.status!].label}
                  </Badge>
                ),
              },
              { label: 'Yearly income', right: true, value: (r) => r.income, cell: (r) => (r.income === undefined ? '—' : money(r.income)) },
              ...([1, 5, 10] as const).map((n) => ({
                label: n === 1 ? '1 year' : `${n} years`,
                right: true,
                value: (r: (typeof known)[number]) => r.record!.growth[n],
                cell: (r: (typeof known)[number]) => percent(r.record!.growth[n]),
              })),
            ]}
          />
          <Stack component="dl" aria-label="What each record means" gap={6} mt="sm" mb={0}>
            {Object.values(BADGES).map((badge) => (
              <Group key={badge.label} wrap="nowrap" align="flex-start" gap="sm">
                <Box component="dt" w={130} style={{ flexShrink: 0 }}>
                  <Badge variant="light" color={badge.color}>
                    {badge.label}
                  </Badge>
                </Box>
                <Text component="dd" size="sm" m={0}>
                  {badge.meaning}
                </Text>
              </Group>
            ))}
          </Stack>
          <Text size="sm" c="dimmed" mt="sm">
            Growth is per share, per year, over complete calendar years, leaving out payments marked as one-time. Unmarked
            one-time payments can look like a cut the following year, and bond and option-income funds vary with
            markets.
          </Text>
        </Paper>
      )}

      {known.some((r) => r.safety) && (
        <SafetySignals rows={known.flatMap((r) => (r.safety ? [{ symbol: r.symbol, income: r.income, safety: r.safety }] : []))} />
      )}

      {stocks.length > 0 && <PayoutRatios stocks={stocks} cache={cache} onCache={setCache} />}

      {chosen && record && record.years.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            <SymbolLink symbol={chosen.symbol} /> dividends per share
          </Title>
          {record.recentFall !== undefined && (
            <Text size="sm" mb="xs">
              {record.recentFall === -1
                ? 'Payments appear to have stopped.'
                : `The latest payments are ${percent(record.recentFall)} against a year earlier.`}
            </Text>
          )}
          <Text size="sm" c="dimmed" mb="md">
            By calendar year, adjusted for splits. {record.soFar.year} is not over, so it is left out of growth:{' '}
            {money(record.soFar.total)} from {record.soFar.count} payments so far.
          </Text>
          <BarChart
            h={260}
            data={record.years.map((y) => ({ year: String(y.year), 'Per share': Number(y.total.toFixed(4)) }))}
            dataKey="year"
            series={[{ name: 'Per share', color: 'var(--series-1)' }]}
            valueFormatter={money}
            barProps={{ radius: [4, 4, 0, 0], maxBarSize: 36 }}
            yAxisProps={{ width: 60 }}
          />
          <Box mt="md">
            <DataTable
              key={chosen.symbol}
              rows={[...record.years].reverse()}
              rowKey={(y) => y.year}
              columns={[
                { label: 'Year', value: (y) => y.year, cell: (y) => y.year },
                { label: 'Per share', right: true, value: (y) => y.total, cell: (y) => money(y.total) },
                { label: 'Payments', right: true, value: (y) => y.count, cell: (y) => y.count },
                { label: 'Change', right: true, value: (y) => y.change, cell: (y) => `${percent(y.change)}${y.cut ? ' (cut)' : ''}` },
              ]}
            />
          </Box>
        </Paper>
      )}
    </Stack>
  );
}
