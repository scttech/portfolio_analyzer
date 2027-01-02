import { DonutChart } from '@mantine/charts';
import { Alert, ColorSwatch, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { useState } from 'react';
import { money, percent } from '../format';
import { loadCache } from '../lib/market';
import { heavySector, sectorAllocation, type Sector } from '../lib/sectors';
import type { Provider } from '../lib/categories';
import type { Holding } from '../lib/types';
import SectorDetail from './SectorDetail';

// Only so many colors can be told apart, so the smaller sectors share one slice.
const NAMED = 5;
const OTHERS = 'var(--category-6)';
const UNKNOWN = 'var(--mantine-color-gray-5)';
const pct = (n: number) => percent(n, 1);

interface Props {
  holdings: Holding[];
  limit?: number;
  provider?: Provider;
}

export default function SectorAllocation({ holdings, limit, provider }: Props) {
  const [open, setOpen] = useState<Sector>();
  const { values, shares, parts, ranked, total, outside, unknown, unknownShare, unidentified } = sectorAllocation(holdings, loadCache());
  if (!total) return <Text size="sm">Add prices to your stocks and stock funds to see their sectors.</Text>;

  const held = ranked.filter((s) => values[s] > 0);
  const named = held.slice(0, NAMED);
  const rest = held.slice(NAMED).reduce((sum, s) => sum + values[s], 0);
  const color = (s: Sector) => (named.includes(s) ? `var(--category-${named.indexOf(s) + 1})` : values[s] ? OTHERS : 'transparent');
  const slices = [
    ...named.map((s) => ({ name: s, value: shares[s] * 100, color: color(s) })),
    ...(rest > 0 ? [{ name: 'Other sectors', value: (rest / total) * 100, color: OTHERS }] : []),
    ...(unknown > 0.005 ? [{ name: 'Not identified', value: unknownShare * 100, color: UNKNOWN }] : []),
  ];
  const heavy = held.filter((s) => shares[s] >= heavySector(limit));

  return (
    <Stack gap="md">
      {heavy.length > 0 && (
        <Alert color="yellow">
          {heavy.map((s) => `${s} is ${pct(shares[s])}`).join(' and ')} of your stock money. A fall in{' '}
          {heavy.length === 1 ? 'that sector' : 'those sectors'} would hit you hard.
        </Alert>
      )}
      <Group gap="xl" align="center" justify="center">
        <DonutChart
          size={200}
          thickness={36}
          paddingAngle={2}
          strokeWidth={0}
          withTooltip
          tooltipDataSource="segment"
          valueFormatter={(v) => `${Number(v).toFixed(1)}%`}
          data={slices}
        />
        <Stack gap={4} component="ul" p={0} m={0} style={{ listStyle: 'none' }} aria-label="Sector allocation">
          {ranked.map((s) => (
            <Group key={s} component="li" gap="xs" wrap="nowrap">
              <ColorSwatch color={color(s)} size={12} withShadow={false} />
              <UnstyledButton aria-expanded={open === s} onClick={() => setOpen(open === s ? undefined : s)}>
                <Text size="sm" c={values[s] ? undefined : 'dimmed'} td="underline" fw={open === s ? 700 : undefined}>
                  {s} <b>{pct(shares[s])}</b> {values[s] ? `(${money(values[s])})` : ''}
                </Text>
              </UnstyledButton>
            </Group>
          ))}
          {unknown > 0.005 && (
            <Group component="li" gap="xs" wrap="nowrap">
              <ColorSwatch color={UNKNOWN} size={12} withShadow={false} />
              <Text size="sm">
                Not identified <b>{pct(unknownShare)}</b> ({money(unknown)})
              </Text>
            </Group>
          )}
        </Stack>
      </Group>
      {open ? (
        <SectorDetail
          sector={open}
          parts={parts[open]}
          value={values[open]}
          owned={holdings.map((h) => h.symbol)}
          provider={provider}
        />
      ) : (
        <Text size="sm">Choose a sector to see what you hold in it and some common picks.</Text>
      )}
      <Text size="sm" c="dimmed">
        Shares of the {money(total)} in stocks and stock funds
        {outside > 0 ? `; ${money(outside)} in bonds and cash belongs to no sector` : ''}. Funds are split by the sectors
        they report. A broad US index fund is itself heavy in technology.
        {rest > 0 && held.length > NAMED + 1 ? ' The smaller sectors share one slice.' : ''}
        {unidentified.length > 0 &&
          ` No sector yet for: ${unidentified.join(', ')}. Use Fetch everything on the Data tab; funds need an Alpha Vantage key.`}
      </Text>
    </Stack>
  );
}
