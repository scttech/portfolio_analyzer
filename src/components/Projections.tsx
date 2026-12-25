import { LineChart } from '@mantine/charts';
import { Alert, Group, NumberInput, Paper, SimpleGrid, Stack, Switch, Table, Text, Title } from '@mantine/core';
import { money } from '../format';
import { TAX_NOTES, type AccountType } from '../lib/accounts';
import type { Holding } from '../lib/types';
import OutcomeRange from './OutcomeRange';
import SignalNotice from './SignalNotice';
import { loadCache } from '../lib/market';
import { project, readSettings, SCENARIOS, type ProjectionSettings, type YearPoint } from '../lib/projection';

interface Props {
  value: number;
  income: number;
  monthly: number;
  onMonthly: (n: number | undefined) => void;
  settings?: ProjectionSettings;
  onSettings: (s: ProjectionSettings) => void;
  holdings: Holding[];
  account?: AccountType;
  /** Monthly dividend income wanted. */
  goal?: number;
}

const compact = (n: number) => `$${Intl.NumberFormat('en-US', { notation: 'compact' }).format(n)}`;
const SERIES = SCENARIOS.map((s, i) => ({ name: s.name, color: `var(--series-${i + 1})` }));

export default function Projections({ value, income, monthly, onMonthly, settings, onSettings, holdings, account, goal }: Props) {
  const { years, reinvest, swing, scenarios } = readSettings(settings);
  const save = (patch: Partial<ProjectionSettings>) =>
    onSettings({
      years,
      reinvest,
      swing,
      growth: scenarios.map(({ priceGrowth, dividendGrowth }) => ({ priceGrowth, dividendGrowth })),
      ...patch,
    });

  const yieldPct = value > 0 ? (income / value) * 100 : 0;
  const runs = scenarios.map((s) => project({ value, yieldPct, monthly, years, reinvest }, s));
  const rows = (key: keyof YearPoint) =>
    runs[0].map((p, i) => ({
      year: p.year,
      ...Object.fromEntries(scenarios.map((s, j) => [s.name, Math.round(runs[j][i][key])])),
    }));
  const step = years > 12 ? 5 : 1;
  const shown = runs[0].map((_, i) => i).filter((i) => i > 0 && (i % step === 0 || i === years));

  return (
    <Stack gap="lg">
      <SignalNotice
        holdings={holdings}
        cache={loadCache()}
        note="These projections assume today's income keeps being paid and grows."
      />
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Growth projection
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Starts at {money(value)} yielding {yieldPct.toFixed(2)}%. These are what-if scenarios, not forecasts: real
          returns vary widely year to year and can be negative. Taxes and inflation are not included.
          {account && ` ${TAX_NOTES[account]}`}
        </Text>
        <Group align="flex-end" mb="md">
          <NumberInput
            label="Years"
            w={100}
            min={1}
            max={50}
            allowDecimal={false}
            clampBehavior="blur"
            value={years}
            onChange={(v) => typeof v === 'number' && v >= 1 && save({ years: Math.min(v, 50) })}
          />
          <NumberInput
            label="Monthly contribution"
            prefix="$"
            thousandSeparator=","
            allowNegative={false}
            value={monthly || ''}
            onChange={(v) => onMonthly(typeof v === 'number' ? v : undefined)}
          />
          <Switch label="Reinvest dividends" checked={reinvest} onChange={(e) => save({ reinvest: e.currentTarget.checked })} mb={8} />
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          {scenarios.map((s, i) => (
            <Group key={s.name} grow align="flex-end">
              {(['priceGrowth', 'dividendGrowth'] as const).map((key) => (
                <NumberInput
                  key={key}
                  label={`${s.name}: ${key === 'priceGrowth' ? 'price' : 'dividend'} growth`}
                  suffix="%"
                  min={-20}
                  max={30}
                  value={s[key]}
                  onChange={(v) =>
                    typeof v === 'number' &&
                    save({ growth: scenarios.map((x, j) => (j === i ? { ...x, [key]: v } : x)) })
                  }
                />
              ))}
            </Group>
          ))}
        </SimpleGrid>
      </Paper>

      {value <= 0 && monthly <= 0 ? (
        <Alert color="blue">Add priced holdings or a monthly contribution to see a projection.</Alert>
      ) : (
        <>
          {(
            [
              ['Portfolio value', 'value'],
              ['Yearly dividend income', 'income'],
            ] as const
          ).map(([title, key]) => (
            <Paper key={key}>
              <Title order={3} size="h4" mb="md">
                {title}
              </Title>
              <LineChart
                h={280}
                data={rows(key)}
                dataKey="year"
                series={SERIES}
                curveType="linear"
                withDots={false}
                strokeWidth={2}
                withLegend
                legendProps={{ itemSorter: null }}
                valueFormatter={money}
                xAxisLabel="Years from now"
                yAxisProps={{ width: 70, tickFormatter: compact }}
              />
            </Paper>
          ))}
          <Paper>
            <Title order={3} size="h4" mb="xs">
              Figures
            </Title>
            <Table.ScrollContainer minWidth={640}>
              <Table className="figures">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Year</Table.Th>
                    <Table.Th ta="right">Put in</Table.Th>
                    {scenarios.map((s) => (
                      <Table.Th key={s.name} ta="right">
                        {s.name}: value / income
                      </Table.Th>
                    ))}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {shown.map((i) => (
                    <Table.Tr key={i}>
                      <Table.Th scope="row">{i}</Table.Th>
                      <Table.Td ta="right">{compact(runs[0][i].invested)}</Table.Td>
                      {runs.map((run, j) => (
                        <Table.Td key={scenarios[j].name} ta="right">
                          {compact(run[i].value)} / {compact(run[i].income)}
                        </Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            {!reinvest && (
              <Text size="sm" mt="xs">
                Dividends taken as cash over {years} years:{' '}
                {scenarios.map((s, j) => `${s.name} ${money(runs[j][years].paidOut)}`).join(', ')}.
              </Text>
            )}
          </Paper>
          <OutcomeRange
            input={{ value, yieldPct, monthly, years, reinvest }}
            middle={scenarios[1]}
            holdings={holdings}
            swing={swing}
            onSwing={(n) => save({ swing: n })}
            goal={goal}
          />
        </>
      )}
    </Stack>
  );
}
