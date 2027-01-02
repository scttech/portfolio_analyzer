import { DonutChart } from '@mantine/charts';
import { Alert, ColorSwatch, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { useState } from 'react';
import { money, percent } from '../format';
import { loadCache } from '../lib/market';
import { heavySector, sectorAllocation, type Sector, type SectorChoice } from '../lib/sectors';
import type { Provider } from '../lib/categories';
import type { Holding } from '../lib/types';
import MixedFunds from './MixedFunds';
import SectorDetail from './SectorDetail';
import Unidentified from './Unidentified';

// Only so many colors can be told apart, so the smaller sectors share one.
const NAMED = 5;
const OTHERS = 'var(--category-6)';
const UNKNOWN = 'var(--mantine-color-gray-5)';
const NOT_IDENTIFIED = 'Not identified';
const MIXED_FUNDS = 'Mixed sector funds';
const MIXED_COLOR = 'var(--mantine-color-violet-5)';
type Open = Sector | typeof NOT_IDENTIFIED | typeof MIXED_FUNDS;
const pct = (n: number) => percent(n, 1);

interface Props {
  holdings: Holding[];
  limit?: number;
  provider?: Provider;
  /** Saves your choice of sector for a symbol; undefined goes back to the looked-up one. */
  onSector?: (symbol: string, sector: SectorChoice | undefined) => void;
}

export default function SectorAllocation({ holdings, limit, provider, onSector }: Props) {
  const [open, setOpen] = useState<Open>();
  const { values, shares, parts, ranked, total, outside, unknown, unknownShare, unidentified, unplaced, mixed, mixedShare, mixedParts, spread } = sectorAllocation(holdings, loadCache());
  const chosen = new Map(holdings.filter((h) => h.sector).map((h) => [h.symbol, h.sector!]));
  if (!total) return <Text size="sm">Add prices to your stocks and stock funds to see their sectors.</Text>;

  const held = ranked.filter((s) => values[s] > 0);
  const named = held.slice(0, NAMED);
  const color = (s: Sector) => (named.includes(s) ? `var(--category-${named.indexOf(s) + 1})` : values[s] ? OTHERS : 'transparent');
  const slices = [
    ...held.map((s) => ({ name: s, value: shares[s] * 100, color: color(s) })),
    ...(mixed > 0.005 ? [{ name: MIXED_FUNDS, value: mixedShare * 100, color: MIXED_COLOR }] : []),
    ...(unknown > 0.005 ? [{ name: NOT_IDENTIFIED, value: unknownShare * 100, color: UNKNOWN }] : []),
  ];
  const toggle = (s: Open) => setOpen(open === s ? undefined : s);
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
          // The legend does the same for the keyboard.
          pieProps={{
            cursor: 'pointer',
            onClick: (slice: { name?: string }) => {
              const sector = [...held, MIXED_FUNDS, NOT_IDENTIFIED].find((s) => s === slice.name) as Open | undefined;
              if (sector) toggle(sector);
            },
          }}
        />
        <Stack gap={4} component="ul" p={0} m={0} style={{ listStyle: 'none' }} aria-label="Sector allocation">
          {ranked.map((s) => (
            <Group key={s} component="li" gap="xs" wrap="nowrap">
              <ColorSwatch color={color(s)} size={12} withShadow={false} />
              <UnstyledButton aria-expanded={open === s} onClick={() => toggle(s)}>
                <Text size="sm" c={values[s] ? undefined : 'dimmed'} fw={open === s ? 700 : undefined}>
                  {s} <b>{pct(shares[s])}</b> {values[s] ? `(${money(values[s])})` : ''}
                </Text>
              </UnstyledButton>
            </Group>
          ))}
          {(mixed > 0.005 || spread.length > 0) && (
            <Group component="li" gap="xs" wrap="nowrap">
              <ColorSwatch color={mixed > 0.005 ? MIXED_COLOR : 'transparent'} size={12} withShadow={false} />
              <UnstyledButton aria-expanded={open === MIXED_FUNDS} onClick={() => toggle(MIXED_FUNDS)}>
                <Text size="sm" fw={open === MIXED_FUNDS ? 700 : undefined}>
                  {MIXED_FUNDS} <b>{pct(mixedShare)}</b> {mixed > 0.005 ? `(${money(mixed)})` : ''}
                  {spread.length > 0 && `, ${spread.length} split above`}
                </Text>
              </UnstyledButton>
            </Group>
          )}
          {unknown > 0.005 && (
            <Group component="li" gap="xs" wrap="nowrap">
              <ColorSwatch color={UNKNOWN} size={12} withShadow={false} />
              <UnstyledButton aria-expanded={open === NOT_IDENTIFIED} onClick={() => toggle(NOT_IDENTIFIED)}>
                <Text size="sm" fw={open === NOT_IDENTIFIED ? 700 : undefined}>
                  {NOT_IDENTIFIED} <b>{pct(unknownShare)}</b> ({money(unknown)})
                </Text>
              </UnstyledButton>
            </Group>
          )}
        </Stack>
      </Group>
      {open === MIXED_FUNDS ? (
        <MixedFunds parts={mixedParts} spread={spread} chosen={chosen} onSector={onSector} />
      ) : open === NOT_IDENTIFIED ? (
        <Unidentified parts={unplaced} chosen={chosen} onSector={onSector} />
      ) : open ? (
        <SectorDetail
          key={open}
          sector={open}
          parts={parts[open]}
          value={values[open]}
          owned={holdings.map((h) => h.symbol)}
          provider={provider}
          chosen={chosen}
          onSector={onSector}
        />
      ) : (
        <Text size="sm">Choose a sector to see what you hold in it and some common picks.</Text>
      )}
      <Text size="sm" c="dimmed">
        Shares of the {money(total)} in stocks and stock funds
        {outside > 0 ? `; ${money(outside)} in bonds and cash belongs to no sector` : ''}. Funds are split by the sectors
        they report. A broad US index fund is itself heavy in technology.
        {held.length > NAMED + 1 ? ' The smaller sectors share one color.' : ''}
        {unidentified.length > 0 &&
          ` No sector yet for: ${unidentified.join(', ')}. Use Fetch everything on the Data tab; funds need an Alpha Vantage key.`}
      </Text>
    </Stack>
  );
}
