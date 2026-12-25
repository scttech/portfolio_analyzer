import { Text } from '@mantine/core';
import { IconCalendarMonth, IconCoins, IconPercentage, IconWallet } from '@tabler/icons-react';
import { money, percent } from '../format';
import { ACCOUNT_TYPES, TAX_NOTES, type AccountType } from '../lib/accounts';
import type { summarize } from '../lib/portfolio';
import StatBar from './StatBar';

interface Props {
  summary: ReturnType<typeof summarize>;
  account?: AccountType;
}

export default function Summary({ summary, account }: Props) {
  const stats = [
    { label: 'Value', value: money(summary.value), icon: IconWallet },
    { label: 'Annual dividend income', value: money(summary.income), icon: IconCoins },
    { label: 'Monthly average', value: money(summary.income / 12), icon: IconCalendarMonth },
    { label: 'Yield', value: percent(summary.yieldPct === undefined ? undefined : summary.yieldPct / 100, 2), icon: IconPercentage },
  ];

  return (
    <>
      <StatBar stats={stats} cols={{ base: 2, md: 4 }} />
      {account && (
        <Text size="sm" c="dimmed">
          {ACCOUNT_TYPES[account]} account. {TAX_NOTES[account]}
        </Text>
      )}
    </>
  );
}
