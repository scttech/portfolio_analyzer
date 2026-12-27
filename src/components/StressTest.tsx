import { Alert, Checkbox, NativeSelect, Paper, SimpleGrid, Slider, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { money, percent, signed } from '../format';
import { loadCache } from '../lib/market';
import { SCENARIOS, stress, type ScenarioKey, type Shock, type Stressed } from '../lib/stress';
import type { Holding } from '../lib/types';
import DataTable from './DataTable';
import StatBar from './StatBar';
import SymbolLink from './SymbolLink';

interface Props {
  holdings: Holding[];
  /** Monthly dividend income aimed for. */
  incomeGoal?: number;
}

const SLIDERS: { key: keyof Shock; label: string; min: number; max: number }[] = [
  { key: 'stockPrice', label: 'Stock prices', min: -60, max: 20 },
  { key: 'bondPrice', label: 'Bond prices', min: -25, max: 15 },
  { key: 'stockDividend', label: 'Stock dividends', min: -60, max: 10 },
  { key: 'cashRate', label: 'Cash interest', min: -100, max: 50 },
];

const withSign = (percentPoints: number) => `${percentPoints > 0 ? '+' : ''}${percentPoints}%`;
const change = (before: number, after: number) =>
  before > 0 ? `${signed(after - before)} (${percent(after / before - 1)})` : signed(after - before);

export default function StressTest({ holdings, incomeGoal }: Props) {
  const [scenario, setScenario] = useState<ScenarioKey | 'custom'>('bear');
  const [shock, setShock] = useState<Shock>(SCENARIOS.bear);
  const [stopWarned, setStopWarned] = useState(false);
  const result = stress(holdings, shock, stopWarned, loadCache());
  const stopped = result.rows.filter((r) => r.stopped).map((r) => r.symbol);
  const reached = (income: number) => percent(income / 12 / incomeGoal!, 0);

  if (!holdings.length) return <Alert color="blue">Add or import holdings to stress test them.</Alert>;

  return (
    <Stack gap="lg">
      <StatBar
        cols={{ base: 2, md: incomeGoal ? 4 : 3 }}
        role="status"
        stats={[
          { label: 'Value after', value: money(result.valueAfter), note: change(result.value, result.valueAfter) },
          { label: 'Yearly income after', value: money(result.incomeAfter), note: change(result.income, result.incomeAfter) },
          { label: 'Monthly income after', value: money(result.incomeAfter / 12), note: `now ${money(result.income / 12)}` },
          ...(incomeGoal
            ? [{ label: 'Income goal reached', value: reached(result.incomeAfter), note: `now ${reached(result.income)}` }]
            : []),
        ]}
      />

      <Paper>
        <Title order={2} size="h3" mb="xs">
          Stress test
        </Title>
        <NativeSelect
          label="Scenario"
          maw={260}
          mb="md"
          value={scenario}
          onChange={(e) => {
            const key = e.currentTarget.value as ScenarioKey | 'custom';
            setScenario(key);
            if (key !== 'custom') setShock(SCENARIOS[key]);
          }}
          data={[
            ...Object.entries(SCENARIOS).map(([value, s]) => ({ value, label: s.label })),
            { value: 'custom', label: 'Your own' },
          ]}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl" verticalSpacing="md" mb="md">
          {SLIDERS.map(({ key, label, min, max }) => {
            const points = Math.round(shock[key] * 100);
            return (
              <div key={key}>
                <Text size="sm">
                  {label}: <b>{withSign(points)}</b>
                </Text>
                <Slider
                  min={min}
                  max={max}
                  value={points}
                  label={withSign}
                  thumbLabel={`${label} change`}
                  onChange={(v) => {
                    setScenario('custom');
                    setShock((s) => ({ ...s, [key]: v / 100 }));
                  }}
                />
              </div>
            );
          })}
        </SimpleGrid>
        <Checkbox
          label="Holdings with dividend warning signs stop paying"
          checked={stopWarned}
          onChange={(e) => setStopWarned(e.currentTarget.checked)}
        />
        {stopWarned && (
          <Text size="sm" c="dimmed" mt={4}>
            {stopped.length ? `Stopped here: ${stopped.join(', ')}.` : 'None of these holdings has warning signs in what has been looked up.'}
          </Text>
        )}
      </Paper>

      {(result.unpriced.length > 0 || result.noDividend > 0) && (
        <Alert color="blue" variant="light">
          Totals are incomplete. Holdings missing a price: {result.unpriced.length}. Missing a dividend: {result.noDividend}.
        </Alert>
      )}

      <Paper>
        <Title order={3} size="h4" mb="xs">
          Holding by holding
        </Title>
        <DataTable<Stressed>
          rows={result.rows}
          rowKey={(r) => r.symbol}
          search={(r) => r.symbol}
          searchLabel="Find a holding"
          minWidth={640}
          filters={[
            {
              label: 'Treated as',
              options: ['Stocks', 'Bonds', 'Cash'].map((label) => ({ label, test: (r: Stressed) => r.kind === label })),
            },
          ]}
          columns={[
            {
              label: 'Holding',
              value: (r) => r.symbol,
              cell: (r) => (
                <>
                  <SymbolLink symbol={r.symbol} />
                  <Text size="xs" c="dimmed">
                    {r.kind}
                  </Text>
                </>
              ),
            },
            { label: 'Value now', right: true, value: (r) => r.value, cell: (r) => money(r.value) },
            { label: 'Value after', right: true, value: (r) => r.valueAfter, cell: (r) => money(r.valueAfter) },
            { label: 'Income now', right: true, value: (r) => r.income, cell: (r) => money(r.income) },
            { label: 'Income after', right: true, value: (r) => r.incomeAfter, cell: (r) => money(r.incomeAfter) },
          ]}
        />
        <Text size="sm" c="dimmed" mt="sm">
          The scenarios are round numbers to think with, not forecasts. Every holding in a group moves alike, though
          real ones do not. Real estate and anything not recognized as bonds or cash is treated as stock; set its
          category on the Plan tab if that is wrong. Bond interest is left unchanged.
        </Text>
      </Paper>
    </Stack>
  );
}
