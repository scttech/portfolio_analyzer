import { Alert, Paper, Stack, Text, Title } from '@mantine/core';
import { money, percent, signed } from '../format';
import { gains, type Gain } from '../lib/gains';
import type { Holding } from '../lib/types';
import DataTable from './DataTable';
import StatBar from './StatBar';
import SymbolLink from './SymbolLink';

const change = (n: number | undefined) => (n === undefined ? '—' : `${n > 0 ? '+' : ''}${percent(n)}`);
const color = (n: number) => (n >= 0.005 ? 'teal' : n <= -0.005 ? 'red' : undefined);
const names = (list: string[]) => (list.length > 8 ? `${list.slice(0, 8).join(', ')} and ${list.length - 8} more` : list.join(', '));

export default function Gains({ holdings }: { holdings: Holding[] }) {
  const { rows, total, noCost, noPrice } = gains(holdings);

  const missing = (noCost.length > 0 || noPrice.length > 0) && (
    <Alert color="blue" variant="light">
      {noCost.length > 0 && (
        <Text size="sm">
          Left out for lack of an average cost: {names(noCost)}. Import a file that has it, or type it on the Portfolio tab.
        </Text>
      )}
      {noPrice.length > 0 && <Text size="sm">Left out for lack of a price: {names(noPrice)}.</Text>}
    </Alert>
  );

  if (!rows.length) {
    return (
      <Stack gap="lg">
        <Alert color="blue">Gain and loss needs holdings with both a price and an average cost.</Alert>
        {missing}
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <StatBar
        cols={{ base: 2, md: 4 }}
        stats={[
          { label: 'Cost', value: money(total.cost) },
          { label: 'Value', value: money(total.value) },
          { label: total.gain < 0 ? 'Loss' : 'Gain', value: signed(total.gain), note: change(total.change) },
          {
            label: 'Yield on cost',
            value: percent(total.yieldOnCost, 2),
            note: `${percent(total.yieldNow, 2)} at today's prices`,
          },
        ]}
      />
      {missing}
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Gain and loss
        </Title>
        <DataTable<Gain>
          rows={rows}
          rowKey={(r) => r.symbol}
          search={(r) => r.symbol}
          searchLabel="Find a holding"
          minWidth={720}
          filters={[
            {
              label: 'Result',
              options: [
                { label: 'Gaining', test: (r) => r.gain > 0 },
                { label: 'Losing', test: (r) => r.gain < 0 },
              ],
            },
          ]}
          columns={[
            { label: 'Holding', value: (r) => r.symbol, cell: (r) => <SymbolLink symbol={r.symbol} /> },
            { label: 'Cost', right: true, value: (r) => r.cost, cell: (r) => money(r.cost) },
            { label: 'Value', right: true, value: (r) => r.value, cell: (r) => money(r.value) },
            {
              label: 'Gain or loss',
              right: true,
              value: (r) => r.gain,
              cell: (r) => (
                <Text span inherit c={color(r.gain)}>
                  {signed(r.gain)}
                </Text>
              ),
            },
            { label: 'Change', right: true, value: (r) => r.change, cell: (r) => change(r.change) },
            { label: 'Yearly income', right: true, value: (r) => r.income, cell: (r) => (r.income === undefined ? '—' : money(r.income)) },
            { label: 'Yield now', right: true, value: (r) => r.yieldNow, cell: (r) => percent(r.yieldNow, 2) },
            { label: 'Yield on cost', right: true, value: (r) => r.yieldOnCost, cell: (r) => percent(r.yieldOnCost, 2) },
          ]}
        />
        <Text size="sm" c="dimmed" mt="sm">
          Yield on cost is this year's dividends against what you paid. The gain is from price alone: dividends already
          received and anything you have sold are not counted, and cash is left out. It is not a tax figure.
        </Text>
      </Paper>
    </Stack>
  );
}
