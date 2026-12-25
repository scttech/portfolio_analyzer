import { Group, Paper, SimpleGrid, Text, ThemeIcon, type SimpleGridProps } from '@mantine/core';
import type { ComponentType } from 'react';

export interface Stat {
  label: string;
  value: string;
  note?: string;
  icon?: ComponentType<{ size: number }>;
}

/** Headline figures that stay at the top of the screen while you work down the page. */
export default function StatBar({ stats, cols, role }: { stats: Stat[]; cols: SimpleGridProps['cols']; role?: string }) {
  return (
    <Paper pos="sticky" top={0} p="sm" shadow="md" style={{ zIndex: 10 }}>
      <SimpleGrid cols={cols} spacing="sm" verticalSpacing="xs" role={role}>
        {stats.map(({ label, value, note, icon: Icon }) => (
          <div key={label}>
            <Group gap="xs" wrap="nowrap">
              {Icon && (
                <ThemeIcon variant="light" size="sm" visibleFrom="sm" aria-hidden>
                  <Icon size={14} />
                </ThemeIcon>
              )}
              <Text fz={{ base: 'xs', sm: 'sm' }} c="dimmed">
                {label}
              </Text>
            </Group>
            <Text fz={{ base: 'md', sm: 26 }} fw={700} className="figures">
              {value}
            </Text>
            {note && (
              <Text size="xs" c="dimmed">
                {note}
              </Text>
            )}
          </div>
        ))}
      </SimpleGrid>
    </Paper>
  );
}
