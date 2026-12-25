import { Alert, Button, Checkbox, Group, Loader, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState, useSyncExternalStore } from 'react';
import { loadApiKey, loadMassiveKey } from '../lib/apiKey';
import { alphaEstimate, autoFetch, canFetch, fetchAll, fetchState, items, needs, setAutoFetch, stopAll, subscribeFetch, type Needs } from '../lib/fetchAll';
import { jobState, subscribe } from '../lib/historyJob';
import { loadCache } from '../lib/market';
import type { Portfolio } from '../lib/types';
import { DAILY_LIMIT, usage } from '../lib/usage';

const KINDS: [key: keyof Needs, label: string, use: string][] = [
  ['price', 'Prices', 'Totals and every view'],
  ['dividends', 'Dividend history', 'Income, calendar, safety signals'],
  ['profile', 'Fund holdings and fees', 'What you own'],
  ['earnings', 'Payout ratios', 'Stock safety signals'],
  ['weeks', 'Price history', 'Risk'],
];
const SHOWN = 8;

export default function DataStatus({ portfolios }: { portfolios: Portfolio[] }) {
  const job = useSyncExternalStore(subscribeFetch, fetchState);
  const history = useSyncExternalStore(subscribe, jobState);
  const [auto, setAuto] = useState(autoFetch);
  const list = items(portfolios);
  const cache = loadCache();
  const missing = needs(list, cache);
  const requests = alphaEstimate(list, cache);
  const massive = loadMassiveKey().key;
  const { key } = loadApiKey();
  const { remaining } = usage();

  const days = requests > remaining ? Math.ceil((requests - remaining) / DAILY_LIMIT) : 0;
  const minutes = massive ? Math.ceil(missing.weeks.length / 5) : 0;
  const nothing = !canFetch(list, cache, { alpha: Boolean(key), massive: Boolean(massive) });
  const complete = KINDS.every(([k]) => missing[k].length === 0);

  if (!list.length) {
    return (
      <Paper>
        <Text>Add holdings on the Portfolio tab first.</Text>
      </Paper>
    );
  }

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Fetch everything
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Looks up what the other views need for the {list.length} symbols in all your portfolios, current ones and
          largest holdings first. Saved answers are reused, so running it again only fetches what is missing or old.
        </Text>
        {!massive && !key && <Alert color="blue">Save a Massive or Alpha Vantage key on the Portfolio tab first.</Alert>}
        {(massive || key) && (
          <>
            <Group mb="sm">
              {job.running ? (
                <>
                  <Loader size="sm" />
                  <Button variant="default" onClick={stopAll}>
                    Stop
                  </Button>
                </>
              ) : (
                <Button onClick={() => fetchAll(list)} disabled={nothing} leftSection={<IconSearch size={16} />}>
                  Fetch everything
                </Button>
              )}
              <Text size="sm">
                {job.running
                  ? `${job.step}${history.running && history.total ? ` ${history.done} of ${history.total}.` : ''} You can use other views; keep the page open.`
                  : nothing
                    ? complete
                      ? 'Everything is up to date.'
                      : 'Nothing more can be fetched with the keys you have.'
                    : [
                        key && requests > 0
                          ? `About ${requests} Alpha Vantage ${requests === 1 ? 'request' : 'requests'}; ${remaining} of ${DAILY_LIMIT} left today${days ? `, so ${days} more ${days === 1 ? 'day' : 'days'} after this one` : ''}.`
                          : '',
                        minutes ? `Price history takes about ${minutes} min.` : '',
                      ].join(' ')}
              </Text>
            </Group>
            <Text role="status" size="sm" mb="sm">
              {job.message}
            </Text>
            <Checkbox
              label="Carry on by itself each time I open the app, until nothing is missing"
              description="It uses that day's Alpha Vantage requests, leaving none for other lookups."
              checked={auto}
              onChange={(e) => {
                setAutoFetch(e.currentTarget.checked);
                setAuto(e.currentTarget.checked);
              }}
            />
          </>
        )}
        {!massive && key && (
          <Text size="sm" mt="sm">
            A Massive key would cover most prices and dividends without using Alpha Vantage requests, and adds price
            history.
          </Text>
        )}
        {massive && !key && (
          <Text size="sm" mt="sm">
            Without an Alpha Vantage key, fund holdings, payout ratios and symbols Massive lacks stay missing.
          </Text>
        )}
      </Paper>

      <Paper>
        <Title order={3} size="h4" mb="sm">
          What is saved
        </Title>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Data</Table.Th>
              <Table.Th ta="right">Missing or old</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {KINDS.map(([k, label, use]) => {
              const symbols = missing[k];
              return (
                <Table.Tr key={k}>
                  <Table.Th scope="row">
                    {label}
                    <Text size="xs" c="dimmed">
                      {use}
                    </Text>
                    {symbols.length > 0 && (
                      <Text size="sm" fw={400} mt={4}>
                        {symbols.slice(0, SHOWN).join(', ')}
                        {symbols.length > SHOWN && ` and ${symbols.length - SHOWN} more`}
                      </Text>
                    )}
                  </Table.Th>
                  <Table.Td ta="right" style={{ verticalAlign: 'top' }}>
                    {symbols.length || 'None'}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
        <Text size="sm" c="dimmed" mt="sm">
          Prices count as old after a week, the rest after a month. Stocks have no fund holdings and funds no payout
          ratio. Mutual funds have no price history.
        </Text>
      </Paper>
    </Stack>
  );
}
