import { Alert, Group, Paper, Progress, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { money, percent } from '../format';
import { concentration, incomeLost, type Source } from '../lib/concentration';
import { isStock } from '../lib/funds';
import { loadCache } from '../lib/market';
import { safety } from '../lib/safety';
import type { Holding } from '../lib/types';
import DataTable from './DataTable';
import DividendFlag from './DividendFlag';
import StatBar from './StatBar';
import SymbolLink from './SymbolLink';

const kind = (h: Holding) => (h.cash ? 'Cash' : isStock(h) ? 'Stock' : 'Fund');

export default function IncomeSources({ holdings }: { holdings: Holding[] }) {
  const [top, setTop] = useState('3');
  const [cut, setCut] = useState('50');
  const { income, sources, forHalf, unknown } = concentration(holdings);
  const cache = loadCache();

  const missing = unknown.length > 0 && (
    <Alert color="blue" variant="light">
      {unknown.length} {unknown.length === 1 ? 'holding has' : 'holdings have'} no dividend figure and{' '}
      {unknown.length === 1 ? 'is' : 'are'} left out, so these shares may be overstated.
    </Alert>
  );

  if (!sources.length) {
    return (
      <Stack gap="lg">
        <Alert color="blue">No dividend income to break down yet.</Alert>
        {missing}
      </Stack>
    );
  }

  const count = Math.min(Number(top), sources.length);
  const lost = incomeLost(sources, count, Number(cut) / 100);
  const share = (n: number) => percent(incomeLost(sources, n, 1) / income, 0);

  return (
    <Stack gap="lg">
      <StatBar
        cols={{ base: 2, md: 4 }}
        stats={[
          { label: 'Yearly income', value: money(income), note: `from ${sources.length} ${sources.length === 1 ? 'holding' : 'holdings'}` },
          { label: 'Largest payer', value: share(1), note: sources[0].symbol },
          { label: 'Top five', value: share(5), note: 'of the income' },
          { label: 'Half comes from', value: String(forHalf), note: forHalf === 1 ? 'holding' : 'holdings' },
        ]}
      />
      {missing}

      <Paper>
        <Title order={2} size="h3" mb="xs">
          If your biggest payers cut
        </Title>
        <Group mb="sm">
          <SegmentedControl
            aria-label="How many of the largest payers"
            value={top}
            onChange={setTop}
            data={[
              { value: '1', label: 'Largest' },
              { value: '3', label: 'Top 3' },
              { value: '5', label: 'Top 5' },
            ]}
          />
          <SegmentedControl
            aria-label="Size of the cut"
            value={cut}
            onChange={setCut}
            data={[
              { value: '25', label: 'by 25%' },
              { value: '50', label: 'by 50%' },
              { value: '100', label: 'to nothing' },
            ]}
          />
        </Group>
        <Text role="status">
          You would lose <b>{money(lost)}</b> a year, {percent(lost / income)} of your income, leaving{' '}
          <b>{money(income - lost)}</b>. That is {sources.slice(0, count).map((s) => s.symbol).join(', ')}.
        </Text>
      </Paper>

      <Paper>
        <Title order={2} size="h3" mb="xs">
          Where the income comes from
        </Title>
        <DataTable<Source>
          rows={sources}
          rowKey={(r) => r.symbol}
          search={(r) => r.symbol}
          searchLabel="Find a payer"
          minWidth={560}
          filters={[
            {
              label: 'Type',
              options: ['Stock', 'Fund', 'Cash'].map((label) => ({ label, test: (r: Source) => kind(r.holding) === label })),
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
                    {kind(r.holding)}
                  </Text>
                  {!r.holding.cash && <DividendFlag symbol={r.symbol} safety={safety(cache[r.symbol], r.holding.price)} />}
                </>
              ),
            },
            { label: 'Yearly income', right: true, value: (r) => r.income, cell: (r) => money(r.income) },
            {
              label: 'Share of income',
              right: true,
              value: (r) => r.share,
              cell: (r) => (
                <>
                  {percent(r.share)}
                  <Progress value={r.share * 100} size="sm" mt={4} aria-hidden />
                </>
              ),
            },
            { label: 'Share of value', right: true, value: (r) => r.weight, cell: (r) => percent(r.weight) },
          ]}
        />
        <Text size="sm" c="dimmed" mt="sm">
          A large share from one company is riskier than the same share from a broad fund, which spreads it over many.
          Cash interest moves with rates.
        </Text>
      </Paper>
    </Stack>
  );
}
