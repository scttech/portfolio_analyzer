import { NativeSelect, Paper, SimpleGrid, Table, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { money } from '../format';
import { ACCOUNT_TYPES } from '../lib/accounts';
import { currentMix } from '../lib/allocation';
import { CATEGORIES, CATEGORY_KEYS } from '../lib/categories';
import { incomeSignals } from '../lib/incomeSignals';
import { loadCache } from '../lib/market';
import { summarize } from '../lib/portfolio';
import { project, SCENARIOS } from '../lib/projection';
import type { Portfolio } from '../lib/types';

export default function Compare({ portfolios, activeId, monthly }: { portfolios: Portfolio[]; activeId: string; monthly: number }) {
  const [first, setFirst] = useState<string>();
  const [second, setSecond] = useState<string>();
  const a = portfolios.find((p) => p.id === first) ?? portfolios.find((p) => p.id === activeId) ?? portfolios[0];
  const b = portfolios.find((p) => p.id === second) ?? portfolios.find((p) => p.id !== a.id);

  if (!b) {
    return (
      <Paper>
        <Text>Create a second portfolio to compare. "Copy as potential" or the Plan tab will make one.</Text>
      </Paper>
    );
  }

  const cache = loadCache();
  const describe = (p: Portfolio) => {
    const s = summarize(p.holdings);
    const mix = currentMix(p.holdings);
    const largest = p.holdings
      .filter((h) => !h.cash && h.price !== undefined)
      .map((h) => ({ symbol: h.symbol, share: s.value ? (h.shares * h.price! * 100) / s.value : 0 }))
      .sort((x, y) => y.share - x.share)[0];
    const end = project(
      { value: s.value, yieldPct: s.value ? (s.income / s.value) * 100 : 0, monthly, years: 10, reinvest: true },
      SCENARIOS[1],
    )[10];
    return { s, mix, largest, end, signals: incomeSignals(p.holdings, cache) };
  };
  const sides = [describe(a), describe(b)];
  const percent = (n: number | undefined) => (n === undefined ? '—' : `${n.toFixed(1)}%`);

  const rows: [string, ...string[]][] = [
    ['Account type', ...[a, b].map((p) => (p.account ? ACCOUNT_TYPES[p.account] : 'Not set'))],
    ['Value', ...sides.map((x) => money(x.s.value))],
    ['Annual dividend income', ...sides.map((x) => money(x.s.income))],
    ['Monthly average', ...sides.map((x) => money(x.s.income / 12))],
    ['Yield', ...sides.map((x) => percent(x.s.yieldPct))],
    ['Income with dividend warning signs', ...sides.map((x) => money(x.signals.warning))],
    ['Income from dividends worth a look', ...sides.map((x) => money(x.signals.watch))],
    ['Income with no warning signs', ...sides.map((x) => money(x.signals.ok))],
    ['Income not checked', ...sides.map((x) => money(x.signals.unchecked))],
    ['Holdings', ...[a, b].map((p) => String(p.holdings.length))],
    ['Largest position (not cash)', ...sides.map((x) => (x.largest ? `${x.largest.symbol} ${percent(x.largest.share)}` : '—'))],
    ...CATEGORY_KEYS.map(
      (k): [string, ...string[]] => [CATEGORIES[k], ...sides.map((x) => percent(x.mix.total ? (x.mix.values[k] / x.mix.total) * 100 : 0))],
    ),
    ['Value in 10 years (middle)', ...sides.map((x) => money(x.end.value))],
    ['Yearly income in 10 years (middle)', ...sides.map((x) => money(x.end.income))],
  ];
  const incomplete = sides.some((x) => x.s.missingPrice || x.s.missingDividend);
  const options = portfolios.map((p) => ({ value: p.id, label: `${p.name} (${p.kind})` }));

  return (
    <Paper>
      <Title order={2} size="h3" mb="sm">
        Compare portfolios
      </Title>
      <SimpleGrid cols={{ base: 1, xs: 2 }} mb="md">
        <NativeSelect label="First" data={options} value={a.id} onChange={(e) => setFirst(e.currentTarget.value)} />
        <NativeSelect label="Second" data={options} value={b.id} onChange={(e) => setSecond(e.currentTarget.value)} />
      </SimpleGrid>
      <Table.ScrollContainer minWidth={480}>
        <Table striped className="figures">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Measure</Table.Th>
              <Table.Th ta="right">{a.name}</Table.Th>
              <Table.Th ta="right">{b.name}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map(([label, x, y]) => (
              <Table.Tr key={label}>
                <Table.Th scope="row">{label}</Table.Th>
                <Table.Td ta="right">{x}</Table.Td>
                <Table.Td ta="right">{y}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="sm" c="dimmed" mt="sm">
        Figures are before taxes. Projections reinvest dividends and add {money(monthly)} a month. Category shares count only categorized
        holdings. Dividend signals use saved history; fetch it on the Dividends tab, one portfolio at a time.
        {incomplete && ' Some holdings lack a price or dividend, so these totals are incomplete.'}
      </Text>
    </Paper>
  );
}
