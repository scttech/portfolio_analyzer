import { Accordion, Alert, Box, Button, Checkbox, Group, List, NativeSelect, NumberInput, Paper, Progress, Radio, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { lazy, Suspense, useState } from 'react';
import { money } from '../format';
import DataTable from './DataTable';
import { ACCOUNT_TYPES, TAX_NOTES, withAccount } from '../lib/accounts';
import DividendCheck from './DividendCheck';
import PlanDividends from './PlanDividends';
import { ACCOUNTS, blendedYield, capitalFor, currentMix, deposit, GOALS, HORIZONS, ownMix, RISKS, roundTo100, suggest, targetMix, type Mix, type Profile } from '../lib/allocation';
import { ASSUMED_YIELD, CATEGORIES, CATEGORY_KEYS, categoryOf, examplesFor, type Category } from '../lib/categories';
import { isStock, swapStocks } from '../lib/funds';
import { mergeCaches, type MarketCache } from '../lib/market';
import { known } from '../lib/newMoney';
import { safety, type Level } from '../lib/safety';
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

export default function PlanView({ profile, portfolio, allHoldings, cache: savedCache, onProfile, onCategory, onStock, onCreate }: Props) {
  // Lookups made here are laid over the saved ones, so they show at once.
  const [fetched, setFetched] = useState<MarketCache>({});
  const cache = mergeCaches(savedCache, fetched);
  const flagged = (level: Level) =>
    portfolio.holdings.filter((h) => isStock(h) && safety(cache[h.symbol], h.price)?.level === level).map((h) => h.symbol);
  const set = (patch: Partial<Profile>) => onProfile({ ...profile, ...patch });
  const account = portfolio.account;
  // For advice about taxes; saved answers stay as they were.
  const effective = withAccount(profile, account);
  const result = targetMix(effective);
  const suggestion = suggest(effective);
  const useOwn = profile.targetSource === 'own';
  const own = ownMix(profile);
  const targetLabel = useOwn ? 'Target' : 'Suggested';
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

  const nowShare = (k: Category) => (current.total ? (current.values[k] / current.total) * 100 : 0);
  const newMoney = profile.lumpSum || profile.monthly || 0;
  const split = result && deposit(newMoney, current.values, result.mix);
  const currentPercents = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, nowShare(k)])) as Mix;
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
          {QUESTIONS.map(([key, label, options]) =>
            key === 'account' && account ? (
              <Text key={key} size="sm">
                <b>{ACCOUNT_TYPES[account]} account.</b> {TAX_NOTES[account]} Change the type at the top of the page.
              </Text>
            ) : (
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
            ),
          )}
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

      <Paper>
        <Title order={2} size="h3" mb="sm">
          Target mix
        </Title>
        <Radio.Group
          label="Which mix should the plan aim for?"
          value={profile.targetSource ?? 'suggested'}
          onChange={(v) =>
            set({
              targetSource: v as Profile['targetSource'],
              // A first switch starts from the suggestion rather than from nothing.
              ...(v === 'own' && !profile.target && { target: suggestion?.mix ?? {} }),
            })
          }
        >
          <Group mt={6}>
            <Radio value="suggested" label="The suggestion from my answers" />
            <Radio value="own" label="My own percentages" />
          </Group>
        </Radio.Group>
        {useOwn && (
          <>
            <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }} mt="md">
              {CATEGORY_KEYS.map((k) => (
                <NumberInput
                  key={k}
                  label={CATEGORIES[k]}
                  suffix="%"
                  min={0}
                  max={100}
                  clampBehavior="strict"
                  allowNegative={false}
                  allowDecimal={false}
                  hideControls
                  value={profile.target?.[k] ?? ''}
                  onChange={(v) => set({ target: { ...profile.target, [k]: typeof v === 'number' ? v : undefined } })}
                />
              ))}
            </SimpleGrid>
            <Text role="status" mt="sm" c={own.total === 100 ? undefined : 'red'}>
              Total: <b>{own.total}%</b>
              {own.total < 100 && `. Add ${100 - own.total}% to reach 100%.`}
              {own.total > 100 && `. Remove ${own.total - 100}% to get to 100%.`}
            </Text>
            <Group mt="sm">
              <Button variant="default" disabled={!suggestion} onClick={() => set({ target: suggestion!.mix })}>
                Copy the suggestion
              </Button>
              <Button
                variant="default"
                disabled={!current.total}
                onClick={() => set({ target: roundTo100(currentPercents) })}
              >
                Copy what I have now
              </Button>
            </Group>
          </>
        )}
      </Paper>

      {!result || !split ? (
        <Alert color="blue">
          {useOwn
            ? 'Make your percentages add to 100% to see the plan.'
            : 'Answer the first three questions, or set your own percentages, to see a plan.'}
        </Alert>
      ) : (
        <>
          <Paper>
            <Title order={2} size="h3" mb="xs">
              {result.own ? 'Your target mix' : 'Suggested mix'}
            </Title>
            <Text size="sm" c="dimmed" mb="sm">
              {result.own
                ? 'These are your percentages. The app does not judge whether they suit you, and nothing here is financial advice.'
                : 'An illustration from simple rules, not financial advice. It does not know your full situation.'}
            </Text>
            <List size="sm" spacing={4}>
              {result.reasons.map((r) => (
                <List.Item key={r}>{r}</List.Item>
              ))}
            </List>
            <Suspense fallback={<Text mt="md">Loading charts…</Text>}>
              <MixCharts label={targetLabel} target={result.mix} current={currentPercents} />
            </Suspense>
            <Box mt="md">
              <DataTable
                rows={CATEGORY_KEYS}
                rowKey={(k) => k}
                minWidth={720}
                columns={[
                  { label: 'Category', value: (k) => CATEGORIES[k], cell: (k) => CATEGORIES[k] },
                  {
                    label: `${targetLabel} / yours now`,
                    width: 220,
                    value: (k) => result.mix[k],
                    cell: (k) => (
                      <>
                        <Progress value={result.mix[k]} aria-label={`${targetLabel} ${CATEGORIES[k]}`} />
                        <Progress value={nowShare(k)} color="gray" mt={4} aria-label={`Current ${CATEGORIES[k]}`} />
                        <Text size="xs">
                          {result.mix[k]}% {targetLabel.toLowerCase()}, {nowShare(k).toFixed(0)}% now
                        </Text>
                      </>
                    ),
                  },
                  {
                    label: newMoney ? `Next ${money(newMoney)}` : 'Next deposit',
                    right: true,
                    value: (k) => split[k],
                    cell: (k) => (newMoney ? money(split[k]) : '—'),
                  },
                  ...(moved
                    ? [{ label: 'From stocks', right: true, value: (k: Category) => moved.amounts[k], cell: (k: Category) => money(moved.amounts[k]) }]
                    : []),
                  {
                    label: 'Example fund',
                    value: (k) => pick(k),
                    width: 220,
                    cell: (k) => (
                      <>
                        <NativeSelect
                          aria-label={`Example fund for ${CATEGORIES[k]}`}
                          value={pick(k)}
                          data={examplesFor(k, provider)}
                          onChange={(e) => set({ picks: { ...profile.picks, [k]: e.currentTarget.value } })}
                          mb={k === 'cash' ? 0 : 6}
                        />
                        {k !== 'cash' && <DividendCheck entry={cache[pick(k)]} price={info[k].price} stock={false} />}
                      </>
                    ),
                  },
                  {
                    label: 'Yield',
                    right: true,
                    value: (k) => yields[k],
                    cell: (k) => (
                      <>
                        {yields[k].toFixed(1)}%
                        <Text size="xs" c="dimmed">
                          {info[k].yieldPct === undefined ? 'assumed' : 'your data'}
                        </Text>
                      </>
                    ),
                  },
                ]}
              />
            </Box>
            <Text size="sm" c="dimmed" mt="xs">
              Example funds are common starting points, not recommendations. Check their costs and holdings yourself.
              {provider === 'fidelity' &&
                ' FELC, FENI and FBND are actively managed and can cost more than index funds. Fidelity has no total US market ETF.'}
              {current.unassigned > 0 && ` ${money(current.unassigned)} in holdings without a category is left out of "now".`}
              {current.unpriced > 0 && ` Holdings without a price are left out: ${current.unpriced}.`}
              {' '}The dividend check under each fund looks at past payments and prices; no signal does not mean a
              dividend is safe.
            </Text>
            <PlanDividends
              symbols={CATEGORY_KEYS.filter((k) => k !== 'cash').map(pick)}
              cache={cache}
              onCache={setFetched}
            />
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
                  {effective.account !== 'sheltered' &&
                    ' In a taxable account, selling at a gain can mean a tax bill. Check before acting.'}
                </Text>
                {(flagged('warning').length > 0 || flagged('watch').length > 0) && (
                  <Text size="sm" mt="xs">
                    {flagged('warning').length > 0 && `Dividend warning signs: ${flagged('warning').join(', ')}. `}
                    {flagged('watch').length > 0 && `Worth a look: ${flagged('watch').join(', ')}. `}
                    The Dividends tab gives the reasons.
                  </Text>
                )}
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
