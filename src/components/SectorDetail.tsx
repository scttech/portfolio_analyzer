import { Group, Paper, Stack, Text, Title } from '@mantine/core';
import { money, percent } from '../format';
import type { Provider } from '../lib/categories';
import { PICKS, sectorFunds, type Part, type Sector } from '../lib/sectors';
import DataTable from './DataTable';
import SymbolLink from './SymbolLink';

interface Props {
  sector: Sector;
  parts: Part[];
  /** Your money in the sector. */
  value: number;
  owned: string[];
  provider?: Provider;
}

export default function SectorDetail({ sector, parts, value, owned, provider }: Props) {
  const picks = (label: string, symbols: string[]) => (
    <Group gap="sm" component="ul" p={0} m={0} style={{ listStyle: 'none' }} aria-label={label}>
      <Text size="sm" fw={700} component="li">
        {label}:
      </Text>
      {symbols.map((s) => (
        <Text size="sm" component="li" key={s}>
          <SymbolLink symbol={s} />
          {owned.includes(s) && ' (you own it)'}
        </Text>
      ))}
    </Group>
  );

  return (
    <Paper withBorder shadow="none">
      <Stack gap="sm">
        <Title order={3} size="h4">
          {sector}
        </Title>
        {parts.length ? (
          <DataTable
            key={sector}
            rows={parts}
            rowKey={(p) => p.symbol}
            columns={[
              { label: 'Holding', value: (p) => p.symbol, cell: (p) => <SymbolLink symbol={p.symbol} /> },
              {
                label: 'How',
                value: (p) => p.of,
                cell: (p) => (p.kind === 'stock' ? 'Stock' : `${percent(p.of, 0)} of the fund`),
              },
              { label: 'In this sector', right: true, value: (p) => p.amount, cell: (p) => money(p.amount) },
              { label: 'Of the sector', right: true, value: (p) => p.amount, cell: (p) => percent(p.amount / value) },
            ]}
          />
        ) : (
          <Text size="sm">You hold nothing in this sector.</Text>
        )}
        {picks('Sector funds', sectorFunds(sector, provider))}
        {picks('Large companies', PICKS[sector].companies)}
        <Text size="xs" c="dimmed">
          Widely held examples to start reading from, not recommendations. The list is built into the app and is not
          updated from the market.
        </Text>
      </Stack>
    </Paper>
  );
}
