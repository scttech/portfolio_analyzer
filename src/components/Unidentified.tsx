import { Paper, Stack, Text, Title } from '@mantine/core';
import { money, percent } from '../format';
import type { Part, SectorChoice } from '../lib/sectors';
import DataTable from './DataTable';
import SectorSelect from './SectorSelect';
import SymbolLink from './SymbolLink';

interface Props {
  parts: Part[];
  chosen: Map<string, SectorChoice>;
  onSector?: (symbol: string, sector: SectorChoice | undefined) => void;
}

/** The money no sector has been found for, with a way to say where it belongs. */
export default function Unidentified({ parts, chosen, onSector }: Props) {
  return (
    <Paper withBorder shadow="none">
      <Stack gap="sm">
        <Title order={3} size="h4">
          Not identified
        </Title>
        <Text size="sm">
          No lookup has given a sector for this money. Fetch everything on the Data tab may find some; otherwise choose
          one yourself. A choice applies to the whole holding; for a fund that spreads across sectors, choose Mixed sector
          fund.
        </Text>
        <DataTable
          rows={parts}
          rowKey={(p) => p.symbol}
          columns={[
            { label: 'Holding', value: (p) => p.symbol, cell: (p) => <SymbolLink symbol={p.symbol} /> },
            {
              label: 'How',
              value: (p) => p.of,
              cell: (p) => (p.kind === 'stock' ? 'Stock' : `${percent(p.of, 0)} of the fund`),
            },
            { label: 'No sector', right: true, value: (p) => p.amount, cell: (p) => money(p.amount) },
            ...(onSector
              ? [{ label: 'Sector', cell: (p: Part) => <SectorSelect fund={p.kind === 'fund'} symbol={p.symbol} value={chosen.get(p.symbol)} onChange={onSector} /> }]
              : []),
          ]}
        />
      </Stack>
    </Paper>
  );
}
