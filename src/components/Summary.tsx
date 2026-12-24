import { Group, Paper, SimpleGrid, Text, ThemeIcon } from '@mantine/core';
import { IconCalendarMonth, IconCoins, IconPercentage, IconWallet } from '@tabler/icons-react';
import { money } from '../format';
import type { summarize } from '../lib/portfolio';

export default function Summary({ summary }: { summary: ReturnType<typeof summarize> }) {
  const cards = [
    ['Value', money(summary.value), IconWallet],
    ['Annual dividend income', money(summary.income), IconCoins],
    ['Monthly average', money(summary.income / 12), IconCalendarMonth],
    ['Yield', summary.yieldPct === undefined ? '—' : `${summary.yieldPct.toFixed(2)}%`, IconPercentage],
  ] as const;

  return (
    <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }}>
      {cards.map(([label, value, Icon]) => (
        <Paper key={label} p="md">
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm" c="dimmed">
              {label}
            </Text>
            <ThemeIcon variant="light" aria-hidden>
              <Icon size={18} />
            </ThemeIcon>
          </Group>
          <Text fz={26} fw={700} className="figures">
            {value}
          </Text>
        </Paper>
      ))}
    </SimpleGrid>
  );
}
