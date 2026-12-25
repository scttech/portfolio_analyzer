import { Alert, Button, Checkbox, Group, List, MultiSelect, NativeSelect, NumberInput, Paper, SegmentedControl, SimpleGrid, Table, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { money } from '../format';
import { loadCache } from '../lib/market';
import { defaultOutside, lookupOutside, OUTSIDE_CHOICES, outsideHoldings, pendingLookups } from '../lib/outsideFunds';
import { safety } from '../lib/safety';
import { allocate, missingData, PREFERENCES, suggestAdds, type Preference } from '../lib/suggestAdds';
import type { Holding } from '../lib/types';
import { usage } from '../lib/usage';
import { lines } from '../lib/whatIf';

interface Props {
  holdings: Holding[];
  /** Every portfolio's holdings, for prices already known. */
  allHoldings: Holding[];
  provider?: 'any' | 'fidelity';
  /** The target yield field's contents, in percent. It is the same field as the one at the top. */
  targetText: number | string;
  onTarget: (v: number | string) => void;
  /** Yearly income to start from, such as the goal set on the Plan tab. */
  defaultIncome?: number;
  /** New balances by symbol, replacing any trial ones, and any funds in them that are not held. */
  onApply: (balances: Record<string, number>, outside: Holding[]) => void;
}

interface Result {
  good: boolean;
  headline: string;
  rows: { symbol: string; change: number; balance: number; share: number; income: number; outside?: boolean }[];
  notes: string[];
}

const names = (list: string[]) => (list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', '));
const share = (v: number | string) => (typeof v === 'number' && v > 0 ? v / 100 : undefined);
const percent = (n: number) => `${(n * 100).toFixed(2)}%`;
const cents = (n: number) => Math.round(n * 100) / 100;

export default function SuggestAdds({ holdings, allHoldings, provider, targetText, onTarget, defaultIncome, onApply }: Props) {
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
  const [outside, setOutside] = useState(false);
  /** The funds chosen, once the starting list has been changed. */
  const [picked, setPicked] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const byIncome = aim === 'income';
  const scratch = byIncome && fromScratch;
  const typed = byIncome ? incomeText : targetText;
  const goal = typeof typed === 'number' && typed > 0 ? (byIncome ? typed : typed / 100) : undefined;
  // Read on each render, so lookups made anywhere show at once.
  const saved = loadCache();
  const held = new Set(holdings.map((h) => h.symbol));
  const chosen = outside ? (picked ?? defaultOutside(provider)).filter((s) => !held.has(s)) : [];
  const extra = outsideHoldings(chosen, holdings, allHoldings, saved);
  const considered = [...holdings, ...extra.ready];
  const gaps = missingData(considered, saved);
  const lookup = pendingLookups(chosen, saved, prefer !== 'yield');
  // Only what matters for the settings chosen.
  const missing = [
    { what: 'Price or dividend (left out altogether)', list: gaps.figures },
    { what: 'What the fund holds (company limit)', list: share(maxCompany) === undefined ? [] : gaps.companies },
    { what: 'Sector (sector limit)', list: share(maxSector) === undefined ? [] : gaps.sectors },
    { what: 'Price history (ranking)', list: prefer === 'yield' ? [] : gaps.history },
  ].filter((m) => m.list.length);

  async function fetchOutside() {
    setBusy(true);
    setMessage(await lookupOutside(lookup.pending, prefer !== 'yield'));
    setBusy(false);
  }

  function run() {
    if (goal === undefined) return;
    const cache = loadCache();
    const { usable } = lines(considered);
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
        ? [`Company or sector data is missing for ${names(r.unchecked)}, so those limits were not fully checked.`]
        : []),
      ...(r.noHistory.length ? [`No price history for ${names(r.noHistory)}, so they were ranked last.`] : []),
    ];

    if (scratch) {
      const r = allocate(considered, cache, { ...rules, income: goal });
      const now = new Map(usable.map((l) => [l.symbol, l.value]));
      const gap = r.total - r.have;
      setResult({
        good: r.complete,
        headline: r.complete
          ? `${money(goal)} a year takes ${money(r.total)} split like this, yielding ${percent(r.yield)}. That is ${
              gap > 0.005 ? `${money(gap)} more than you have` : `within what you have, leaving ${money(-gap)}`
            }.`
          : `The limits only let ${Math.floor(r.placed * 100)}% of the money be placed, so there is no full split. Raise or clear a limit.`,
        rows: r.rows.map((x) => ({ ...x, change: x.balance - now.get(x.symbol)!, outside: !held.has(x.symbol) })),
        notes: [
          ...(r.dropped.length ? [`Not in the split, so their balance is set to zero: ${names(r.dropped)}.`] : []),
          ...(r.complete ? ['Getting there means selling. In a taxable account, selling at a gain can be taxed.'] : []),
          ...caveats(r),
        ],
      });
      if (r.complete) {
        const split = new Map(r.rows.map((x) => [x.symbol, x.balance]));
        onApply(
          Object.fromEntries(usable.map((l) => [l.symbol, cents(split.get(l.symbol) ?? 0)])),
          extra.ready.filter((h) => split.has(h.symbol)),
        );
      }
      return;
    }

    const r = suggestAdds(considered, cache, { ...rules, ...(byIncome ? { income: goal } : { target: goal }) });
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
      rows: r.adds.map((a) => ({ ...a, change: a.amount, outside: !held.has(a.symbol) })),
      notes: caveats(r),
    });
    onApply(
      Object.fromEntries(r.adds.map((a) => [a.symbol, cents(a.balance)])),
      extra.ready.filter((h) => r.adds.some((a) => a.symbol === h.symbol)),
    );
  }

  return (
    <Paper>
      <Title order={3} size="h4" mb="xs">
        Suggest balances for me
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Works out how to split money among your holdings, and other funds if you include them, to reach your goal
        inside these limits. Clear a limit to drop it.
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
      <Checkbox
        label="Also consider dividend funds I don't own"
        checked={outside}
        onChange={(e) => {
          setOutside(e.currentTarget.checked);
          setResult(undefined);
        }}
        mb="sm"
      />
      {outside && (
        <>
          <MultiSelect
            label="Funds to consider"
            description="Examples, not recommendations. Add or remove any."
            data={OUTSIDE_CHOICES.filter((s) => !held.has(s))}
            value={chosen}
            onChange={setPicked}
            searchable
            clearable
            mb="sm"
          />
          {extra.waiting.length > 0 && (
            <Text size="sm" mb="xs">
              Not considered for lack of a saved price and dividend: {names(extra.waiting)}.
              {!lookup.pending.length && ' Looking them up needs an API key, saved under Holdings, Data.'}
            </Text>
          )}
          {lookup.pending.length > 0 && (
            <Group mb="sm">
              <Button variant="default" onClick={fetchOutside} loading={busy}>
                Look up {lookup.pending.length === 1 ? lookup.pending[0] : `${lookup.pending.length} funds`}
              </Button>
              {lookup.requests > 0 && (
                <Text size="sm">
                  About {lookup.requests} Alpha Vantage {lookup.requests === 1 ? 'request' : 'requests'}; {usage().remaining} left today.
                </Text>
              )}
            </Group>
          )}
          <Text size="sm" role="status">
            {message}
          </Text>
        </>
      )}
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
            in most of it for your holdings{outside ? '; the Look up button covers other funds' : ''}.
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
                      <Table.Th scope="row">
                        {x.symbol}
                        {x.outside && (
                          <Text size="xs" c="dimmed">
                            not held
                          </Text>
                        )}
                      </Table.Th>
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
