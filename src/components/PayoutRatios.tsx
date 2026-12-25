import { Button, Group, Paper, Text, Title } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { money } from '../format';
import DataTable from './DataTable';
import LimitNote from './LimitNote';
import SymbolLink from './SymbolLink';
import { LimitError } from '../lib/alphaVantage';
import { loadApiKey } from '../lib/apiKey';
import { loadCache, mergeCaches, saveCache, type MarketCache } from '../lib/market';
import { isPropertyTrust, lookupEarnings, needsEarnings, payout } from '../lib/payout';
import { DAILY_LIMIT, markExhausted, recordRequest, usage } from '../lib/usage';

interface Props {
  /** Individual stocks that pay, or might pay, a dividend; largest income first. */
  stocks: { symbol: string; income?: number }[];
  cache: MarketCache;
  onCache: (cache: MarketCache) => void;
}

const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export default function PayoutRatios({ stocks, cache, onCache }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { key } = loadApiKey();
  const { remaining } = usage();
  const pending = stocks.filter((s) => needsEarnings(cache[s.symbol])).map((s) => s.symbol);
  const rows = stocks
    .filter((s) => cache[s.symbol]?.earnings !== undefined)
    .map((s) => {
      const earnings = cache[s.symbol]!.earnings;
      return { ...s, earnings, payout: payout(earnings) };
    });

  async function fetchEarnings() {
    setBusy(true);
    let latest = loadCache();
    let done = 0;
    try {
      await lookupEarnings(
        pending,
        key,
        latest,
        (next, symbol) => {
          latest = mergeCaches(loadCache(), next);
          saveCache(latest);
          onCache(latest);
          setMessage(`Looked up ${symbol} (${++done} of ${pending.length})…`);
        },
        { maxRequests: usage().remaining, onRequest: recordRequest },
      );
      setMessage(done < pending.length ? "Today's requests are used up. Run it again tomorrow to continue." : 'Up to date.');
    } catch (e) {
      if (e instanceof LimitError) markExhausted();
      setMessage(`Stopped: ${(e as Error).message} Anything already fetched has been kept.`);
    }
    setBusy(false);
  }

  return (
    <Paper>
      <Title order={3} size="h4" mb="xs">
        Payout ratios
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        The share of the past year's earnings that each of your individual stocks pays out as dividends. Lower leaves
        more room to keep paying. Funds have none; correct what counts as a stock on the Plan tab.
      </Text>
      {pending.length > 0 && (
        <Group mb="sm">
          {key && (
            <Button onClick={fetchEarnings} loading={busy} disabled={remaining === 0} leftSection={<IconSearch size={16} />}>
              Get payout ratios
            </Button>
          )}
          <Text size="sm">
            {key
              ? `${pending.length} Alpha Vantage ${pending.length === 1 ? 'request' : 'requests'}; ${remaining} of ${DAILY_LIMIT} left today. Largest income goes first.`
              : 'To fetch them, first save an Alpha Vantage key on the Portfolio tab.'}
          </Text>
        </Group>
      )}
      <Text role="status" size="sm" mb="sm">
        {message}
      </Text>
      {pending.length > 0 && !busy && <LimitNote hasKey={Boolean(key)} missing={`payout ratios for ${pending.join(', ')}`} />}
      {rows.length > 0 && (
        <>
          <DataTable
            rows={rows}
            rowKey={(r) => r.symbol}
            search={(r) => r.symbol}
            searchLabel="Find a stock"
            columns={[
              { label: 'Stock', value: (r) => r.symbol, cell: (r) => <SymbolLink symbol={r.symbol} /> },
              {
                label: 'Payout',
                right: true,
                // Losses sort above any ratio.
                value: (r) => (r.payout?.kind === 'loss' ? Number.MAX_VALUE : r.payout?.ratio),
                cell: (r) => (
                  <>
                    {r.payout?.kind === 'loss' ? 'Loss' : r.payout ? `${Math.round(r.payout.ratio * 100)}%` : '—'}
                    {isPropertyTrust(r.earnings) && (
                      <Text size="xs" c="dimmed">
                        property trust
                      </Text>
                    )}
                  </>
                ),
              },
              {
                label: 'Earnings a share',
                right: true,
                value: (r) => r.earnings?.eps,
                cell: (r) => (r.earnings?.eps === undefined ? '—' : money(r.earnings.eps)),
              },
              {
                label: 'Dividend a share',
                right: true,
                value: (r) => r.earnings?.dividend,
                cell: (r) => (r.earnings?.dividend === undefined ? '—' : money(r.earnings.dividend)),
              },
              {
                label: 'Sector',
                value: (r) => r.earnings?.sector,
                cell: (r) => (r.earnings?.sector ? titleCase(r.earnings.sector) : '—'),
              },
            ]}
          />
          <Text size="sm" c="dimmed" mt="sm">
            One-off charges can push earnings down and the ratio up for a year. Utilities normally run high, and property
            trusts pay from cash flow, so their ratio is shown but not flagged. A dash means no figure, or no dividend.
          </Text>
        </>
      )}
    </Paper>
  );
}
