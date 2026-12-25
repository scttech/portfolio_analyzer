import { Alert, Button, Group, NumberInput, Paper, SimpleGrid, Slider, Stack, Text, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { money } from '../format';
import { loadCache } from '../lib/market';
import { safety } from '../lib/safety';
import type { Holding } from '../lib/types';
import { lines, needed, sliderRange, totals, type Line } from '../lib/whatIf';
import DataTable from './DataTable';
import DividendFlag from './DividendFlag';
import SuggestAdds from './SuggestAdds';
import SymbolLink from './SymbolLink';

const percent = (n: number) => `${(n * 100).toFixed(2)}%`;
const cents = (n: number) => Math.round(n * 100) / 100;

interface Props {
  holdings: Holding[];
  allHoldings: Holding[];
  provider?: 'any' | 'fidelity';
  incomeGoal?: number;
}

/** Tries out balances without touching the holdings. Nothing here is saved. */
export default function YieldWhatIf({ holdings, allHoldings, provider, incomeGoal }: Props) {
  const [target, setTarget] = useState<number | string>('');
  const [changed, setChanged] = useState<Record<string, number | string>>({});
  const [otherYield, setOtherYield] = useState<number | string>('');
  const [otherAmount, setOtherAmount] = useState<number | string>('');
  /** Funds not held that a suggestion brought in. */
  const [outside, setOutside] = useState<Holding[]>([]);
  const extra = outside.filter((o) => !holdings.some((h) => h.symbol === o.symbol));
  const { usable, left } = lines([...holdings, ...extra]);
  const notHeld = new Set(extra.map((h) => h.symbol));
  // Worked out once per change to the holdings, so dragging a slider stays smooth.
  const flags = useMemo(() => {
    const cache = loadCache();
    return new Map(lines([...holdings, ...outside]).usable.map((l) => [l.symbol, safety(cache[l.symbol], l.price)]));
  }, [holdings, outside]);

  if (!usable.length) {
    return <Alert color="blue">Add holdings with a price and a dividend to try out balances.</Alert>;
  }

  const balance = (l: Line) => (l.symbol in changed ? Number(changed[l.symbol]) || 0 : l.value);
  const other = { value: Number(otherAmount) || 0, yield: (Number(otherYield) || 0) / 100 };
  const before = totals(usable);
  const after = totals([...usable.map((l) => ({ value: balance(l), yield: l.yield })), other]);
  const goal = typeof target === 'number' && target > 0 ? target / 100 : undefined;
  const added = after.value - before.value;
  const edited = Object.keys(changed).length > 0 || otherAmount !== '';

  /** The button that tops one line up until the whole reaches the target. */
  function reach(lineYield: number, fill: (extra: number) => void, symbol: string) {
    if (goal === undefined) return '—';
    const extra = needed(after, lineYield, goal);
    if (extra === 0) return 'Reached';
    if (extra === undefined) return 'Yields too little';
    return (
      <Button size="compact-sm" variant="light" aria-label={`Add ${money(extra)} to ${symbol}`} onClick={() => fill(Math.ceil(extra * 100) / 100)}>
        Add {money(extra)}
      </Button>
    );
  }

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="xs">
          Yield what-if
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Type a balance or drag its slider to see what it does to your yield. Your holdings are not changed.
        </Text>
        <Group align="flex-end" mb="md">
          <NumberInput label="Target yield" suffix="%" min={0} max={50} w={140} value={target} onChange={setTarget} />
          {edited && (
            <Button
              variant="default"
              onClick={() => {
                setChanged({});
                setOutside([]);
                setOtherAmount('');
              }}
            >
              Reset balances
            </Button>
          )}
        </Group>
        {goal !== undefined && (
          <Text mt="sm">
            {after.yield >= goal - 1e-6
              ? `These balances reach your ${percent(goal)} target.`
              : `${((goal - after.yield) * 100).toFixed(2)} points short of ${percent(goal)}. Each button below shows how much to add to that holding alone to get there.`}
          </Text>
        )}
      </Paper>

      {/* Stays in view while you work down the page. */}
      <Paper pos="sticky" top={0} p="sm" shadow="md" style={{ zIndex: 10 }}>
        <SimpleGrid cols={3} spacing="xs" role="status">
          {(
            [
              ['Yield', percent(after.yield), `now ${percent(before.yield)}`],
              ['Annual dividend income', money(after.income), `now ${money(before.income)}`],
              ['Balance', money(after.value), Math.abs(added) < 0.005 ? 'no change' : `${money(Math.abs(added))} ${added > 0 ? 'more' : 'less'}`],
            ] as const
          ).map(([label, value, note]) => (
            <div key={label}>
              <Text fz={{ base: 'xs', sm: 'sm' }} c="dimmed">
                {label}
              </Text>
              <Text fz={{ base: 'md', sm: 26 }} fw={700} className="figures">
                {value}
              </Text>
              <Text size="xs" c="dimmed">
                {note}
              </Text>
            </div>
          ))}
        </SimpleGrid>
      </Paper>

      <SuggestAdds
        holdings={holdings}
        allHoldings={allHoldings}
        provider={provider}
        targetText={target}
        onTarget={setTarget}
        defaultIncome={incomeGoal === undefined ? undefined : incomeGoal * 12}
        onApply={(balances, funds) => {
          setChanged(balances);
          setOutside(funds);
          setOtherAmount('');
        }}
      />

      <Paper>
        <DataTable
          rows={usable}
          rowKey={(l) => l.symbol}
          search={(l) => l.symbol}
          searchLabel="Symbol"
          minWidth={420}
          columns={[
            {
              label: 'Symbol',
              value: (l) => l.symbol,
              cell: (l) => (
                <>
                  <SymbolLink symbol={l.symbol} />
                  <DividendFlag symbol={l.symbol} safety={flags.get(l.symbol)} />
                </>
              ),
            },
            { label: 'Yield', right: true, value: (l) => l.yield, cell: (l) => percent(l.yield) },
            {
              label: 'Balance',
              value: (l) => l.value,
              cell: (l) => (
                <>
                <NumberInput
                  aria-label={`What-if balance for ${l.symbol}`}
                  prefix="$"
                  thousandSeparator=","
                  decimalScale={2}
                  allowNegative={false}
                  hideControls
                  w={120}
                  value={l.symbol in changed ? changed[l.symbol] : cents(l.value)}
                  onChange={(v) => setChanged((c) => ({ ...c, [l.symbol]: v }))}
                />
                <Slider
                  mt="xs"
                  w={{ base: 120, sm: 200 }}
                  min={0}
                  {...sliderRange(l.value, before.value, balance(l))}
                  value={balance(l)}
                  onChange={(v) => setChanged((c) => ({ ...c, [l.symbol]: cents(v) }))}
                  label={money}
                  thumbLabel={`What-if balance slider for ${l.symbol}`}
                />
                <Text size="xs" c="dimmed" mt={4}>
                  {notHeld.has(l.symbol) ? 'not held' : `now ${money(l.value)}`}
                </Text>
                </>
              ),
            },
            {
              label: 'To reach target',
              value: (l) => (goal === undefined ? undefined : needed(after, l.yield, goal)),
              cell: (l) => reach(l.yield, (extra) => setChanged((c) => ({ ...c, [l.symbol]: cents(balance(l) + extra) })), l.symbol),
            },
          ]}
        />
        {left.length > 0 && (
          <Text size="sm" c="dimmed" mt="xs">
            Left out for lack of a price or dividend: {left.join(', ')}.
          </Text>
        )}
      </Paper>

      <Paper>
        <Title order={3} size="h4" mb="xs">
          Something you don't hold yet
        </Title>
        <Group align="flex-end">
          <NumberInput label="Its yield" suffix="%" min={0} max={50} w={120} value={otherYield} onChange={setOtherYield} />
          <NumberInput
            label="Amount"
            prefix="$"
            thousandSeparator=","
            decimalScale={2}
            allowNegative={false}
            w={160}
            value={otherAmount}
            onChange={setOtherAmount}
          />
          <Text size="sm" mb={8}>
            {other.yield > 0 && reach(other.yield, (extra) => setOtherAmount(cents(other.value + extra)), 'the other investment')}
          </Text>
        </Group>
        <Slider
          mt="sm"
          maw={400}
          min={0}
          {...sliderRange(0, before.value, other.value)}
          value={other.value}
          onChange={(v) => setOtherAmount(cents(v))}
          label={money}
          thumbLabel="Amount slider for something you do not hold"
        />
        <Text size="sm" c="dimmed" mt="sm">
          A higher yield often comes with more risk of a cut or a falling price. Figures are before taxes and use
          today's dividends.
        </Text>
      </Paper>
    </Stack>
  );
}
