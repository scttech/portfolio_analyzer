import { Accordion, Alert, Button, Checkbox, Group, List, NativeSelect, NumberInput, Paper, Progress, Radio, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { lazy, Suspense } from 'react';
import { money } from '../format';
import { ACCOUNTS, blendedYield, capitalFor, currentMix, deposit, GOALS, HORIZONS, RISKS, suggest, type Mix, type Profile } from '../lib/allocation';
import { ASSUMED_YIELD, CATEGORIES, CATEGORY_KEYS, categoryOf, examplesFor, type Category } from '../lib/categories';
import { isStock, swapStocks } from '../lib/funds';
import type { MarketCache } from '../lib/market';
import { trailingAnnual } from '../lib/alphaVantage';
import type { Holding, Portfolio } from '../lib/types';

// Loaded on demand with the chart library.
const MixCharts = lazy(() => import('./MixCharts'));

interface Props {
  profile: Profile;
  portfolio: Portfolio;
  allHoldings: Holding[];
  cache: MarketCache;
  onProfile: (p: Profile) => void;
  onCategory: (symbol: string, category: Category | undefined) => void;
  onStock: (symbol: string, stock: boolean) => void;
  onCreate: (picks: { symbol: string; category: Category; amount: number; price?: number }[], keep: Holding[]) => void;
}

const QUESTIONS = [
  ['goal', 'What is this money mainly for?', GOALS],
  ['horizon', 'When will you start needing it?', HORIZONS],
  ['risk', 'If your investments fell 30% in a few months, what would you do?', RISKS],
  ['account', 'What kind of account is it in?', ACCOUNTS],
  ['emergencyFund', 'Do you have emergency savings set aside?', { yes: 'Yes', no: 'Not yet' }],
] as const;

const AMOUNTS = [
  ['monthly', 'Monthly contribution'],
  ['lumpSum', 'Extra cash to invest now'],
  ['incomeTarget', 'Monthly dividend income you want'],
] as const;

/** Price and yield for a symbol, from your holdings or a saved lookup. */
function known(symbol: string, holdings: Holding[], cache: MarketCache) {
  const held = holdings.filter((h) => h.symbol === symbol);
  const price = held.find((h) => h.price !== undefined)?.price ?? cache[symbol]?.price;
  const annual =
    held.find((h) => h.annualDividend !== undefined)?.annualDividend ??
    (cache[symbol]?.payments ? trailingAnnual(cache[symbol].payments) : undefined);
  const yieldPct = price && annual !== undefined ? (annual / price) * 100 : undefined;
  return { price: price ?? (symbol === 'SPAXX' ? 1 : undefined), yieldPct };
}

export default function PlanView({ profile, portfolio, allHoldings, cache, onProfile, onCategory, onStock, onCreate }: Props) {
  const set = (patch: Partial<Profile>) => onProfile({ ...profile, ...patch });
  const result = suggest(profile);
  const current = currentMix(portfolio.holdings);
  const unassignedCount = portfolio.holdings.filter((h) => !categoryOf(h)).length;
  const sorted = [...portfolio.holdings].sort((a, b) => Number(!!categoryOf(a)) - Number(!!categoryOf(b)));

  const provider = profile.provider ?? 'any';
  const swap = profile.approach === 'swap';
  const pick = (k: Category) => {
    const options = examplesFor(k, provider);
    const chosen = profile.picks?.[k];
    return chosen && options.includes(chosen) ? chosen : options[0];
  };
  const info = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, known(pick(k), allHoldings, cache)])) as Record<
    Category,
    ReturnType<typeof known>
  >;
  const yields = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, info[k].yieldPct ?? ASSUMED_YIELD[k]])) as Mix;

  const newMoney = profile.lumpSum || profile.monthly || 0;
  const split = result && deposit(newMoney, current.values, result.mix);
  const planTotal = current.total + current.unassigned + (profile.lumpSum ?? 0);
  const moved = result && swap ? swapStocks(portfolio.holdings, result.mix, profile.lumpSum) : undefined;
  const yieldPct = result && blendedYield(result.mix, yields);
  const needed = profile.incomeTarget && yieldPct ? capitalFor(profile.incomeTarget, yieldPct) : undefined;
  const neededIfLower = profile.incomeTarget && yieldPct ? capitalFor(profile.incomeTarget, yieldPct - 1) : undefined;

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="sm">
          About you
        </Title>
        <Stack>
          {QUESTIONS.map(([key, label, options]) => (
            <Radio.Group
              key={key}
              label={label}
              value={profile[key] ?? null}
              onChange={(v) => set({ [key]: v } as Partial<Profile>)}
            >
              <Group mt={6}>
                {Object.entries(options).map(([value, text]) => (
                  <Radio key={value} value={value} label={text} />
                ))}
              </Group>
            </Radio.Group>
          ))}
          <Radio.Group
            label="Which funds should the examples favor?"
            value={provider}
            // Switching starts again from that list's first choices.
            onChange={(v) => set({ provider: v as Profile['provider'], picks: undefined })}
          >
            <Group mt={6}>
              <Radio value="any" label="Any provider" />
              <Radio value="fidelity" label="Fidelity ETFs" />
            </Group>
          </Radio.Group>
          <Radio.Group
            label="How should a potential portfolio be built?"
            value={profile.approach ?? 'replace'}
            onChange={(v) => set({ approach: v as Profile['approach'] })}
          >
            <Group mt={6}>
              <Radio value="replace" label="Replace everything with the example funds" />
              <Radio value="swap" label="Keep my funds, move individual stocks into ETFs" />
            </Group>
          </Radio.Group>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            {AMOUNTS.map(([key, label]) => (
              <NumberInput
                key={key}
                label={label}
                prefix="$"
                thousandSeparator=","
                min={0}
                allowNegative={false}
                hideControls
                value={profile[key] ?? ''}
                onChange={(v) => set({ [key]: typeof v === 'number' ? v : undefined })}
              />
            ))}
          </SimpleGrid>
        </Stack>
      </Paper>

      {!result || !split ? (
        <Alert color="blue">Answer the first three questions to see a suggested mix.</Alert>
      ) : (
        <>
          <Paper>
            <Title order={2} size="h3" mb="xs">
              Suggested mix
            </Title>
            <Text size="sm" c="dimmed" mb="sm">
              An illustration from simple rules, not financial advice. It does not know your full situation.
            </Text>
            <List size="sm" spacing={4}>
              {result.reasons.map((r) => (
                <List.Item key={r}>{r}</List.Item>
              ))}
            </List>
            <Suspense fallback={<Text mt="md">Loading charts…</Text>}>
              <MixCharts
                suggested={result.mix}
                current={
                  Object.fromEntries(
                    CATEGORY_KEYS.map((k) => [k, current.total ? (current.values[k] / current.total) * 100 : 0]),
                  ) as Mix
                }
              />
            </Suspense>
            <Table.ScrollContainer minWidth={720} mt="md">
              <Table verticalSpacing="sm" className="figures">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Category</Table.Th>
                    <Table.Th w={220}>Suggested / yours now</Table.Th>
                    <Table.Th ta="right">{newMoney ? `Next ${money(newMoney)}` : 'Next deposit'}</Table.Th>
                    {swap && <Table.Th ta="right">From stocks</Table.Th>}
                    <Table.Th>Example fund</Table.Th>
                    <Table.Th ta="right">Yield</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {CATEGORY_KEYS.map((k) => {
                    const now = current.total ? (current.values[k] / current.total) * 100 : 0;
                    return (
                      <Table.Tr key={k}>
                        <Table.Th scope="row">{CATEGORIES[k]}</Table.Th>
                        <Table.Td>
                          <Progress value={result.mix[k]} aria-label={`Suggested ${CATEGORIES[k]}`} />
                          <Progress value={now} color="gray" mt={4} aria-label={`Current ${CATEGORIES[k]}`} />
                          <Text size="xs">
                            {result.mix[k]}% suggested, {now.toFixed(0)}% now
                          </Text>
                        </Table.Td>
                        <Table.Td ta="right">{newMoney ? money(split[k]) : '—'}</Table.Td>
                        {moved && <Table.Td ta="right">{money(moved.amounts[k])}</Table.Td>}
                        <Table.Td>
                          <NativeSelect
                            aria-label={`Example fund for ${CATEGORIES[k]}`}
                            value={pick(k)}
                            data={examplesFor(k, provider)}
                            onChange={(e) => set({ picks: { ...profile.picks, [k]: e.currentTarget.value } })}
                          />
                        </Table.Td>
                        <Table.Td ta="right">
                          {yields[k].toFixed(1)}%
                          <Text size="xs" c="dimmed">
                            {info[k].yieldPct === undefined ? 'assumed' : 'your data'}
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            <Text size="sm" c="dimmed" mt="xs">
              Example funds are common starting points, not recommendations. Check their costs and holdings yourself.
              {provider === 'fidelity' &&
                ' FELC, FENI and FBND are actively managed and can cost more than index funds. Fidelity has no total US market ETF.'}
              {current.unassigned > 0 && ` ${money(current.unassigned)} in holdings without a category is left out of "now".`}
              {current.unpriced > 0 && ` Holdings without a price are left out: ${current.unpriced}.`}
            </Text>
            {moved && (
              <Alert color="blue" mt="md" title={`Individual stocks: ${moved.stocks.length}`}>
                <Text size="sm">
                  Worth {money(moved.value)} and paying {money(moved.income)} a year. The potential portfolio sells them
                  and keeps your {moved.keep.length - moved.unpriced} other holdings.
                  {moved.unpriced > 0 && ` Stocks without a price are kept: ${moved.unpriced}.`}
                </Text>
                <Text size="sm" mt="xs">
                  Estimated gain on these stocks: {money(moved.gain)}
                  {moved.noCost > 0 && ` (no cost basis for ${moved.noCost})`}.
                  {profile.account !== 'sheltered' &&
                    ' In a taxable account, selling at a gain can mean a tax bill. Check before acting.'}
                </Text>
              </Alert>
            )}
            <Group mt="md">
              <Button
                disabled={planTotal <= 0}
                onClick={() =>
                  onCreate(
                    CATEGORY_KEYS.map((k) => ({
                      symbol: pick(k),
                      category: k,
                      amount: moved ? moved.amounts[k] : (planTotal * result.mix[k]) / 100,
                      price: info[k].price,
                    })).filter((x) => x.amount >= 1),
                    moved?.keep ?? [],
                  )
                }
              >
                Create potential portfolio
              </Button>
              <Text size="sm">
                {planTotal <= 0
                  ? 'Add holdings or extra cash first.'
                  : moved
                    ? `Moves ${money(moved.value + (profile.lumpSum ?? 0))} into ETFs: stock value plus any extra cash.`
                    : `Invests ${money(planTotal)}: your portfolio plus any extra cash.`}
              </Text>
            </Group>
          </Paper>

          <Paper>
            <Title order={2} size="h3" mb="xs">
              Income goal
            </Title>
            {needed === undefined ? (
              <Text size="sm">Enter the monthly dividend income you want to see what it would take.</Text>
            ) : (
              <>
                <Text>
                  At about <b>{yieldPct!.toFixed(2)}%</b> yield, {money(profile.incomeTarget!)} a month needs about{' '}
                  <b>{money(needed)}</b>.
                  {planTotal > 0 && ` You have ${money(planTotal)}, so ${money(Math.max(needed - planTotal, 0))} more.`}
                </Text>
                <Text size="sm" c="dimmed" mt="xs">
                  {neededIfLower !== undefined && `If the yield is one point lower, it takes ${money(neededIfLower)}. `}
                  Before taxes and inflation. Yields change and dividends can be cut.
                </Text>
              </>
            )}
          </Paper>
        </>
      )}

      <Accordion variant="contained">
        <Accordion.Item value="stocks">
          <Accordion.Control>Individual stocks ({portfolio.holdings.filter(isStock).length})</Accordion.Control>
          <Accordion.Panel>
            <Text size="sm" c="dimmed" mb="sm">
              Checked holdings are treated as individual stocks. This is a guess from the symbol and name, so correct any
              that are wrong.
            </Text>
            <SimpleGrid cols={{ base: 2, xs: 3, md: 5 }}>
              {[...portfolio.holdings]
                .filter((h) => !h.cash)
                .sort((a, b) => a.symbol.localeCompare(b.symbol))
                .map((h) => (
                  <Checkbox
                    key={h.id}
                    label={h.symbol}
                    title={h.name}
                    checked={isStock(h)}
                    onChange={(e) => onStock(h.symbol, e.currentTarget.checked)}
                  />
                ))}
            </SimpleGrid>
          </Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value="categories">
          <Accordion.Control>
            Holding categories{unassignedCount > 0 && ` (without a category: ${unassignedCount})`}
          </Accordion.Control>
          <Accordion.Panel>
            <Text size="sm" c="dimmed" mb="sm">
              Common funds are filled in. Choose a category for other holdings in "{portfolio.name}".
            </Text>
            <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }}>
              {sorted.map((h) => (
                <NativeSelect
                  key={h.id}
                  label={h.symbol}
                  disabled={h.cash}
                  value={categoryOf(h) ?? ''}
                  onChange={(e) => onCategory(h.symbol, (e.currentTarget.value || undefined) as Category | undefined)}
                  data={[{ value: '', label: '(none)' }, ...CATEGORY_KEYS.map((k) => ({ value: k, label: CATEGORIES[k] }))]}
                />
              ))}
            </SimpleGrid>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Stack>
  );
}
