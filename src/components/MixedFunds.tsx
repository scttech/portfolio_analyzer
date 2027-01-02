import { Paper, Stack, Text, Title } from '@mantine/core';
import { money, percent } from '../format';
import type { Part, Sector, SectorChoice } from '../lib/sectors';
import DataTable from './DataTable';
import SectorSelect from './SectorSelect';
import SymbolLink from './SymbolLink';

interface Props {
  /** Funds you call mixed that no lookup has split. */
  parts: Part[];
  /** Funds the lookups split among sectors. */
  spread: { symbol: string; amount: number; largest: Sector; of: number }[];
  chosen: Map<string, SectorChoice>;
  onSector?: (symbol: string, sector: SectorChoice | undefined) => void;
}

/** Every fund that spreads across sectors, in one place. */
export default function MixedFunds({ parts, spread, chosen, onSector }: Props) {
  return (
    <Paper withBorder shadow="none">
      <Stack gap="sm">
        <Title order={3} size="h4">
          Mixed sector funds
        </Title>
        {parts.length > 0 && (
          <>
            <Text size="sm">You marked these as mixed. No lookup says how they divide, so no sector counts them.</Text>
            <DataTable
              rows={parts}
              rowKey={(p) => p.symbol}
              columns={[
                { label: 'Fund', value: (p) => p.symbol, cell: (p) => <SymbolLink symbol={p.symbol} /> },
                { label: 'Not split', right: true, value: (p) => p.amount, cell: (p) => money(p.amount) },
                ...(onSector
                  ? [{ label: 'Sector', cell: (p: Part) => <SectorSelect fund symbol={p.symbol} value={chosen.get(p.symbol)} onChange={onSector} /> }]
                  : []),
              ]}
            />
          </>
        )}
        {spread.length > 0 && (
          <>
            <Text size="sm">
              These are already split among the sectors above by what they report. The largest can change as a fund does.
            </Text>
            <DataTable
              rows={spread}
              rowKey={(p) => p.symbol}
              search={spread.length > 8 ? (p) => p.symbol : undefined}
              columns={[
                { label: 'Fund', value: (p) => p.symbol, cell: (p) => <SymbolLink symbol={p.symbol} /> },
                { label: 'Value', right: true, value: (p) => p.amount, cell: (p) => money(p.amount) },
                { label: 'Largest sector', value: (p) => p.largest, cell: (p) => p.largest },
                { label: 'Of the fund', right: true, value: (p) => p.of, cell: (p) => percent(p.of, 0) },
              ]}
            />
          </>
        )}
        {!parts.length && !spread.length && <Text size="sm">No fund spreads across sectors now.</Text>}
      </Stack>
    </Paper>
  );
}
