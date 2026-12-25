import { Anchor, Button, Group, Paper, PasswordInput, Text, Title } from '@mantine/core';
import { IconRefresh } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { loadApiKey, storeApiKey } from '../lib/apiKey';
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
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const jobs = plan(holdings, loadCache());
  const requests = countRequests(jobs);
  const symbols = new Set(jobs.map((j) => j.symbol)).size;
  const { remaining, nextAt } = usage();
  const days = Math.ceil(requests / DAILY_LIMIT);

  function saveKey(e: FormEvent) {
    e.preventDefault();
    storeApiKey(draft.trim());
    setKey(loadApiKey());
    setDraft('');
  }

  async function update() {
    setBusy(true);
    let cache = loadCache();
    onData(cache); // use anything already saved, at no cost
    const pending = plan(holdings, cache);
    let done = 0;
    try {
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
        unknown.length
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
      {key ? (
        <Group>
          <Button onClick={update} loading={busy} disabled={holdings.length === 0 || (requests > 0 && remaining === 0)} leftSection={<IconRefresh size={16} />}>
            Update prices and dividends
          </Button>
          <Text size="sm">
            {requests === 0
              ? 'Everything is current.'
              : `${symbols} symbols need data (${requests} requests, about ${days} ${days === 1 ? 'day' : 'days'}). ${remaining} of ${DAILY_LIMIT} left today.`}
            {nextAt && requests > 0 && ` More from ${nextAt.toLocaleString()}.`}
          </Text>
          {fromEnv ? (
            <Text size="sm" c="dimmed">
              Using the key from .env.local.
            </Text>
          ) : (
            <Button
              variant="subtle"
              color="gray"
              disabled={busy}
              onClick={() => {
                storeApiKey('');
                setKey(loadApiKey());
              }}
            >
              Forget API key
            </Button>
          )}
        </Group>
      ) : (
        <form onSubmit={saveKey}>
          <Group align="flex-end">
            <PasswordInput
              label="Alpha Vantage API key"
              autoComplete="off"
              w={280}
              value={draft}
              onChange={(e) => setDraft(e.currentTarget.value)}
            />
            <Button type="submit" disabled={!draft.trim()}>
              Save key
            </Button>
            <Anchor href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noreferrer" size="sm">
              Get a free key
            </Anchor>
          </Group>
        </form>
      )}
      <Text role="status" mt="sm">
        {message}
      </Text>
      <Text size="sm" c="dimmed">
        The key is saved in this browser only and is left out of backups. Values you type yourself are not
        overwritten; clear a field to let the lookup fill it. Annual dividend is the total for the past 12 months,
        including special payments, and can be wrong after a stock split until the Dividends tab has checked it. Dividends are fetched first and reused for 30
        days; prices are refreshed after 7. Importing a newer broker file also updates prices, at no cost.
      </Text>
    </Paper>
  );
}
