import { Alert, Text } from '@mantine/core';
import { money } from '../format';
import { flaggedIncome } from '../lib/incomeSignals';
import type { MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';

/** Says how much of the income shown on a view comes from dividends with signals. */
export default function SignalNotice({ holdings, cache, note }: { holdings: Holding[]; cache: MarketCache; note: string }) {
  const { warning, watch } = flaggedIncome(holdings, cache);
  if (!warning.symbols.length && !watch.symbols.length) return null;

  return (
    <Alert color={warning.symbols.length ? 'red' : 'yellow'} title="Some of this income has dividend signals">
      {warning.symbols.length > 0 && (
        <Text size="sm">
          Warning signs: {warning.symbols.join(', ')} ({money(warning.income)} a year).
        </Text>
      )}
      {watch.symbols.length > 0 && (
        <Text size="sm">
          Worth a look: {watch.symbols.join(', ')} ({money(watch.income)} a year).
        </Text>
      )}
      <Text size="sm">{note} The Dividends tab gives the reasons.</Text>
    </Alert>
  );
}
