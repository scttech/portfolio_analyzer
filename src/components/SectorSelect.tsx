import { NativeSelect } from '@mantine/core';
import { SECTORS, type Sector } from '../lib/sectors';

interface Props {
  symbol: string;
  /** Your choice, if you have made one. */
  value?: Sector;
  onChange: (symbol: string, sector: Sector | undefined) => void;
}

export default function SectorSelect({ symbol, value, onChange }: Props) {
  return (
    <NativeSelect
      aria-label={`Sector for ${symbol}`}
      value={value ?? ''}
      onChange={(e) => onChange(symbol, (e.currentTarget.value || undefined) as Sector | undefined)}
      data={[{ value: '', label: 'Automatic' }, ...SECTORS]}
    />
  );
}
