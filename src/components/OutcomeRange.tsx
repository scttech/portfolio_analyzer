import { LineChart } from '@mantine/charts';
import { Button, Group, NumberInput, Paper, Table, Text, Title } from '@mantine/core';
import { useMemo } from 'react';
import { money } from '../format';
import { loadCache } from '../lib/market';
import { ASSUMED_SWING, RUNS, simulate } from '../lib/outcomes';
import { portfolioRisk } from '../lib/portfolioRisk';
import type { ProjectionInput, Scenario } from '../lib/projection';
import type { Holding } from '../lib/types';

const compact = (n: number) => `$${Intl.NumberFormat('en-US', { notation: 'compact' }).format(n)}`;
const share = (n: number) => (n > 0 && n < 0.01 ? 'under 1%' : n > 0.99 && n < 1 ? 'over 99%' : `${Math.round(n * 100)}%`);

interface Props {
  input: ProjectionInput;
  middle: Scenario;
  holdings: Holding[];
  /** Percent chosen by the user, if any. */
  swing?: number;
  onSwing: (n: number | undefined) => void;
  goal?: number;
}

export default function OutcomeRange({ input, middle, holdings, swing, onSwing, goal }: Props) {
  const { result: past, covered } = useMemo(() => portfolioRisk(holdings, loadCache()), [holdings]);
  const measured = past && Math.round(past.portfolio.stats.swing * 1000) / 10;
  const used = swing ?? measured ?? ASSUMED_SWING;
  const { value, yieldPct, monthly, years, reinvest } = input;
  const { bands, behind, reached } = useMemo(
    () => simulate({ value, yieldPct, monthly, years, reinvest }, middle, used, past?.portfolio.returns, { goal }),
    [value, yieldPct, monthly, years, reinvest, middle.priceGrowth, middle.dividendGrowth, used, past, goal],
  );

  const start = { year: 0, 'Bad (1 in 10)': value, Middle: value, 'Good (1 in 10)': value };
  const chart = [
    start,
    ...bands.map((b) => ({
      year: b.year,
      'Bad (1 in 10)': Math.round(b.value.low),
      Middle: Math.round(b.value.middle),
      'Good (1 in 10)': Math.round(b.value.high),
    })),
  ];
  const step = years > 12 ? 5 : 1;
  const shown = bands.filter((b) => b.year % step === 0 || b.year === years);
  const last = bands[bands.length - 1];
  const columns = ['low', 'middle', 'high'] as const;

  return (
    <Paper>
      <Title order={3} size="h4" mb="xs">
        Range of outcomes
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        {RUNS.toLocaleString()} random versions of the {middle.name} scenario, in which prices jump around it instead of
        rising smoothly. One run in ten ends below the bad line and one in ten above the good line.
      </Text>
      <Group align="flex-end" mb="xs">
        <NumberInput
          label="Yearly swing"
          suffix="%"
          w={120}
          min={0}
          max={60}
          clampBehavior="strict"
          allowNegative={false}
          decimalScale={1}
          value={used}
          onChange={(v) => typeof v === 'number' && v !== used && onSwing(v)}
        />
        {swing !== undefined && (
          <Button variant="default" onClick={() => onSwing(undefined)}>
            {measured === undefined ? 'Use the assumed figure' : `Use the measured ${measured}%`}
          </Button>
        )}
      </Group>
      <Text size="sm" mb="md">
        {swing !== undefined
          ? 'Your own figure.'
          : past
            ? `Measured from ${past.weeks.length} weeks of your holdings' prices${covered < 0.9 ? `, covering only ${Math.round(covered * 100)}% of the portfolio` : ''}.`
            : 'An assumed figure, typical of a mostly stock portfolio. Get price history on the Risk tab to use your own.'}{' '}
        {past && past.weeks.length < 260 && 'A stretch this short is often calmer than the long run, so try a higher figure too.'}
      </Text>

      <LineChart
        h={280}
        data={chart}
        dataKey="year"
        series={[
          { name: 'Good (1 in 10)', color: 'var(--series-3)' },
          { name: 'Middle', color: 'var(--series-2)' },
          { name: 'Bad (1 in 10)', color: 'var(--series-1)' },
        ]}
        curveType="linear"
        withDots={false}
        strokeWidth={2}
        withLegend
        legendProps={{ itemSorter: null }}
        valueFormatter={money}
        xAxisLabel="Years from now"
        yAxisProps={{ width: 70, tickFormatter: compact }}
      />

      <Text mt="xl">
        After {years} {years === 1 ? 'year' : 'years'}, <b>{share(behind)}</b> of runs ended with less than the{' '}
        {money(last.invested)} put in, counting dividends.
        {reached !== undefined && (
          <>
            {' '}
            <b>{share(reached)}</b> paid at least your goal of {money(goal!)} a month.
          </>
        )}
      </Text>

      <Table.ScrollContainer minWidth={520} mt="sm">
        <Table className="figures">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Year</Table.Th>
              {['Bad', 'Middle', 'Good'].map((h) => (
                <Table.Th key={h} ta="right">
                  {h}: value / income
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((b) => (
              <Table.Tr key={b.year}>
                <Table.Th scope="row">{b.year}</Table.Th>
                {columns.map((c) => (
                  <Table.Td key={c} ta="right">
                    {compact(b.value[c])} / {compact(b.income[c])}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="sm" c="dimmed" mt="xs">
        Value and income are ranked separately. Dividends are assumed to move by about half as much as prices; a deep
        round of cuts could do worse. The growth rate is your assumption, so if it is wrong the whole range moves. Taxes
        and inflation are not included, and this is not a forecast.
      </Text>
    </Paper>
  );
}
