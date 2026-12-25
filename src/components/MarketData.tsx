import { Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import { loadApiKey, loadMassiveKey, storeApiKey, storeMassiveKey } from '../lib/apiKey';
import { afterMassive, updateFromMassive } from '../lib/massive';
import KeyField from './KeyField';
import { LimitError } from '../lib/alphaVantage';
import { countRequests, loadCache, plan, mergeCaches, refresh, saveCache, type MarketCache } from '../lib/market';
import { DAILY_LIMIT, markExhausted, recordRequest, usage } from '../lib/usage';
import type { Holding } from '../lib/types';

interface Props {
  holdings: Holding[];
  onData: (cache: MarketCache) => void;
}

export default function MarketData({ holdings, onData }: Props) {
  const [{ key, fromEnv }, setKey] = useState(loadApiKey);
  const [massive, setMassive] = useState(loadMassiveKey);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const listed = holdings.filter((h) => !h.cash).map((h) => h.symbol);
  // What Alpha Vantage is still needed for.
  const jobs = plan(holdings, afterMassive(loadCache(), listed));
  const requests = countRequests(jobs);
  const symbols = new Set(jobs.map((j) => j.symbol)).size;
  const { remaining, nextAt } = usage();
  const days = Math.ceil(requests / DAILY_LIMIT);

  async function update() {
    setBusy(true);
    let cache = loadCache();
    onData(cache); // use anything already saved, at no cost
    let done = 0;
    try {
      if (massive.key) {
        setMessage('Getting prices and dividends from Massive…');
        await updateFromMassive(listed, onData);
        cache = loadCache();
      }
      const pending = key ? plan(holdings, cache) : [];
      const { unknown } = await refresh(
        pending,
        key,
        cache,
        (next, symbol) => {
          cache = mergeCaches(loadCache(), next);
          saveCache(cache);
          onData(cache);
          setMessage(`Looked up ${symbol} (${++done} answers so far)…`);
        },
        { maxRequests: usage().remaining, onRequest: recordRequest },
      );
      setMessage(
        !key && plan(holdings, loadCache()).length
          ? 'Done. Add an Alpha Vantage key for anything Massive does not cover.'
          : unknown.length
          ? `Done. No price found for: ${unknown.join(', ')}. Check the symbols.`
          : usage().remaining === 0
            ? "Today's requests are used up. Run it again tomorrow to continue."
            : 'Up to date.',
      );
    } catch (e) {
      if (e instanceof LimitError) markExhausted();
      setMessage(`Stopped: ${(e as Error).message} Anything already fetched has been kept.`);
    }
    setBusy(false);
  }

  return (
    <Paper>
      <Title order={2} size="h3" mb="sm">
        Prices and dividends
      </Title>
      <Stack>
        {(key || massive.key) && (
          <Group>
            <Button
              onClick={update}
              loading={busy}
              disabled={holdings.length === 0 || (!massive.key && requests > 0 && remaining === 0)}
              leftSection={<IconRefresh size={16} />}
            >
              Update prices and dividends
            </Button>
            <Text size="sm">
              {massive.key ? 'Massive covers most symbols in about a minute. ' : ''}
              {requests === 0
                ? massive.key
                  ? ''
                  : 'Everything is current.'
                : `Alpha Vantage: ${symbols} ${symbols === 1 ? 'symbol needs' : 'symbols need'} data (${requests} requests, about ${days} ${days === 1 ? 'day' : 'days'}). ${remaining} of ${DAILY_LIMIT} left today.`}
              {nextAt && requests > 0 && ` More from ${nextAt.toLocaleString()}.`}
            </Text>
          </Group>
        )}
        <KeyField
          name="Massive"
          hint="Prices and dividends for most symbols, quickly."
          url="https://massive.com/"
          saved={massive}
          disabled={busy}
          onSave={(value) => {
            storeMassiveKey(value);
            setMassive(loadMassiveKey());
          }}
        />
        <KeyField
          name="Alpha Vantage"
          hint="Fund holdings, fees, returns and mutual funds. 25 requests a day."
          url="https://www.alphavantage.co/support/#api-key"
          saved={{ key, fromEnv }}
          disabled={busy}
          onSave={(value) => {
            storeApiKey(value);
            setKey(loadApiKey());
          }}
        />
      </Stack>
      <Text role="status" mt="sm">
        {message}
      </Text>
      <Text size="sm" c="dimmed">
        Keys are saved in this browser only and are left out of backups. Values you type yourself are not overwritten;
        clear a field to let the lookup fill it. Annual dividend is the total for the past 12 months. Massive marks
        one-time payments, which are left out; Alpha Vantage does not. Importing a newer broker file also updates
        prices, at no cost.
      </Text>
    </Paper>
  );
}
