import { Badge, List, Popover, Text, UnstyledButton } from '@mantine/core';
import type { Safety } from '../lib/safety';

const FLAGS = { warning: { label: 'Warning', color: 'red' }, watch: { label: 'Look', color: 'yellow' } };

/** A small mark beside a holding with dividend signals, opening to the reasons. Nothing otherwise. */
export default function DividendFlag({ symbol, safety }: { symbol: string; safety?: Safety }) {
  if (safety?.level !== 'warning' && safety?.level !== 'watch') return null;
  const flag = FLAGS[safety.level];

  return (
    <Popover width={260} withArrow shadow="md" position="bottom-start">
      <Popover.Target>
        <UnstyledButton display="block" mt={2} aria-label={`Dividend signals for ${symbol}`}>
          <Badge variant="light" color={flag.color} size="sm" style={{ cursor: 'pointer' }}>
            {flag.label}
          </Badge>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="xs" fw={700} mb={4}>
          {symbol} dividend
        </Text>
        <List size="xs" spacing={2}>
          {safety.concerns.map((c) => (
            <List.Item key={c}>{c}</List.Item>
          ))}
        </List>
      </Popover.Dropdown>
    </Popover>
  );
}
