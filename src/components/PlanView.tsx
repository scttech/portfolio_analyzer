import { Accordion, Alert, Button, Group, List, NativeSelect, NumberInput, Paper, Progress, Radio, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { lazy, Suspense } from 'react';
import { money } from '../format';
import { ACCOUNTS, blendedYield, capitalFor, currentMix, deposit, GOALS, HORIZONS, RISKS, suggest, type Mix, type Profile } from '../lib/allocation';
import { ASSUMED_YIELD, CATEGORIES, CATEGORY_KEYS, categoryOf, EXAMPLES, type Category } from '../lib/categories';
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
  onCreate: (picks: { symbol: string; category: Category; amount: number; price?: number }[]) => void;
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
  return { price: price ?? (EXAMPLES.cash[0] === symbol ? 1 : undefined), yieldPct };
}

export default function PlanView({ profile, portfolio, allHoldings, cache, onProfile, onCategory, onCreate }: Props) {
  const set = (patch: Partial<Profile>) => onProfile({ ...profile, ...patch });
  const result = suggest(profile);
  const current = currentMix(portfolio.holdings);
  const unassignedCount = portfolio.holdings.filter((h) => !categoryOf(h)).length;
  const sorted = [...portfolio.holdings].sort((a, b) => Number(!!categoryOf(a)) - Number(!!categoryOf(b)));

  const pick = (k: Category) => profile.picks?.[k] ?? EXAMPLES[k][0];
  const info = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, known(pick(k), allHoldings, cache)])) as Record<
    Category,
    ReturnType<typeof known>
  >;
  const yields = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, info[k].yieldPct ?? ASSUMED_YIELD[k]])) as Mix;

  const newMoney = profile.lumpSum || profile.monthly || 0;
  const split = result && deposit(newMoney, current.values, result.mix);
  const planTotal = current.total + current.unassigned + (profile.lumpSum ?? 0);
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
                        <Table.Td>
                          <NativeSelect
                            aria-label={`Example fund for ${CATEGORIES[k]}`}
                            value={pick(k)}
                            data={EXAMPLES[k]}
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
              {current.unassigned > 0 && ` ${money(current.unassigned)} in holdings without a category is left out of "now".`}
              {current.unpriced > 0 && ` Holdings without a price are left out: ${current.unpriced}.`}
            </Text>
            <Group mt="md">
              <Button
                disabled={planTotal <= 0}
                onClick={() =>
                  onCreate(
                    CATEGORY_KEYS.filter((k) => result.mix[k] > 0).map((k) => ({
                      symbol: pick(k),
                      category: k,
                      amount: (planTotal * result.mix[k]) / 100,
                      price: info[k].price,
                    })),
                  )
                }
              >
                Create potential portfolio
              </Button>
              <Text size="sm">
                {planTotal > 0
                  ? `Invests ${money(planTotal)}: your portfolio plus any extra cash.`
                  : 'Add holdings or extra cash first.'}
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
