import { BarChart } from '@mantine/charts';
import { Alert, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { money } from '../format';
import { incomeCalendar } from '../lib/calendar';
import type { MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';

export default function IncomeCalendar({ holdings, cache }: { holdings: Holding[]; cache: MarketCache }) {
  const { months, unscheduled } = incomeCalendar(holdings, cache);
  const total = months.reduce((s, m) => s + m.total, 0);
  const missing = unscheduled.reduce((s, u) => s + u.annual, 0);

  return (
    <Stack gap="lg">
      {unscheduled.length > 0 && (
        <Alert color="blue" title={`${money(missing)} a year is not on the calendar yet`}>
          No payment dates for: {unscheduled.map((u) => u.symbol).join(', ')}. Use Update prices and dividends on the
          Portfolio tab to fetch them. Some may have no data.
        </Alert>
      )}
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Income calendar
        </Title>
        <Text size="sm" c="dimmed" mb="md">
          Twelve months starting with this one, assuming each holding pays in the same months as last year. Cash is spread evenly. Scheduled
          total: {money(total)}.
        </Text>
        {total > 0 ? (
          <BarChart
            h={280}
            data={months.map((m) => ({ month: m.label, Dividends: Number(m.total.toFixed(2)) }))}
            dataKey="month"
            series={[{ name: 'Dividends', color: 'var(--series-1)' }]}
            valueFormatter={money}
            barProps={{ radius: [4, 4, 0, 0], maxBarSize: 36 }}
            yAxisProps={{ width: 70 }}
          />
        ) : (
          <Text>No scheduled payments yet.</Text>
        )}
        {total > 0 && (
          <Table mt="md" className="figures">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Month</Table.Th>
                <Table.Th ta="right">Expected</Table.Th>
                <Table.Th>Paid by</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {months.map((m) => (
                <Table.Tr key={m.label}>
                  <Table.Th scope="row">{m.label}</Table.Th>
                  <Table.Td ta="right">{money(m.total)}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{m.items.map((i) => `${i.symbol} ${money(i.amount)}`).join(', ') || '—'}</Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Paper>
    </Stack>
  );
}
