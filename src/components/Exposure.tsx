import { Alert, Button, Group, Paper, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { money } from '../format';
import { LimitError } from '../lib/alphaVantage';
import { loadApiKey } from '../lib/apiKey';
import { duplicates, exposure, fees, fundsToFetch, lookupProfiles, positions } from '../lib/lookThrough';
import { loadCache, mergeCaches, saveCache } from '../lib/market';
import type { Holding } from '../lib/types';
import { DAILY_LIMIT, markExhausted, recordRequest, usage } from '../lib/usage';

const percent = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;
const SHOWN = 25;

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Paper>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz="xl" fw={700}>
        {value}
      </Text>
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
    </Paper>
  );
}

export default function Exposure({ holdings }: { holdings: Holding[] }) {
  const [cache, setCache] = useState(loadCache);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const { positions: list, unpriced } = positions(holdings, cache);
  const pending = fundsToFetch(list, cache);
  const { remaining } = usage();
  const { key } = loadApiKey();

  async function fetchFunds() {
    setBusy(true);
    let latest = loadCache();
    let done = 0;
    let full = false;
    try {
      await lookupProfiles(
        pending,
        key,
        latest,
        (next, symbol) => {
          latest = mergeCaches(loadCache(), next);
          full = !saveCache(latest) || full;
          setCache(latest);
          setMessage(`Looked up ${symbol} (${++done} of ${pending.length})…`);
        },
        { maxRequests: usage().remaining, onRequest: recordRequest },
      );
      setMessage(
        full
          ? 'Browser storage is full, so some of these lookups will be lost when you leave this page.'
          : done < pending.length
            ? "Today's requests are used up. Run it again tomorrow to continue."
            : 'Up to date.',
      );
    } catch (e) {
      if (e instanceof LimitError) markExhausted();
      setMessage(`Stopped: ${(e as Error).message} Anything already fetched has been kept.`);
    }
    setBusy(false);
  }

  if (!list.length) {
    return (
      <Paper>
        <Text>Add holdings with prices to see what is inside this portfolio.</Text>
      </Paper>
    );
  }

  const e = exposure(list);
  const fee = fees(list);
  const pairs = duplicates(list).slice(0, 10);
  const share = (n: number) => percent(e.total ? n / e.total : 0);
  const text = search.trim().toLowerCase();
  const matches = e.companies.filter((c) => !text || c.symbol.toLowerCase().includes(text) || c.name.toLowerCase().includes(text));
  const top10 = e.companies.slice(0, 10).reduce((s, c) => s + c.total, 0);
  const noData = list.filter((p) => p.kind === 'fund' && p.profile === null).map((p) => p.symbol);
  const directly = list.filter((p) => p.kind === 'stock').map((p) => p.symbol);
  const fundCount = list.filter((p) => p.kind === 'fund').length;

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          What you really own
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Fund details are available for {fundCount - pending.length} of {fundCount} funds.
          {directly.length > 0 && ` Counted as individual stocks: ${directly.join(', ')}. Correct any on the Plan tab.`}
        </Text>
        {pending.length > 0 && (
          <Group>
            {key && (
              <Button onClick={fetchFunds} loading={busy} disabled={remaining === 0} leftSection={<IconSearch size={16} />}>
                Get fund details
              </Button>
            )}
            <Text size="sm">
              {key
                ? `${pending.length} ${pending.length === 1 ? 'request' : 'requests'}; ${remaining} of ${DAILY_LIMIT} left today. Largest funds go first.`
                : 'To fetch fund details, first save an Alpha Vantage key on the Portfolio tab.'}
            </Text>
          </Group>
        )}
        <Text role="status" size="sm" mt="sm">
          {message}
        </Text>
      </Paper>

      {(pending.length > 0 || noData.length > 0 || unpriced.length > 0) && (
        <Alert color="blue" title="This picture is incomplete">
          {pending.length > 0 && `Not looked up yet: ${pending.join(', ')}. `}
          {noData.length > 0 && `No fund data for: ${noData.join(', ')}. `}
          {unpriced.length > 0 && `Left out for lack of a price: ${unpriced.join(', ')}.`}
        </Alert>
      )}

      <SimpleGrid cols={{ base: 1, xs: 3 }}>
        <Stat label="Yearly fund fees" value={fee.rows.length ? money(fee.cost) : '—'} note="At today's values" />
        <Stat
          label="Average expense ratio"
          value={fee.averageRatio === undefined ? '—' : percent(fee.averageRatio, 2)}
          note="Across funds with data"
        />
        <Stat label="Your 10 largest companies" value={e.companies.length ? share(top10) : '—'} note="Of the portfolio" />
      </SimpleGrid>

      {e.companies.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            Companies, direct and through funds
          </Title>
          <Text size="sm" c="dimmed" mb="sm">
            Of {money(e.total)}: {share(e.throughFunds)} is in companies through funds, {share(e.stocks)} in stocks you
            hold, {share(e.cash)} in cash, {share(e.other)} in bonds and other fund assets without a symbol, and{' '}
            {share(e.unknown)} in funds with no details. Share classes such as GOOG and GOOGL are listed separately.
          </Text>
          <TextInput
            label="Find a company"
            placeholder="AAPL or Apple"
            w={260}
            mb="sm"
            value={search}
            onChange={(ev) => setSearch(ev.currentTarget.value)}
          />
          <Table striped className="figures">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Company</Table.Th>
                <Table.Th ta="right">Your money</Table.Th>
                <Table.Th ta="right">Share</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {matches.slice(0, SHOWN).map((c) => (
                <Table.Tr key={c.symbol}>
                  <Table.Th scope="row">
                    {c.symbol}
                    <Text size="xs" c="dimmed">
                      {[
                        c.direct > 0 ? `held directly ${money(c.direct)}` : '',
                        ...c.funds.slice(0, 4).map((f) => `${f.symbol} ${money(f.amount)}`),
                        c.funds.length > 4 ? `${c.funds.length - 4} more` : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </Text>
                  </Table.Th>
                  <Table.Td ta="right">{money(c.total)}</Table.Td>
                  <Table.Td ta="right">{share(c.total)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Text size="sm" c="dimmed" mt="sm">
            {matches.length === 0
              ? 'No company matches.'
              : `Showing ${Math.min(matches.length, SHOWN)} of ${matches.length}.`}
          </Text>
        </Paper>
      )}

      {pairs.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            Funds that largely duplicate each other
          </Title>
          <Text size="sm" c="dimmed" mb="sm">
            Pairs sharing 40% or more. Holding both adds less variety than it seems. Check taxes before selling either,
            and compare them on the Compare tab.
          </Text>
          <Table striped className="figures">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Funds</Table.Th>
                <Table.Th ta="right">Overlap</Table.Th>
                <Table.Th ta="right">Your money in both</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {pairs.map((x) => (
                <Table.Tr key={`${x.a.symbol} ${x.b.symbol}`}>
                  <Table.Th scope="row">
                    {x.a.symbol} and {x.b.symbol}
                  </Table.Th>
                  <Table.Td ta="right">{percent(x.weight, 0)}</Table.Td>
                  <Table.Td ta="right">{money(x.a.value + x.b.value)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}

      {fee.rows.length > 0 && (
        <Paper>
          <Title order={3} size="h4" mb="xs">
            Fees by fund
          </Title>
          <Text size="sm" c="dimmed" mb="sm">
            Fees come out of the fund's price, so you never see a bill. Money market cash is not included, and neither
            are account or advisory fees.
            {fee.unknown.length > 0 && ` No expense ratio yet for: ${fee.unknown.join(', ')}.`}
          </Text>
          <Table striped className="figures">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Fund</Table.Th>
                <Table.Th ta="right">Value</Table.Th>
                <Table.Th ta="right">Ratio</Table.Th>
                <Table.Th ta="right">Per year</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {fee.rows.map((r) => (
                <Table.Tr key={r.symbol}>
                  <Table.Th scope="row">{r.symbol}</Table.Th>
                  <Table.Td ta="right">{money(r.value)}</Table.Td>
                  <Table.Td ta="right">{percent(r.ratio, 2)}</Table.Td>
                  <Table.Td ta="right">{money(r.cost)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}
    </Stack>
  );
}
