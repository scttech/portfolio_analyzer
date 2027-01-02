import { NativeSelect } from '@mantine/core';
import { SECTOR_CHOICES, SECTORS, type SectorChoice } from '../lib/sectors';

interface Props {
  symbol: string;
  /** Your choice, if you have made one. */
  value?: SectorChoice;
  onChange: (symbol: string, sector: SectorChoice | undefined) => void;
  /** Only a fund can be a mix. */
  fund?: boolean;
}

export default function SectorSelect({ symbol, value, onChange, fund }: Props) {
  return (
    <NativeSelect
      aria-label={`Sector for ${symbol}`}
      value={value ?? ''}
      onChange={(e) => onChange(symbol, (e.currentTarget.value || undefined) as SectorChoice | undefined)}
      data={[{ value: '', label: 'Automatic' }, ...(fund ? SECTOR_CHOICES : SECTORS)]}
    />
  );
}
