import { DonutChart } from '@mantine/charts';
import { ColorSwatch, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import type { Mix } from '../lib/allocation';
import { CATEGORIES, CATEGORY_KEYS, type Category } from '../lib/categories';

// A category keeps its color in both charts, whichever others are present.
const color = (k: Category) => `var(--category-${CATEGORY_KEYS.indexOf(k) + 1})`;

function Donut({ title, percents }: { title: string; percents: Mix }) {
  const present = CATEGORY_KEYS.filter((k) => percents[k] > 0);
  return (
    <Stack align="center" gap="xs">
      <Text fw={700}>{title}</Text>
      {present.length === 0 ? (
        <Text size="sm" c="dimmed">
          No categorized holdings with a price yet.
        </Text>
      ) : (
        <>
          <DonutChart
            size={180}
            thickness={34}
            paddingAngle={2}
            strokeWidth={0}
            withTooltip
            tooltipDataSource="segment"
            valueFormatter={(v) => `${Number(v).toFixed(0)}%`}
            data={present.map((k) => ({ name: CATEGORIES[k], value: percents[k], color: color(k) }))}
          />
          <Stack gap={4}>
            {present.map((k) => (
              <Group key={k} gap="xs" wrap="nowrap">
                <ColorSwatch color={color(k)} size={12} withShadow={false} />
                <Text size="sm">
                  {CATEGORIES[k]} {percents[k].toFixed(0)}%
                </Text>
              </Group>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  );
}

export default function MixCharts({ label, target, current }: { label: string; target: Mix; current: Mix }) {
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} mt="md">
      <Donut title={label} percents={target} />
      <Donut title="Yours now" percents={current} />
    </SimpleGrid>
  );
}
