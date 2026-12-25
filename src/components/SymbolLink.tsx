import { Anchor } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import { quoteUrl } from '../lib/quoteUrl';

/** A symbol that opens its Yahoo Finance page. With iconOnly, for places where the symbol itself does something else. */
export default function SymbolLink({ symbol, iconOnly }: { symbol: string; iconOnly?: boolean }) {
  const url = quoteUrl(symbol);
  if (!url) return iconOnly ? null : symbol;
  const label = `${symbol} on Yahoo Finance (opens in a new tab)`;
  return (
    <Anchor
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      inherit
      title={label}
      aria-label={iconOnly ? label : undefined}
    >
      {iconOnly ? <IconExternalLink size={14} aria-hidden /> : symbol}
    </Anchor>
  );
}
