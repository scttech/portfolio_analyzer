import { Button, Group, Text } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { loadApiKey, loadMassiveKey } from '../lib/apiKey';
import { dividendSteps, lookupDividends } from '../lib/dividendLookup';
import { type MarketCache } from '../lib/market';
import { afterMassive } from '../lib/massive';
import { usage } from '../lib/usage';
import { failureMessage, lookupSession, requestBudget, STORAGE_FULL } from '../lib/lookup';

interface Props {
  /** Example funds, without cash. */
  symbols: string[];
  cache: MarketCache;
  onCache: (cache: MarketCache) => void;
}

/** Fetches the dividend history that the checks on the plan's example funds need. */
export default function PlanDividends({ symbols, cache, onCache }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { key } = loadApiKey();
  const massive = loadMassiveKey().key;
  const { remaining } = usage();
  const missing = symbols.filter((s) => dividendSteps(cache[s]) > 0);
  const estimate = afterMassive(cache, missing);
  const requests = missing.reduce((n, s) => n + dividendSteps(estimate[s]), 0);

  async function fetchHistory() {
    setBusy(true);
    setMessage('');
    const session = lookupSession({ onSaved: onCache });
    try {
      await session.massive(missing);
      if (key) await lookupDividends(missing, key, session.cache, session.keep, requestBudget());
      if (session.full) setMessage(STORAGE_FULL);
    } catch (e) {
      setMessage(failureMessage(e));
    }
    setBusy(false);
  }

  return (
    <>
      {missing.length > 0 && (
        <Group mt="sm">
          {(key || massive) && (
            <Button variant="default" onClick={fetchHistory} loading={busy} disabled={!massive && remaining === 0} leftSection={<IconSearch size={16} />}>
              Check example funds
            </Button>
          )}
          <Text size="sm">
            No dividend history for {missing.join(', ')}.{' '}
            {key
              ? requests > 0 && `About ${requests} Alpha Vantage ${requests === 1 ? 'request' : 'requests'}; ${remaining} left today.`
              : !massive && 'Save an API key on the Portfolio tab to look it up.'}
          </Text>
        </Group>
      )}
      <Text role="status" size="sm">
        {message}
      </Text>
    </>
  );
}
