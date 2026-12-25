import { Alert, Button, Checkbox, List, NativeSelect, NumberInput, Paper, SegmentedControl, SimpleGrid, Table, Text, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { money } from '../format';
import { loadCache } from '../lib/market';
import { safety } from '../lib/safety';
import { allocate, missingData, PREFERENCES, suggestAdds, type Preference } from '../lib/suggestAdds';
import type { Holding } from '../lib/types';
import { lines } from '../lib/whatIf';

interface Props {
  holdings: Holding[];
  /** The target yield field's contents, in percent. It is the same field as the one at the top. */
  targetText: number | string;
  onTarget: (v: number | string) => void;
  /** Yearly income to start from, such as the goal set on the Plan tab. */
  defaultIncome?: number;
  /** New balances by symbol, replacing any trial ones. */
  onApply: (balances: Record<string, number>) => void;
}

interface Result {
  good: boolean;
  headline: string;
  rows: { symbol: string; change: number; balance: number; share: number; income: number }[];
  notes: string[];
}

const names = (list: string[]) => (list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', '));
const share = (v: number | string) => (typeof v === 'number' && v > 0 ? v / 100 : undefined);
const percent = (n: number) => `${(n * 100).toFixed(2)}%`;
const cents = (n: number) => Math.round(n * 100) / 100;

export default function SuggestAdds({ holdings, targetText, onTarget, defaultIncome, onApply }: Props) {
  const [aim, setAim] = useState<'income' | 'yield'>('income');
  const [incomeText, setIncome] = useState<number | string>(defaultIncome ?? '');
  const [fromScratch, setFromScratch] = useState(false);
  const [prefer, setPrefer] = useState<Preference>('yield');
  const [maxHolding, setMaxHolding] = useState<number | string>(20);
  const [maxCompany, setMaxCompany] = useState<number | string>(10);
  const [maxSector, setMaxSector] = useState<number | string>(30);
  const [budget, setBudget] = useState<number | string>('');
  const [skipFlagged, setSkipFlagged] = useState(true);
  const [result, setResult] = useState<Result>();

  const byIncome = aim === 'income';
  const scratch = byIncome && fromScratch;
  const typed = byIncome ? incomeText : targetText;
  const goal = typeof typed === 'number' && typed > 0 ? (byIncome ? typed : typed / 100) : undefined;
  const gaps = useMemo(() => missingData(holdings, loadCache()), [holdings]);
  // Only what matters for the settings chosen.
  const missing = [
    { what: 'Price or dividend (left out altogether)', list: gaps.figures },
    { what: 'What the fund holds (company limit)', list: share(maxCompany) === undefined ? [] : gaps.companies },
    { what: 'Sector (sector limit)', list: share(maxSector) === undefined ? [] : gaps.sectors },
    { what: 'Price history (ranking)', list: prefer === 'yield' ? [] : gaps.history },
  ].filter((m) => m.list.length);

  function run() {
    if (goal === undefined) return;
    const cache = loadCache();
    const { usable } = lines(holdings);
    const flagged = usable.filter((l) => safety(cache[l.symbol], l.price)?.level === 'warning').map((l) => l.symbol);
    const rules = {
      prefer,
      maxHolding: share(maxHolding),
      maxCompany: share(maxCompany),
      maxSector: share(maxSector),
      budget: typeof budget === 'number' && budget > 0 ? budget : undefined,
      skip: skipFlagged ? new Set(flagged) : undefined,
    };
    const caveats = (r: { blocked: string[]; unchecked: string[]; noHistory: string[] }) => [
      ...(r.blocked.length
        ? [`Held back by ${r.blocked.slice(0, 4).join(', ')}${r.blocked.length > 4 ? ` and ${r.blocked.length - 4} more` : ''}.`]
        : []),
      ...(r.unchecked.length
        ? [`Company or sector data is missing for ${names(r.unchecked)}, so those limits were not fully checked. Fetch everything under Holdings, Data fills this in.`]
        : []),
      ...(r.noHistory.length ? [`No price history for ${names(r.noHistory)}, so they were ranked last.`] : []),
    ];

    if (scratch) {
      const r = allocate(holdings, cache, { ...rules, income: goal });
      const now = new Map(usable.map((l) => [l.symbol, l.value]));
      const gap = r.total - r.have;
      setResult({
        good: r.complete,
        headline: r.complete
          ? `${money(goal)} a year takes ${money(r.total)} split like this, yielding ${percent(r.yield)}. That is ${
              gap > 0.005 ? `${money(gap)} more than you have` : `within what you have, leaving ${money(-gap)}`
            }.`
          : `The limits only let ${Math.floor(r.placed * 100)}% of the money be placed, so there is no full split. Raise or clear a limit.`,
        rows: r.rows.map((x) => ({ ...x, change: x.balance - now.get(x.symbol)! })),
        notes: [
          ...(r.dropped.length ? [`Not in the split, so their balance is set to zero: ${names(r.dropped)}.`] : []),
          ...(r.complete ? ['Getting there means selling. In a taxable account, selling at a gain can be taxed.'] : []),
          ...caveats(r),
        ],
      });
      if (r.complete) {
        const split = new Map(r.rows.map((x) => [x.symbol, x.balance]));
        onApply(Object.fromEntries(usable.map((l) => [l.symbol, cents(split.get(l.symbol) ?? 0)])));
      }
      return;
    }

    const r = suggestAdds(holdings, cache, { ...rules, ...(byIncome ? { income: goal } : { target: goal }) });
    const wanted = byIncome ? `${money(goal)} a year` : percent(goal);
    const got = byIncome ? `${money(r.income)} a year` : percent(r.yield);
    setResult({
      good: r.reached,
      headline: r.reached
        ? r.adds.length
          ? `Adding ${money(r.spent)} reaches ${wanted}:`
          : `Your holdings already reach ${wanted}.`
        : !r.candidates
          ? byIncome
            ? 'No holding you can add to pays a dividend.'
            : `No holding you can add to yields more than ${wanted}.`
          : r.adds.length
            ? `The limits allow ${money(r.spent)}, which reaches ${got} of ${wanted}:`
            : 'The limits leave no room to add anything.',
      rows: r.adds.map((a) => ({ ...a, change: a.amount })),
      notes: caveats(r),
    });
    onApply(Object.fromEntries(r.adds.map((a) => [a.symbol, cents(a.balance)])));
  }

  return (
    <Paper>
      <Title order={3} size="h4" mb="xs">
        Suggest balances for me
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Works out how to split money among the holdings you already have to reach your goal, inside these limits. Clear
        a limit to drop it.
      </Text>
      <SegmentedControl
        aria-label="Aim for"
        mb="sm"
        value={aim}
        onChange={(v) => {
          setAim(v as typeof aim);
          setResult(undefined);
        }}
        data={[
          { value: 'income', label: 'Yearly income' },
          { value: 'yield', label: 'Yield' },
        ]}
      />
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} mb="sm">
        {byIncome ? (
          <NumberInput
            label="Yearly dividend income you want"
            description={goal === undefined ? 'Needed to suggest' : `${money(goal / 12)} a month`}
            withAsterisk
            prefix="$"
            thousandSeparator=","
            allowNegative={false}
            value={incomeText}
            onChange={setIncome}
            error={goal === undefined}
          />
        ) : (
          <NumberInput
            label="Target yield"
            description="Needed to suggest"
            withAsterisk
            suffix="%"
            min={0}
            max={50}
            value={targetText}
            onChange={onTarget}
            error={goal === undefined}
          />
        )}
        {byIncome && (
          <NativeSelect
            label="How to get there"
            description="Selling is only assumed if you say so"
            value={fromScratch ? 'scratch' : 'add'}
            onChange={(e) => setFromScratch(e.currentTarget.value === 'scratch')}
            data={[
              { value: 'add', label: 'Add new money' },
              { value: 'scratch', label: 'Reallocate everything' },
            ]}
          />
        )}
        <NativeSelect
          label="Which to favor"
          value={prefer}
          onChange={(e) => setPrefer(e.currentTarget.value as Preference)}
          data={Object.entries(PREFERENCES).map(([value, label]) => ({ value, label }))}
        />
        {!scratch && (
          <NumberInput label="Most new money" placeholder="No limit" prefix="$" thousandSeparator="," allowNegative={false} value={budget} onChange={setBudget} />
        )}
        <NumberInput label="Most in one holding" suffix="%" min={0} max={100} value={maxHolding} onChange={setMaxHolding} />
        <NumberInput label="Most in one company" description="Counting what funds hold" suffix="%" min={0} max={100} value={maxCompany} onChange={setMaxCompany} />
        <NumberInput label="Most in one sector" description="Counting what funds hold" suffix="%" min={0} max={100} value={maxSector} onChange={setMaxSector} />
      </SimpleGrid>
      <Checkbox label="Skip holdings with dividend warnings" checked={skipFlagged} onChange={(e) => setSkipFlagged(e.currentTarget.checked)} mb="sm" />
      {missing.length > 0 && (
        <Alert color="blue" mb="sm" title="Some information is missing">
          <List size="sm">
            {missing.map((m) => (
              <List.Item key={m.what}>
                {m.what}: {names(m.list)}
              </List.Item>
            ))}
          </List>
          <Text size="sm" mt="xs">
            Suggest still works without it, but the result is less reliable. Fetch everything under Holdings, Data fills
            in most of it.
          </Text>
        </Alert>
      )}
      {goal === undefined && (
        <Alert color="orange" mb="sm">
          <Text size="sm" fw={700}>
            Enter {byIncome ? 'the yearly income you want' : 'a target yield'} above to turn on Suggest.
          </Text>
        </Alert>
      )}
      <Button onClick={run} disabled={goal === undefined}>
        Suggest
      </Button>

      {result && (
        <Alert mt="md" color={result.good ? 'teal' : 'yellow'} role="status">
          <Text size="sm" mb="xs">
            {result.headline}
          </Text>
          {result.rows.length > 0 && (
            <Table.ScrollContainer minWidth={420}>
              <Table className="figures">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Holding</Table.Th>
                    <Table.Th ta="right">Change</Table.Th>
                    <Table.Th ta="right">Balance</Table.Th>
                    <Table.Th ta="right">Share</Table.Th>
                    <Table.Th ta="right">Yearly income</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {result.rows.map((x) => (
                    <Table.Tr key={x.symbol}>
                      <Table.Th scope="row">{x.symbol}</Table.Th>
                      <Table.Td ta="right">
                        {x.change > 0 ? '+' : ''}
                        {money(x.change)}
                      </Table.Td>
                      <Table.Td ta="right">{money(x.balance)}</Table.Td>
                      <Table.Td ta="right">{(x.share * 100).toFixed(1)}%</Table.Td>
                      <Table.Td ta="right">{money(x.income)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {result.notes.map((n) => (
            <Text key={n} size="sm" mt="xs">
              {n}
            </Text>
          ))}
        </Alert>
      )}
      <Text size="sm" c="dimmed" mt="sm">
        A rule-of-thumb starting point, not advice. Income uses today's dividends before taxes. Past returns and swings
        cover about two years and do not predict the future.
      </Text>
    </Paper>
  );
}
