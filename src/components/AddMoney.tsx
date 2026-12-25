import { Alert, Button, Checkbox, Group, NativeSelect, NumberInput, Paper, Radio, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { money, number } from '../format';
import DataTable from './DataTable';
import DividendCheck from './DividendCheck';
import SymbolLink from './SymbolLink';
import { LimitError } from '../lib/alphaVantage';
import { currentMix, ownMix, targetMix, type Profile } from '../lib/allocation';
import { loadApiKey, loadMassiveKey } from '../lib/apiKey';
import { afterMassive, updateFromMassive } from '../lib/massive';
import { CATEGORIES, CATEGORY_KEYS, type Category } from '../lib/categories';
import { dividendSteps, lookupDividends } from '../lib/dividendLookup';
import { countRequests, loadCache, mergeCaches, refresh, saveCache, type MarketCache } from '../lib/market';
import { lookupEarnings, needsEarnings } from '../lib/payout';
import { safety } from '../lib/safety';
import { candidates, known, purchases, type Aim, type Fund, type Purchase } from '../lib/newMoney';
import { summarize } from '../lib/portfolio';
import type { Holding } from '../lib/types';
import { markExhausted, recordRequest, usage } from '../lib/usage';

interface Props {
  profile: Profile;
  holdings: Holding[];
  allHoldings: Holding[];
  onCreate: (purchases: Purchase[]) => void;
}

export default function AddMoney({ profile, holdings, allHoldings, onCreate }: Props) {
  const [amount, setAmount] = useState<number | undefined>(profile.lumpSum || profile.monthly || 1000);
  const [aim, setAim] = useState<Aim>('mix');
  const [wholeShares, setWholeShares] = useState(false);
  const [chosen, setChosen] = useState<Partial<Record<Category, string>>>({});
  const [cache, setCache] = useState(loadCache);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const result = targetMix(profile);

  if (!result) {
    return (
      <Alert color="blue">
        {profile.targetSource === 'own'
          ? `Your own target adds to ${ownMix(profile).total}%. Make it 100% on the Plan tab first.`
          : 'Answer the first three questions or set your own target on the Plan tab first. New money is steered toward that mix.'}
      </Alert>
    );
  }

  const provider = profile.provider ?? 'any';
  const options = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, candidates(k, holdings, provider)])) as Record<
    Category,
    ReturnType<typeof candidates>
  >;
  const funds = Object.fromEntries(
    CATEGORY_KEYS.map((k): [Category, Fund] => {
      const { owned, all } = options[k];
      const picked = chosen[k] ?? owned[0] ?? profile.picks?.[k];
      const symbol = picked && all.includes(picked) ? picked : all[0];
      return [k, { symbol, ...known(symbol, allHoldings, cache) }];
    }),
  ) as Record<Category, Fund>;

  const current = currentMix(holdings);
  const { list, leftover } = purchases(amount ?? 0, current.values, result.mix, funds, { aim, wholeShares });
  const spent = list.reduce((s, p) => s + p.amount, 0);
  const added = list.reduce((s, p) => s + p.yearlyIncome, 0);
  const income = summarize(holdings).income;
  const after = current.total + spent;
  const share = (value: number, total: number) => `${total ? Math.round((value / total) * 100) : 0}%`;
  const afterValue = (k: Category) =>
    current.values[k] + list.filter((p) => p.category === k).reduce((s, p) => s + p.amount, 0);
  const isMine = (symbol: string) => CATEGORY_KEYS.some((k) => options[k].stocks.includes(symbol));
  const warned = list.filter((p) => safety(cache[p.symbol], p.price)?.level === 'warning');
  const unpriced = list.filter((p) => !p.price);
  // Cash has no dividend record to check, and only a company has a payout ratio.
  const buying = list.filter((p) => p.category !== 'cash');
  const noHistory = buying.map((p) => p.symbol).filter((s) => dividendSteps(cache[s]) > 0);
  const noPayout = buying.map((p) => p.symbol).filter((s) => isMine(s) && needsEarnings(cache[s]));

  const jobs = unpriced.map((p) => ({ symbol: p.symbol, needPrice: true, needDividends: true }));
  const { key } = loadApiKey();
  const { remaining } = usage();
  const massive = loadMassiveKey().key;
  // What Alpha Vantage is still needed for.
  const estimate = afterMassive(cache, noHistory);
  const requests =
    (massive ? 0 : countRequests(jobs)) +
    noHistory.filter((s) => massive || !unpriced.some((p) => p.symbol === s)).reduce((n, s) => n + dividendSteps(estimate[s]), 0) +
    noPayout.length;
  const incomplete = unpriced.length > 0 || noHistory.length > 0 || noPayout.length > 0;

  async function fetchDetails() {
    setBusy(true);
    const keep = (next: MarketCache) => {
      const merged = mergeCaches(loadCache(), next);
      saveCache(merged);
      setCache(merged);
    };
    const limits = () => ({ maxRequests: usage().remaining, onRequest: recordRequest });
    try {
      await updateFromMassive([...new Set([...unpriced.map((p) => p.symbol), ...noHistory])], setCache);
      // Only what Massive did not have is left for Alpha Vantage.
      let unknown: string[] = [];
      if (key) {
        const saved = loadCache();
        ({ unknown } = await refresh(jobs.filter((j) => saved[j.symbol]?.price === undefined), key, saved, keep, limits()));
        // An unknown symbol would only waste more requests.
        const found = (s: string) => !unknown.includes(s);
        await lookupDividends(noHistory.filter(found), key, loadCache(), keep, limits());
        await lookupEarnings(noPayout.filter(found), key, loadCache(), keep, limits());
      }
      setMessage(
        unknown.length
          ? `No price found for: ${unknown.join(', ')}.`
          : key && usage().remaining === 0
            ? "Today's Alpha Vantage requests are used up. Run it again tomorrow for the rest."
            : '',
      );
    } catch (e) {
      if (e instanceof LimitError) markExhausted();
      setMessage(`Stopped: ${(e as Error).message} Anything already fetched has been kept.`);
    }
    setBusy(false);
  }

  return (
    <Stack gap="lg">
      <Paper>
        <Title order={2} size="h3" mb="sm">
          Where to put new money
        </Title>
        <Stack>
          <NumberInput
            label="Amount to invest"
            prefix="$"
            thousandSeparator=","
            w={220}
            min={0}
            allowNegative={false}
            hideControls
            value={amount ?? ''}
            onChange={(v) => setAmount(typeof v === 'number' ? v : undefined)}
          />
          <Radio.Group label="What should it do?" value={aim} onChange={(v) => setAim(v as Aim)}>
            <Group mt={6}>
              <Radio value="mix" label="Move me toward my target mix" />
              <Radio value="income" label="Favor dividend income" />
            </Group>
          </Radio.Group>
          <Checkbox label="Whole shares only" checked={wholeShares} onChange={(e) => setWholeShares(e.currentTarget.checked)} />
        </Stack>
        <Text size="sm" c="dimmed" mt="sm">
          Only buys, never sells.{' '}
          {aim === 'mix'
            ? 'Money goes to the categories furthest below target.'
            : 'Money still goes only to categories below target, but more of it to those that yield more. You will end up further from the mix than with the first choice.'}{' '}
          An illustration, not financial advice.
        </Text>
      </Paper>

      {list.length === 0 ? (
        <Alert color="blue">
          {amount ? 'That is not enough for one whole share. Turn off whole shares or add more.' : 'Enter an amount.'}
        </Alert>
      ) : (
        <Paper>
          <Title order={3} size="h4" mb="sm">
            What to buy
          </Title>
          <DataTable
            rows={list}
            rowKey={(p) => p.category}
            minWidth={620}
            columns={[
              {
                label: 'Buy',
                value: (p) => p.symbol,
                cell: (p) => (
                  <>
                    <SymbolLink symbol={p.symbol} />
                    <Text size="xs" c="dimmed">
                      {CATEGORIES[p.category]}
                      {options[p.category].owned.includes(p.symbol)
                        ? ', you own it'
                        : isMine(p.symbol)
                          ? ', your stock'
                          : ''}
                    </Text>
                  </>
                ),
              },
              { label: 'Amount', right: true, value: (p) => p.amount, cell: (p) => money(p.amount) },
              {
                label: 'Shares',
                right: true,
                value: (p) => p.shares,
                cell: (p) => (
                  <>
                    {p.shares === undefined ? '—' : number(Number(p.shares.toFixed(3)))}
                    {p.price !== undefined && (
                      <Text size="xs" c="dimmed">
                        at {money(p.price)}
                      </Text>
                    )}
                  </>
                ),
              },
              {
                label: 'Income a year',
                right: true,
                value: (p) => p.yearlyIncome,
                cell: (p) => (
                  <>
                    {money(p.yearlyIncome)}
                    {p.assumed && (
                      <Text size="xs" c="dimmed">
                        assumed
                      </Text>
                    )}
                  </>
                ),
              },
              {
                label: 'Dividend check',
                width: 240,
                // Most concerns first when sorted.
                value: (p) => safety(cache[p.symbol], p.price)?.concerns.length,
                cell: (p) =>
                  p.category === 'cash' ? '—' : <DividendCheck entry={cache[p.symbol]} price={p.price} stock={isMine(p.symbol)} />,
              },
            ]}
          />

          <Text mt="md">
            Yearly dividend income goes from <b>{money(income)}</b> to <b>{money(income + added)}</b>, or{' '}
            {money((income + added) / 12)} a month.
            {profile.incomeTarget
              ? ` That is ${share((income + added) / 12, profile.incomeTarget)} of your ${money(profile.incomeTarget)} goal.`
              : ''}
          </Text>
          {leftover >= 0.01 && <Text size="sm">{money(leftover)} is left over.</Text>}
          {incomplete && (
            <Group mt="sm">
              {(key || massive) && (
                <Button variant="default" onClick={fetchDetails} loading={busy} disabled={!massive && remaining === 0}>
                  Get missing details
                </Button>
              )}
              <Text size="sm">
                {unpriced.length > 0 &&
                  `No saved price for ${unpriced.map((p) => p.symbol).join(', ')}, so shares are not shown. `}
                {noHistory.length > 0 && `No dividend history for ${noHistory.join(', ')}. `}
                {noPayout.length > 0 && `No payout ratio for ${noPayout.join(', ')}. `}
                {key
                  ? requests > 0 && `About ${requests} Alpha Vantage ${requests === 1 ? 'request' : 'requests'}; ${remaining} left today.`
                  : massive
                    ? noPayout.length > 0 && 'Payout ratios need an Alpha Vantage key.'
                    : 'Save an API key on the Portfolio tab to look them up.'}
              </Text>
            </Group>
          )}
          <Text role="status" size="sm">
            {message}
          </Text>
          {warned.length > 0 && (
            <Alert color="red" mt="sm">
              There are dividend warning signs for {warned.map((p) => p.symbol).join(', ')}. Read the reasons above before
              buying.
            </Alert>
          )}
          <Text size="xs" c="dimmed" mt="sm">
            The dividend check looks at past payments, prices and payout ratios. It does not change how the money is split,
            and no signal does not mean a dividend is safe.
          </Text>
          <Group mt="md">
            <Button onClick={() => onCreate(list)}>Create potential portfolio</Button>
            <Text size="sm">Your holdings plus these purchases. You can then download it as a CSV.</Text>
          </Group>
        </Paper>
      )}

      <Paper>
        <Title order={3} size="h4" mb="sm">
          Your mix, before and after
        </Title>
        <DataTable
          rows={CATEGORY_KEYS}
          rowKey={(k) => k}
          columns={[
            { label: 'Category', value: (k) => CATEGORIES[k], cell: (k) => CATEGORIES[k] },
            {
              label: 'Now',
              right: true,
              value: (k) => current.values[k],
              cell: (k) => share(current.values[k], current.total),
            },
            { label: 'After', right: true, value: afterValue, cell: (k) => share(afterValue(k), after) },
            { label: result.own ? 'Target' : 'Suggested', right: true, value: (k) => result.mix[k], cell: (k) => `${result.mix[k]}%` },
          ]}
        />
        {(current.unassigned > 0 || current.unpriced > 0) && (
          <Text size="sm" c="dimmed" mt="xs">
            {current.unassigned > 0 &&
              `${money(current.unassigned)} in holdings without a category is left out. Set categories on the Plan tab. `}
            {current.unpriced > 0 && `Holdings without a price are left out: ${current.unpriced}.`}
          </Text>
        )}
      </Paper>

      <Paper>
        <Title order={3} size="h4" mb="xs">
          What to buy in each category
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Starts with the largest fund you already own in each. Your own stocks are listed last, once you give them a
          category on the Plan tab; none is chosen for you. Examples are not recommendations.
        </Text>
        <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }}>
          {CATEGORY_KEYS.map((k) => (
            <NativeSelect
              key={k}
              label={CATEGORIES[k]}
              value={funds[k].symbol}
              data={options[k].all.map((s) => ({ value: s, label: options[k].stocks.includes(s) ? `${s} (your stock)` : s }))}
              onChange={(e) => {
                const symbol = e.currentTarget.value;
                setChosen((c) => ({ ...c, [k]: symbol }));
              }}
            />
          ))}
        </SimpleGrid>
      </Paper>
    </Stack>
  );
}
