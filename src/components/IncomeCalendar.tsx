import { BarChart } from '@mantine/charts';
import { Alert, NativeSelect, Paper, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import DataTable from './DataTable';
import SignalNotice from './SignalNotice';
import { money } from '../format';
import { incomeCalendar } from '../lib/calendar';
import type { MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';

export default function IncomeCalendar({ holdings, cache }: { holdings: Holding[]; cache: MarketCache }) {
  const [only, setOnly] = useState('');
  const calendar = incomeCalendar(holdings, cache);
  const { unscheduled } = calendar;
  const payers = [...new Set(calendar.months.flatMap((m) => m.items.map((i) => i.symbol)))].sort();
  // Narrowed to one holding, both the chart and the table show just its payments.
  const chosen = payers.includes(only) ? only : '';
  const months = chosen
    ? calendar.months.map((m) => {
        const items = m.items.filter((i) => i.symbol === chosen);
        return { ...m, items, total: items.reduce((s, i) => s + i.amount, 0) };
      })
    : calendar.months;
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
      <SignalNotice
        holdings={holdings}
        cache={cache}
        note="The calendar assumes last year's payments repeat, so treat theirs with caution."
      />
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Income calendar
        </Title>
        <Text size="sm" c="dimmed" mb="md">
          Twelve months starting with this one, assuming each holding pays in the same months as last year. Cash is spread evenly. Scheduled
          total: {money(total)}.
        </Text>
        {payers.length > 1 && (
          <NativeSelect
            label="Holding"
            w={220}
            mb="md"
            value={chosen}
            onChange={(e) => setOnly(e.currentTarget.value)}
            data={[{ value: '', label: 'All holdings' }, ...payers]}
          />
        )}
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
          <DataTable
            rows={months.map((m, order) => ({ ...m, order }))}
            rowKey={(m) => m.label}
            columns={[
              { label: 'Month', value: (m) => -m.order, cell: (m) => m.label },
              { label: 'Expected', right: true, value: (m) => m.total, cell: (m) => money(m.total) },
              {
                label: 'Paid by',
                value: (m) => m.items.length,
                cell: (m) => <Text size="sm">{m.items.map((i) => `${i.symbol} ${money(i.amount)}`).join(', ') || '—'}</Text>,
              },
            ]}
          />
        )}
      </Paper>
    </Stack>
  );
}
