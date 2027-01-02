import { DonutChart } from '@mantine/charts';
import { Anchor, ColorSwatch, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { useState } from 'react';
import { money } from '../format';
import type { Category } from '../lib/categories';
import { ASSET_CLASS_KEYS, ASSET_CLASSES, assetAllocation, type AssetClass } from '../lib/assetClass';
import type { Holding } from '../lib/types';
import AssetDetail from './AssetDetail';

// Same palette as the mix charts, in the order the classes are listed.
const color = (k: AssetClass) => `var(--category-${ASSET_CLASS_KEYS.indexOf(k) + 1})`;
const pct = (n: number) => `${n.toFixed(1)}%`;

interface Props {
  holdings: Holding[];
  onReview: () => void;
  /** Saves your choice of category for a symbol. */
  onCategory?: (symbol: string, category: Category | undefined) => void;
}

export default function AssetAllocation({ holdings, onReview, onCategory }: Props) {
  const [open, setOpen] = useState<AssetClass>();
  const { values, parts, percents, total, unpriced, uncategorized } = assetAllocation(holdings);
  const present = ASSET_CLASS_KEYS.filter((k) => values[k] > 0);
  const toggle = (k: AssetClass) => setOpen(open === k ? undefined : k);
  if (!present.length) return <Text size="sm">Add prices to your holdings to see the asset allocation.</Text>;

  return (
    <Stack gap="md">
      <Group gap="xl" align="center" justify="center">
        <DonutChart
          size={200}
          thickness={36}
          paddingAngle={2}
          strokeWidth={0}
          withTooltip
          tooltipDataSource="segment"
          valueFormatter={(v) => pct(Number(v))}
          data={present.map((k) => ({ name: ASSET_CLASSES[k], value: percents[k], color: color(k) }))}
          // The legend does the same for the keyboard.
          pieProps={{
            cursor: 'pointer',
            onClick: (slice: { name?: string }) => {
              const clicked = present.find((k) => ASSET_CLASSES[k] === slice.name);
              if (clicked) toggle(clicked);
            },
          }}
        />
        <Stack gap={6} component="ul" p={0} m={0} style={{ listStyle: 'none' }} aria-label="Asset allocation">
          {present.map((k) => (
            <Group key={k} component="li" gap="xs" wrap="nowrap">
              <ColorSwatch color={color(k)} size={12} withShadow={false} />
              <UnstyledButton aria-expanded={open === k} onClick={() => toggle(k)}>
                <Text size="sm" fw={open === k ? 700 : undefined}>
                  {ASSET_CLASSES[k]} <b>{pct(percents[k])}</b> ({money(values[k])})
                </Text>
              </UnstyledButton>
            </Group>
          ))}
        </Stack>
      </Group>
      {open ? (
        <AssetDetail key={open} assetClass={open} parts={parts[open]} value={values[open]} onCategory={onCategory} />
      ) : (
        <Text size="sm">Choose a class to see the holdings in it.</Text>
      )}
      <Text size="sm" c="dimmed">
        Each holding counts whole under its one category, so a fund that mixes stocks and bonds is not split the way a
        brokerage splits it. Holdings with no category count as Other
        {uncategorized.length ? ` (${uncategorized.join(', ')})` : ''}
        {unpriced ? `; ${unpriced} without a price ${unpriced === 1 ? 'is' : 'are'} left out` : ''}. Total {money(total)}.{' '}
        <Anchor component="button" type="button" size="sm" onClick={onReview}>
          Review categories
        </Anchor>
      </Text>
    </Stack>
  );
}
