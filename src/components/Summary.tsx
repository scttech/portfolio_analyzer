import { Group, Paper, SimpleGrid, Text, ThemeIcon } from '@mantine/core';
import { IconCalendarMonth, IconCoins, IconPercentage, IconWallet } from '@tabler/icons-react';
import { money } from '../format';
import { ACCOUNT_TYPES, TAX_NOTES, type AccountType } from '../lib/accounts';
import type { summarize } from '../lib/portfolio';

interface Props {
  summary: ReturnType<typeof summarize>;
  account?: AccountType;
}

export default function Summary({ summary, account }: Props) {
  const cards = [
    ['Value', money(summary.value), IconWallet],
    ['Annual dividend income', money(summary.income), IconCoins],
    ['Monthly average', money(summary.income / 12), IconCalendarMonth],
    ['Yield', summary.yieldPct === undefined ? '—' : `${summary.yieldPct.toFixed(2)}%`, IconPercentage],
  ] as const;

  return (
    <>
      {/* Stays in view while you work down the holdings. */}
      <Paper pos="sticky" top={0} p="sm" shadow="md" style={{ zIndex: 10 }}>
        <SimpleGrid cols={{ base: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
          {cards.map(([label, value, Icon]) => (
            <div key={label}>
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon variant="light" size="sm" visibleFrom="sm" aria-hidden>
                  <Icon size={14} />
                </ThemeIcon>
                <Text fz={{ base: 'xs', sm: 'sm' }} c="dimmed">
                  {label}
                </Text>
              </Group>
              <Text fz={{ base: 'md', sm: 26 }} fw={700} className="figures">
                {value}
              </Text>
            </div>
          ))}
        </SimpleGrid>
      </Paper>
      {account && (
        <Text size="sm" c="dimmed">
          {ACCOUNT_TYPES[account]} account. {TAX_NOTES[account]}
        </Text>
      )}
    </>
  );
}
