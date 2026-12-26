import { BarChart } from '@mantine/charts';
import { ActionIcon, Alert, Paper, Stack, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconTrash } from '@tabler/icons-react';
import { money } from '../format';
import { monthOf, monthRows } from '../lib/history';
import { loadCache } from '../lib/market';
import type { Portfolio } from '../lib/types';
import DataTable, { type Column } from './DataTable';

interface Props {
  /** The current portfolios to show together: one, or all of them. */
  accounts: Portfolio[];
  /** Today as YYYY-MM-DD. */
  today: string;
  onRemove: (month: string) => void;
}

const label = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
/** With its sign, and no "-$0.00" from rounding. */
const signed = (n: number) => (Math.abs(n) < 0.005 ? money(0) : `${n > 0 ? '+' : ''}${money(n)}`);

export default function IncomeHistory({ accounts, today, onRemove }: Props) {
  const rows = monthRows(accounts.map((p) => p.history ?? []), loadCache());

  if (!accounts.length) {
    return <Alert color="blue">History is kept for current portfolios only. Choose one at the top of the page.</Alert>;
  }
  if (!rows.length) {
    return <Alert color="blue">Nothing recorded yet. Add or import holdings and this month is recorded.</Alert>;
  }

  const first = rows[0];
  const last = rows[rows.length - 1];
  const sum = (key: 'raised' | 'traded' | 'other') => rows.reduce((s, r) => s + (r.change?.[key] ?? 0), 0);
  const growth = first.income > 0 ? ` (${((last.income / first.income - 1) * 100).toFixed(1)}%)` : '';
  const other = sum('other');

  function confirmRemove(month: string) {
    modals.openConfirmModal({
      title: `Remove ${label(month)}?`,
      children: <Text size="sm">This deletes what was recorded that month. It cannot be recorded again.</Text>,
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => onRemove(month),
    });
  }

  const part = (name: string, key: 'raised' | 'traded' | 'other'): Column<(typeof rows)[number]> => ({
    label: name,
    right: true,
    value: (r) => r.change?.[key],
    cell: (r) => (r.change ? signed(r.change[key]) : '—'),
  });

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Income history
        </Title>
        {rows.length === 1 ? (
          <Text>
            Only {label(first.month)} is recorded so far, at {money(first.income)} of yearly dividend income. Each month
            you open the app adds one, so growth shows from next month. Earlier months cannot be filled in.
          </Text>
        ) : (
          <>
            <Text mb="xs">
              Yearly dividend income went from <b>{money(first.income)}</b> in {label(first.month)} to{' '}
              <b>{money(last.income)}</b> in {label(last.month)}
              {growth}.
            </Text>
            <Text mb="md">
              Dividend raises and cuts: <b>{signed(sum('raised'))}</b>. Buying and selling:{' '}
              <b>{signed(sum('traded'))}</b>.
              {Math.abs(other) >= 0.005 && ` Figures or accounts added: ${signed(other)}.`}
            </Text>
            <BarChart
              h={280}
              data={rows.map((r) => ({ month: label(r.month), 'Yearly income': Number(r.income.toFixed(2)) }))}
              dataKey="month"
              series={[{ name: 'Yearly income', color: 'var(--series-1)' }]}
              valueFormatter={money}
              barProps={{ radius: [4, 4, 0, 0], maxBarSize: 36 }}
              yAxisProps={{ width: 70 }}
            />
          </>
        )}
      </Paper>

      <Paper>
        <DataTable
          rows={[...rows].reverse()}
          rowKey={(r) => r.month}
          minWidth={720}
          columns={[
            {
              label: 'Month',
              value: (r) => rows.indexOf(r),
              cell: (r) => (
                <>
                  {label(r.month)}
                  {r.incomplete && (
                    <Text size="xs" c="dimmed">
                      incomplete
                    </Text>
                  )}
                </>
              ),
            },
            { label: 'Yearly income', right: true, value: (r) => r.income, cell: (r) => money(r.income) },
            { label: 'Change', right: true, value: (r) => r.change?.total, cell: (r) => (r.change ? signed(r.change.total) : '—') },
            part('Raises and cuts', 'raised'),
            part('Buying and selling', 'traded'),
            ...(Math.abs(other) >= 0.005 ? [part('Added', 'other')] : []),
            { label: 'Value', right: true, value: (r) => r.value, cell: (r) => money(r.value) },
            {
              label: 'Remove',
              right: true,
              // This month would only be recorded again.
              cell: (r) =>
                r.month < monthOf(today) && (
                  <ActionIcon variant="subtle" color="red" aria-label={`Remove ${label(r.month)}`} onClick={() => confirmRemove(r.month)}>
                    <IconTrash size={16} />
                  </ActionIcon>
                ),
            },
          ]}
        />
        <Text size="sm" c="dimmed" mt="sm">
          A month holds the last figures seen in it, so months you did not open the app are missing. "Incomplete" means
          a price or dividend was not known. Dividends are the past year's total, so a payment date that shifts can show
          as a small raise or cut. Value also moves with prices.
        </Text>
      </Paper>
    </Stack>
  );
}
