import { Alert, Button, Container, Drawer, Group, NativeSelect, Paper, SegmentedControl, Stack, Tabs, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconCopy, IconDownload, IconPencil, IconPlus, IconSettings, IconTrash } from '@tabler/icons-react';
import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AllHoldings, ByAccount } from './components/AllAccounts';
import BackupReminder from './components/BackupReminder';
import Categories from './components/Categories';
import Compare from './components/Compare';
import CsvImport from './components/CsvImport';
import DataStatus from './components/DataStatus';
import Disclaimer from './components/Disclaimer';
import Gains from './components/Gains';
import IncomeSources from './components/IncomeSources';
import StressTest from './components/StressTest';
import ErrorBoundary from './components/ErrorBoundary';
import HoldingsTable from './components/HoldingsTable';
import MarketData from './components/MarketData';
import Overview from './components/Overview';
import { askName } from './components/NameForm';
import PlanView from './components/PlanView';
import Settings from './components/Settings';
import Summary from './components/Summary';
import TourOffer, { tourAnswered } from './components/TourOffer';
import YieldWhatIf from './components/YieldWhatIf';
import { ACCOUNT_TYPES, isAccountType } from './lib/accounts';
import { keysVersion, subscribeKeys } from './lib/apiKey';
import { isMoneyMarket } from './lib/cash';
import { recordHistory, removeMonth } from './lib/history';
import { addHoldings, newId, newPortfolio, prepareImport, summarize } from './lib/portfolio';
import { setNoCategory, type Category } from './lib/categories';
import { ALL_ID, combine } from './lib/combine';
import { download } from './lib/download';
import { autoFetch, fetchAll, fetchState, items, subscribeFetch } from './lib/fetchAll';
import { GROUPS, groupOf, hashFor, readHash } from './lib/navigation';
import { backedUp, backupDue, downloadBackup, loadBackupRecord, saveBackupRecord, snoozed, type BackupRecord } from './lib/backupStatus';
import { csvFilename, portfolioCsv } from './lib/exportCsv';
import { applyPurchases, type Purchase } from './lib/newMoney';
import { applyMarket, applyToPortfolios, loadCache, sizeToTarget, type MarketCache } from './lib/market';
import { loadData, parseData, saveData, STORAGE_KEY } from './lib/storage';
import { exampleData, STEPS } from './lib/tour';
import type { AppData, Holding, Portfolio, PortfolioKind } from './lib/types';

// The chart library is large, so it loads only when a chart view is opened.
const Projections = lazy(() => import('./components/Projections'));
const IncomeCalendar = lazy(() => import('./components/IncomeCalendar'));
const FundCompare = lazy(() => import('./components/FundCompare'));
const DividendHistory = lazy(() => import('./components/DividendHistory'));
const Exposure = lazy(() => import('./components/Exposure'));
const AddMoney = lazy(() => import('./components/AddMoney'));
const Risk = lazy(() => import('./components/Risk'));
const IncomeHistory = lazy(() => import('./components/IncomeHistory'));
// Brings a handwriting font with it, so it loads only when asked for.
const Tour = lazy(() => import('./components/Tour'));

/** Today where you are, as YYYY-MM-DD. */
const localDate = () => new Date().toLocaleDateString('en-CA');

const initial = loadData();

/** A tab's panel. An error in it leaves the other views working. */
function View({ value, retryOn, children }: { value: string; retryOn: unknown[]; children: ReactNode }) {
  return (
    <Tabs.Panel value={value}>
      <ErrorBoundary resetKeys={retryOn}>{children}</ErrorBoundary>
    </Tabs.Panel>
  );
}

export default function App() {
  const [saved, setSaved] = useState(initial.data);
  // While the tour runs, an example stands in for your data and nothing is saved.
  const [tour, setTour] = useState<{ step: number; data: AppData; back: { tab: string | null; activeId: string } }>();
  const data = tour?.data ?? saved;
  // Before anything below works out what a holding is.
  setNoCategory(data.profile?.noCategory);
  const touring = !!tour;
  const setData = useCallback(
    (change: AppData | ((d: AppData) => AppData)) => {
      const apply = (d: AppData) => (typeof change === 'function' ? change(d) : change);
      if (touring) setTour((t) => t && { ...t, data: apply(t.data) });
      else setSaved(apply);
    },
    [touring],
  );
  const [activeId, setActiveId] = useState(() => readHash(location.hash).portfolio ?? data.portfolios[0]?.id);
  // The view in the address, or else the overview once there is something to summarize.
  const [tab, setTab] = useState<string | null>(
    () => readHash(location.hash).tab ?? (data.portfolios[0]?.holdings.length ? 'overview' : 'portfolio'),
  );
  const [warning, setWarning] = useState(initial.warning);
  const [backup, setBackup] = useState(loadBackupRecord);
  // Where each group was last left, so switching back returns there.
  const [lastIn, setLastIn] = useState<Record<string, string>>({});
  const fetched = useSyncExternalStore(subscribeFetch, fetchState).version;
  const group = groupOf(tab);
  const [settings, setSettings] = useState(false);
  // Redraw when a key is saved or removed, so every view sees it.
  useSyncExternalStore(subscribeKeys, keysVersion);

  function openGroup(name: string) {
    setLastIn((l) => ({ ...l, [group.name]: tab! }));
    setTab(lastIn[name] ?? GROUPS.find((g) => g.name === name)!.tabs[0][0]);
  }

  // Keep this month's entry in each current portfolio's history up to date.
  useEffect(() => {
    setSaved((d) => recordHistory(d, localDate()));
  }, [saved]);

  // Put lookups made by "Fetch everything" onto the holdings as they arrive.
  useEffect(() => {
    if (fetched) setSaved((d) => ({ ...d, portfolios: applyToPortfolios(d.portfolios, loadCache()) }));
  }, [fetched]);

  // Only when you asked for it on the Data view.
  useEffect(() => {
    if (autoFetch()) fetchAll(items(initial.data.portfolios));
  }, []);

  function startTour() {
    tourAnswered();
    setSettings(false);
    setTour({ step: 0, data: exampleData(), back: { tab, activeId } });
    setActiveId('tour');
    setTab(STEPS[0].tab);
  }

  const showStep = useCallback((step: number) => {
    setTour((t) => t && { ...t, step });
    setTab(STEPS[step].tab);
  }, []);

  const endTour = useCallback(() => {
    if (!tour) return;
    setTab(tour.back.tab);
    setActiveId(tour.back.activeId);
    setTour(undefined);
    window.scrollTo({ top: 0 });
  }, [tour]);

  function remember(record: BackupRecord) {
    saveBackupRecord(record);
    setBackup(record);
  }

  function backUp() {
    downloadBackup(data);
    remember(backedUp(data));
  }

  useEffect(() => {
    const error = saveData(saved);
    if (error) setWarning(error);
  }, [saved]);

  // Keep two open tabs from overwriting each other.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue || e.newValue === JSON.stringify(saved)) return;
      try {
        setSaved(parseData(e.newValue));
      } catch {
        /* ignore an unreadable write from elsewhere */
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [saved]);

  // Falls back to the first portfolio once there are no longer two accounts to add up.
  const all = combine(data.portfolios);
  const combined = activeId === ALL_ID ? all : undefined;
  const active = combined?.portfolio ?? data.portfolios.find((p) => p.id === activeId) ?? data.portfolios[0];
  const selectable = all ? [all.portfolio, ...data.portfolios] : data.portfolios;

  // All accounts shows the histories of the accounts it adds up.
  const recorded = combined
    ? data.portfolios.filter((p) => p.kind === 'current')
    : active?.kind === 'current'
      ? [active]
      : [];

  // Each view of each portfolio has its own address, so it can be bookmarked and Back returns to
  // the one before. The tour moves about by itself, so it leaves the address alone.
  const shownId = active?.id;
  const ids = selectable.map((p) => p.id).join();
  useEffect(() => {
    const address = hashFor(tab, shownId);
    if (touring || location.hash === address) return;
    // An address that was incomplete, or names something now gone, is corrected rather than kept
    // to go back to.
    const { tab: was, portfolio } = readHash(location.hash);
    const keep = was && portfolio && ids.split(',').includes(portfolio);
    window.history[keep ? 'pushState' : 'replaceState'](null, '', address);
  }, [tab, shownId, ids, touring]);

  useEffect(() => {
    if (touring) return;
    const follow = () => {
      const asked = readHash(location.hash);
      if (asked.tab) setTab(asked.tab);
      if (asked.portfolio) setActiveId(asked.portfolio);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [touring]);

  function update(change: (p: Portfolio) => Portfolio) {
    setData((d) => ({
      ...d,
      portfolios: d.portfolios.map((p) =>
        p.id === active.id ? { ...change(p), updatedAt: new Date().toISOString() } : p,
      ),
    }));
  }

  function create(kind: PortfolioKind, copyFrom?: Portfolio) {
    askName('New portfolio', copyFrom ? `${copyFrom.name} (idea)` : kind === 'current' ? 'My account' : 'New idea', (name) => {
      const p = newPortfolio(name, kind);
      p.account = copyFrom?.account;
      if (copyFrom) p.holdings = copyFrom.holdings.map((h) => ({ ...h }));
      setData((d) => ({ ...d, portfolios: [...d.portfolios, p] }));
      setActiveId(p.id);
    });
  }

  /** A symbol means the same thing in every portfolio. */
  function setOnSymbol(symbol: string, patch: Partial<Holding>) {
    setData((d) => ({
      ...d,
      portfolios: d.portfolios.map((p) => ({
        ...p,
        holdings: p.holdings.map((h) => (h.symbol === symbol ? { ...h, ...patch } : h)),
      })),
    }));
  }

  /** Asks for a name, then saves and opens a potential portfolio in the active one's kind of account. */
  function createPotential(title: string, suggested: string, holdings: (cache: MarketCache) => Holding[]) {
    askName(title, suggested, (name) => {
      const p = newPortfolio(name, 'potential');
      p.account = active.account;
      p.holdings = holdings(loadCache());
      setData((d) => ({ ...d, portfolios: [...d.portfolios, p] }));
      setActiveId(p.id);
      setTab('portfolio');
    });
  }

  function createFromPlan(
    picks: { symbol: string; category: Category; amount: number; price?: number }[],
    keep: Holding[],
  ) {
    const suggested = keep.length ? 'ETF version' : data.profile?.targetSource === 'own' ? 'My target mix' : 'Suggested mix';
    createPotential('New portfolio from plan', suggested, (cache) => {
      const bought = picks.map(({ symbol, category, amount, price }) => {
        const held = keep.find((h) => h.symbol === symbol);
        const cash = isMoneyMarket(symbol);
        const holding: Holding = held
          ? { ...held, targetAmount: held.shares * (held.price ?? 0) + amount }
          : { id: newId(), symbol, category, shares: 0, targetAmount: amount, price, ...(cash && { cash }) };
        return applyMarket(sizeToTarget(holding), cache[symbol]);
      });
      const untouched = keep.filter((h) => !picks.some((x) => x.symbol === h.symbol)).map((h) => ({ ...h }));
      return [...untouched, ...bought];
    });
  }

  function createWithPurchases(purchases: Purchase[]) {
    createPotential('New portfolio with these purchases', `${active.name} + new money`, (cache) =>
      applyPurchases(active.holdings, purchases).map((h) => applyMarket(h, cache[h.symbol])),
    );
  }

  function rename() {
    askName('Rename portfolio', active.name, (name) => update((p) => ({ ...p, name })));
  }

  function remove() {
    const { id, name } = active;
    modals.openConfirmModal({
      title: 'Delete portfolio?',
      children: <Text size="sm">This deletes "{name}" and its holdings.</Text>,
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => setData((d) => ({ ...d, portfolios: d.portfolios.filter((p) => p.id !== id) })),
    });
  }

  const summary = active && summarize(active.holdings);

  // A view that failed is tried again after any of these change.
  const retryOn = [data, active?.id, tab];

  return (
    <>
    {/* Nothing under the tour can be clicked or typed into; the page still scrolls. */}
    <Container size="lg" py="lg" inert={touring} pb={touring ? '50vh' : undefined}>
      <Stack gap="lg">
        <Group justify="space-between" component="header">
          <Group gap="xs">
            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" width={48} height={48} />
            <Title order={1} size="h2">
              Portfolio Analyzer
            </Title>
          </Group>
          <Button variant="default" data-tour="settings" onClick={() => setSettings(true)} leftSection={<IconSettings size={16} />}>
            Settings
          </Button>
        </Group>

        <Disclaimer />
        {!touring && saved.portfolios.every((p) => !p.holdings.length) && <TourOffer onTour={startTour} />}
        <BackupReminder due={touring ? undefined : backupDue(data, backup)} onDownload={backUp} onLater={() => remember(snoozed(backup))} />
        {warning && <Alert color="red">{warning}</Alert>}

        <Paper p="md" data-tour="picker">
          <Group align="flex-end">
            {active && (
              <NativeSelect
                label="Portfolio"
                miw={220}
                value={active.id}
                onChange={(e) => setActiveId(e.currentTarget.value)}
                data={selectable.map((p) => ({
                  value: p.id,
                  label:
                    p.id === ALL_ID
                      ? `All accounts (${all!.accounts.length} current)`
                      : `${p.name} (${p.kind}${p.account ? `, ${ACCOUNT_TYPES[p.account]}` : ''})`,
                }))}
              />
            )}
            {active && !combined && (
              <NativeSelect
                label="Account type"
                value={active.account ?? ''}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  update((p) => ({ ...p, account: isAccountType(value) ? value : undefined }));
                }}
                data={[
                  { value: '', label: 'Not set' },
                  ...Object.entries(ACCOUNT_TYPES).map(([value, label]) => ({ value, label })),
                ]}
              />
            )}
            <Button onClick={() => create('potential')} leftSection={<IconPlus size={16} />}>
              New potential portfolio
            </Button>
            {active && (
              <>
                <Button variant="default" onClick={() => create('potential', active)} leftSection={<IconCopy size={16} />}>
                  Copy as potential
                </Button>
                {!combined && (
                  <Button variant="default" onClick={rename} leftSection={<IconPencil size={16} />}>
                    Rename
                  </Button>
                )}
                {active.kind === 'potential' && (
                  <Button
                    variant="default"
                    disabled={active.holdings.length === 0}
                    onClick={() =>
                      download(
                        csvFilename(active.name, new Date().toISOString().slice(0, 10)),
                        portfolioCsv(active),
                        'text/csv;charset=utf-8',
                      )
                    }
                    leftSection={<IconDownload size={16} />}
                  >
                    Download CSV
                  </Button>
                )}
                {!combined && (
                  <Button variant="subtle" color="red" onClick={remove} leftSection={<IconTrash size={16} />}>
                    Delete
                  </Button>
                )}
              </>
            )}
            {/* One for each real account you hold. */}
            <Button variant="default" onClick={() => create('current')}>
              New current portfolio
            </Button>
          </Group>
        </Paper>

        <SegmentedControl
          data-tour="sections"
          fullWidth
          aria-label="Section"
          value={group.name}
          onChange={openGroup}
          data={GROUPS.map((g) => g.name)}
        />

        <Tabs value={tab} onChange={setTab} variant="pills">
          {group.tabs.length > 1 && (
            <Tabs.List mb="lg">
              {group.tabs.map(([value, label]) => (
                <Tabs.Tab key={value} value={value}>
                  {label}
                </Tabs.Tab>
              ))}
            </Tabs.List>
          )}
          <View retryOn={retryOn} value="data">{tab === 'data' && <DataStatus portfolios={data.portfolios} />}</View>
          <View retryOn={retryOn} value="categories">
            {tab === 'categories' && active && (
              <Categories
                key={active.id}
                holdings={active.holdings}
                onCategory={(symbol, category) => setOnSymbol(symbol, { category })}
                onSettings={() => setSettings(true)}
              />
            )}
          </View>
          <View retryOn={retryOn} value="overview">
            {/* Mounted only when open, so it reads the latest saved lookups. */}
            {tab === 'overview' && active && (
              <Stack gap="lg">
                <Overview holdings={active.holdings} profile={data.profile ?? {}} account={active.account}
                  onOpen={setTab}
                  onSector={(symbol, sector) => setOnSymbol(symbol, { sector })}
                  onCategory={(symbol, category) => setOnSymbol(symbol, { category })}
                />
                {combined && <ByAccount accounts={combined.accounts} onOpen={setActiveId} />}
              </Stack>
            )}
          </View>
          <View retryOn={retryOn} value="plan">
            {active && (
              <PlanView
                profile={data.profile ?? {}}
                portfolio={active}
                allHoldings={data.portfolios.flatMap((p) => p.holdings)}
                cache={loadCache()}
                onProfile={(profile) => setData((d) => ({ ...d, profile }))}
                onCategory={(symbol, category) => setOnSymbol(symbol, { category })}
                onStock={(symbol, stock) => setOnSymbol(symbol, { stock })}
                onCreate={createFromPlan}
              />
            )}
          </View>
          <View retryOn={retryOn} value="whatif">
            {/* Stays mounted, so trial balances survive a look at another view. */}
            {active && (
              <YieldWhatIf
                key={active.id}
                holdings={active.holdings}
                allHoldings={data.portfolios.flatMap((p) => p.holdings)}
                provider={data.profile?.provider}
                incomeGoal={data.profile?.incomeTarget}
              />
            )}
          </View>
          <View retryOn={retryOn} value="add">
            <Suspense fallback={<Text>Loading…</Text>}>
              {tab === 'add' && active && (
                <AddMoney
                  key={active.id}
                  profile={data.profile ?? {}}
                  holdings={active.holdings}
                  allHoldings={data.portfolios.flatMap((p) => p.holdings)}
                  onCreate={createWithPurchases}
                />
              )}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="projections">
            <Suspense fallback={<Text>Loading…</Text>}>
            {tab === 'projections' && summary && (
              <Projections
                holdings={active.holdings}
                account={active.account}
                goal={data.profile?.incomeTarget}
                value={summary.value}
                income={summary.income}
                monthly={data.profile?.monthly ?? 0}
                onMonthly={(monthly) => setData((d) => ({ ...d, profile: { ...d.profile, monthly } }))}
                settings={data.profile?.projection}
                onSettings={(projection) => setData((d) => ({ ...d, profile: { ...d.profile, projection } }))}
              />
            )}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="calendar">
            <Suspense fallback={<Text>Loading…</Text>}>
              {tab === 'calendar' && active && <IncomeCalendar holdings={active.holdings} cache={loadCache()} />}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="history">
            <Suspense fallback={<Text>Loading…</Text>}>
              {tab === 'history' && active && (
                <IncomeHistory
                  accounts={recorded}
                  today={localDate()}
                  onRemove={(month) => setData((d) => removeMonth(d, recorded.map((p) => p.id), month))}
                />
              )}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="dividends">
            <Suspense fallback={<Text>Loading…</Text>}>
              {tab === 'dividends' && active && (
                <DividendHistory
                  key={active.id}
                  holdings={active.holdings}
                  onData={(cache) => setData((d) => ({ ...d, portfolios: applyToPortfolios(d.portfolios, cache) }))}
                />
              )}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="gains">
            {tab === 'gains' && active && <Gains key={active.id} holdings={active.holdings} />}
          </View>
          <View retryOn={retryOn} value="sources">
            {tab === 'sources' && active && <IncomeSources key={active.id} holdings={active.holdings} />}
          </View>
          <View retryOn={retryOn} value="exposure">
            <Suspense fallback={<Text>Loading…</Text>}>
              {tab === 'exposure' && active && <Exposure key={active.id} holdings={active.holdings} overlapLimit={data.profile?.overlapLimit} />}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="risk">
            <Suspense fallback={<Text>Loading…</Text>}>
              {tab === 'risk' && active && <Risk key={active.id} holdings={active.holdings} />}
            </Suspense>
          </View>
          <View retryOn={retryOn} value="stress">
            {tab === 'stress' && active && (
              <StressTest key={active.id} holdings={active.holdings} incomeGoal={data.profile?.incomeTarget} />
            )}
          </View>
          <View retryOn={retryOn} value="compare">
            <Stack gap="lg">
              {active && <Compare portfolios={selectable} activeId={active.id} monthly={data.profile?.monthly ?? 0} />}
              <Suspense fallback={<Text>Loading…</Text>}>
                {tab === 'compare' && (
                  <FundCompare
                    holdings={data.portfolios.flatMap((p) => p.holdings)}
                    onData={(cache) => setData((d) => ({ ...d, portfolios: applyToPortfolios(d.portfolios, cache) }))}
                  />
                )}
              </Suspense>
            </Stack>
          </View>
          <View retryOn={retryOn} value="portfolio">
            <Stack gap="lg">
        {active && summary && (
          <Stack gap="lg" key={active.id}>
            <Summary summary={summary} account={active.account} />
            {(summary.missingPrice > 0 || summary.missingDividend > 0) && (
              <Alert color="blue" variant="light">
                Totals are incomplete. Holdings missing a price: {summary.missingPrice}. Missing a dividend:{' '}
                {summary.missingDividend}.{' '}
                {combined
                  ? 'Use the lookup below, or choose an account to type or import the figures.'
                  : 'Use Update prices and dividends below (about 25 symbols a day), import a file with estimated annual income, or type the figures. Enter 0 for holdings that pay none, and a yield for cash.'}
              </Alert>
            )}
            {combined ? (
              <>
                <ByAccount accounts={combined.accounts} onOpen={setActiveId} />
                <AllHoldings combined={combined} />
              </>
            ) : (
              <>
            <HoldingsTable
              holdings={active.holdings}
              onAdd={(h) => update((p) => ({ ...p, holdings: addHoldings(p.holdings, [h]) }))}
              onChange={(h) => update((p) => ({ ...p, holdings: p.holdings.map((x) => (x.id === h.id ? h : x)) }))}
              onRemove={(id) => update((p) => ({ ...p, holdings: p.holdings.filter((x) => x.id !== id) }))}
            />
            <CsvImport
              hasHoldings={active.holdings.length > 0}
              account={active.account}
              onImport={(imported, mode, account) =>
                update((p) => {
                  const cache = loadCache();
                  const holdings = prepareImport(imported, p.holdings, new Date().toISOString().slice(0, 10)).map((h) =>
                    applyMarket(h, cache[h.symbol]),
                  );
                  return { ...p, account: account ?? p.account, holdings: mode === 'replace' ? holdings : addHoldings(p.holdings, holdings) };
                })
              }
            />
              </>
            )}
          </Stack>
        )}

        {active && (
          // Outside the keyed block so a running lookup survives switching portfolios.
          <MarketData
            holdings={active.holdings}
            onData={(cache) => setData((d) => ({ ...d, portfolios: applyToPortfolios(d.portfolios, cache) }))}
            onSettings={() => setSettings(true)}
          />
        )}

            </Stack>
          </View>
        </Tabs>
      </Stack>

      <Drawer opened={settings} onClose={() => setSettings(false)} title="Settings" position="right" size="md" closeButtonProps={{ 'aria-label': 'Close settings' }}>
        <ErrorBoundary>
          <Settings
            onTour={startTour}
            profile={data.profile ?? {}}
            onProfile={(profile) => setData((d) => ({ ...d, profile }))}
            lastBackup={backup.at}
            onDownload={backUp}
            onRestore={(d) => {
              remember(backedUp(d)); // the file it came from is a backup of it
              setData(d);
              setActiveId(d.portfolios[0]?.id);
            }}
          />
        </ErrorBoundary>
      </Drawer>
    </Container>
    {tour && (
      <Suspense fallback={null}>
        <Tour step={tour.step} onStep={showStep} onEnd={endTour} />
      </Suspense>
    )}
    </>
  );
}
