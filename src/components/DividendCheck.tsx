import { Badge, List, Text } from '@mantine/core';
import type { MarketEntry } from '../lib/market';
import { isPropertyTrust, payout } from '../lib/payout';
import { safety, type Level } from '../lib/safety';

const BADGE: Record<Level, { label: string; color: string }> = {
  warning: { label: 'Warning signs', color: 'red' },
  watch: { label: 'Worth a look', color: 'yellow' },
  ok: { label: 'No warning signs', color: 'teal' },
  unknown: { label: 'Too little history', color: 'gray' },
};

/** The safety signals for one thing you might buy, with the payout ratio for a company. */
export default function DividendCheck({ entry, price, stock }: { entry?: MarketEntry; price?: number; stock: boolean }) {
  const result = safety(entry, price);
  const paid = stock ? payout(entry?.earnings) : undefined;
  // A payout that is a concern is already spelled out in the list below.
  const listed = result?.concerns.some((c) => /^(Pays out|Paying a dividend)/.test(c));

  return (
    <>
      {result ? (
        <Badge variant="light" color={BADGE[result.level].color}>
          {BADGE[result.level].label}
        </Badge>
      ) : (
        <Text size="xs" c="dimmed">
          {entry?.longHistory ? 'No dividend record' : 'Not checked'}
        </Text>
      )}
      {stock && !listed && (
        <Text size="xs" mt={4}>
          {paid
            ? `Payout: ${paid.kind === 'loss' ? 'paying during a loss' : `${Math.round(paid.ratio * 100)}% of earnings`}${isPropertyTrust(entry?.earnings) ? ' (property trust)' : ''}`
            : entry?.earnings === undefined
              ? 'Payout not fetched'
              : 'No payout figure'}
        </Text>
      )}
      {result && result.concerns.length > 0 && (
        <List size="xs" mt={4}>
          {result.concerns.map((c) => (
            <List.Item key={c}>{c}</List.Item>
          ))}
        </List>
      )}
    </>
  );
}
