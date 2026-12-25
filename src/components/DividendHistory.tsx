import { BarChart } from '@mantine/charts';
import { Alert, Badge, Button, Group, Paper, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { money } from '../format';
import { LimitError } from '../lib/alphaVantage';
import { loadApiKey } from '../lib/apiKey';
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

const BADGES: Record<Verdict, { label: string; color: string }> = {
  falling: { label: 'Cut recently', color: 'red' },
  cut: { label: 'Has cut before', color: 'yellow' },
  steady: { label: 'No cuts', color: 'teal' },
  short: { label: 'Short history', color: 'gray' },
  none: { label: 'No dividends', color: 'gray' },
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
      };
    })
    .sort((a, b) => (b.income ?? 0) - (a.income ?? 0));

  // Largest income first, so a limited number of requests covers what matters most.
  const symbols = rows.map((r) => r.symbol);
  const requests = symbols.reduce((n, s) => n + dividendSteps(cache[s]), 0);
  const { remaining } = usage();
  const { key } = loadApiKey();
  const chosen = rows.find((r) => r.symbol === selected && r.record) ?? rows.find((r) => r.record?.years.length);

  async function fetchHistory() {
    setBusy(true);
    let latest = loadCache();
    let done = 0;
    try {
      await lookupDividends(
        symbols,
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
        usage().remaining === 0 && symbols.some((s) => dividendSteps(latest[s]))
          ? "Today's requests are used up. Run it again tomorrow to continue."
          : 'Up to date.',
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
        {requests > 0 && (
          <Group>
            {key && (
              <Button onClick={fetchHistory} loading={busy} disabled={remaining === 0} leftSection={<IconSearch size={16} />}>
                Get dividend history
              </Button>
            )}
            <Text size="sm">
              {key
                ? `About ${requests} requests; ${remaining} of ${DAILY_LIMIT} left today. Largest income goes first.`
                : 'To fetch history, first save an Alpha Vantage key on the Portfolio tab.'}
            </Text>
          </Group>
        )}
        <Text role="status" size="sm" mt="sm">
          {message}
        </Text>
      </Paper>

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
          <Table.ScrollContainer minWidth={520}>
            <Table striped highlightOnHover className="figures">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Symbol</Table.Th>
                  <Table.Th>Record</Table.Th>
                  <Table.Th ta="right">Yearly income</Table.Th>
                  <Table.Th ta="right">1 year</Table.Th>
                  <Table.Th ta="right">5 years</Table.Th>
                  <Table.Th ta="right">10 years</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {known.map((r) => (
                  <Table.Tr key={r.symbol}>
                    <Table.Th scope="row">
                      <UnstyledButton
                        fw={700}
                        fz="sm"
                        td="underline"
                        aria-pressed={r.symbol === chosen?.symbol}
                        onClick={() => setSelected(r.symbol)}
                      >
                        {r.symbol}
                      </UnstyledButton>
                    </Table.Th>
                    <Table.Td>
                      <Badge variant="light" color={BADGES[r.status!].color}>
                        {BADGES[r.status!].label}
                      </Badge>
                    </Table.Td>
                    <Table.Td ta="right">{r.income === undefined ? '—' : money(r.income)}</Table.Td>
                    <Table.Td ta="right">{percent(r.record!.growth[1])}</Table.Td>
                    <Table.Td ta="right">{percent(r.record!.growth[5])}</Table.Td>
                    <Table.Td ta="right">{percent(r.record!.growth[10])}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Text size="sm" c="dimmed" mt="sm">
            Growth is per share, per year, over complete calendar years. A cut is a fall of more than 5%. Special
            one-time payments can look like a cut the following year, and bond and option-income funds vary with
            markets.
          </Text>
        </Paper>
      )}

      {chosen && record && record.years.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            {chosen.symbol} dividends per share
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
          <Table mt="md" className="figures">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Year</Table.Th>
                <Table.Th ta="right">Per share</Table.Th>
                <Table.Th ta="right">Payments</Table.Th>
                <Table.Th ta="right">Change</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {[...record.years].reverse().map((y) => (
                <Table.Tr key={y.year}>
                  <Table.Th scope="row">{y.year}</Table.Th>
                  <Table.Td ta="right">{money(y.total)}</Table.Td>
                  <Table.Td ta="right">{y.count}</Table.Td>
                  <Table.Td ta="right">
                    {percent(y.change)}
                    {y.cut && ' (cut)'}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}
    </Stack>
  );
}
