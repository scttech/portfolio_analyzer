import { Alert, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { money, percent } from '../format';
import { apiSymbol } from '../lib/alphaVantage';
import { loadApiKey } from '../lib/apiKey';
import type { Provider } from '../lib/categories';
import { DETAIL_TTL_HOURS } from '../lib/fundCompare';
import { failureMessage, lookupSession, requestBudget, STORAGE_FULL } from '../lib/lookup';
import { lookupProfiles } from '../lib/lookThrough';
import { isFresh, loadCache } from '../lib/market';
import { usage } from '../lib/usage';
import { PICKS, sectorFunds, type Part, type Sector, type SectorChoice } from '../lib/sectors';
import DataTable from './DataTable';
import SectorSelect from './SectorSelect';
import SymbolLink from './SymbolLink';

interface Props {
  sector: Sector;
  parts: Part[];
  /** Your money in the sector. */
  value: number;
  owned: string[];
  provider?: Provider;
  /** Sectors you have chosen, by symbol. */
  chosen?: Map<string, SectorChoice>;
  onSector?: (symbol: string, sector: SectorChoice | undefined) => void;
}

const RANKED = 10;

export default function SectorDetail({ sector, parts, value, owned, provider, chosen, onSector }: Props) {
  const [cache, setCache] = useState(loadCache);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const fund = sectorFunds(sector, 'spdr')[0];
  const entry = cache[fund];
  const top = entry?.profile?.holdings.slice(0, RANKED) ?? [];
  const current = isFresh(entry?.profileFetchedAt, DETAIL_TTL_HOURS);
  const { key } = loadApiKey();
  const have = new Set(owned.map(apiSymbol));

  async function rank() {
    setBusy(true);
    setMessage('');
    const session = lookupSession({ onSaved: setCache });
    try {
      await lookupProfiles([fund], key, session.cache, session.keep, requestBudget());
      if (session.full) setMessage(STORAGE_FULL);
      else if (!session.cache[fund]?.profile) setMessage(`Alpha Vantage gave no holdings for ${fund}.`);
    } catch (e) {
      setMessage(failureMessage(e));
    }
    setBusy(false);
  }

  const picks = (label: string, symbols: string[]) => (
    <Group gap="sm" component="ul" p={0} m={0} style={{ listStyle: 'none' }} aria-label={label}>
      <Text size="sm" fw={700} component="li">
        {label}:
      </Text>
      {symbols.map((s) => (
        <Text size="sm" component="li" key={s}>
          <SymbolLink symbol={s} />
          {owned.includes(s) && ' (you own it)'}
        </Text>
      ))}
    </Group>
  );

  return (
    <Paper withBorder shadow="none">
      <Stack gap="sm">
        <Title order={3} size="h4">
          {sector}
        </Title>
        {parts.length ? (
          <DataTable
            key={sector}
            rows={parts}
            rowKey={(p) => p.symbol}
            columns={[
              { label: 'Holding', value: (p) => p.symbol, cell: (p) => <SymbolLink symbol={p.symbol} /> },
              {
                label: 'How',
                value: (p) => p.of,
                cell: (p) => (p.kind === 'stock' ? 'Stock' : `${percent(p.of, 0)} of the fund`),
              },
              { label: 'In this sector', right: true, value: (p) => p.amount, cell: (p) => money(p.amount) },
              { label: 'Of the sector', right: true, value: (p) => p.amount, cell: (p) => percent(p.amount / value) },
              ...(onSector
                ? [
                    {
                      label: 'Change sector',
                      cell: (p: Part) =>
                        // A fund spreads over many sectors, so only a choice of yours can be changed.
                        p.kind === 'stock' || chosen?.has(p.symbol) ? (
                          <SectorSelect fund={p.kind === 'fund'} symbol={p.symbol} value={chosen?.get(p.symbol)} onChange={onSector} />
                        ) : null,
                    },
                  ]
                : []),
            ]}
          />
        ) : (
          <Text size="sm">You hold nothing in this sector.</Text>
        )}
        {picks('Sector funds', sectorFunds(sector, provider))}

        <Title order={4} size="h5">
          {top.length ? `Largest weights in ${fund}` : 'Large companies'}
        </Title>
        {top.length ? (
          <DataTable
            key={`${sector} ranking`}
            rows={top.map(([symbol, weight, name], i) => ({ rank: i + 1, symbol, weight, name }))}
            rowKey={(r) => r.symbol}
            columns={[
              { label: 'Rank', value: (r) => -r.rank, cell: (r) => r.rank },
              {
                label: 'Company',
                value: (r) => r.symbol,
                cell: (r) => (
                  <>
                    <SymbolLink symbol={r.symbol} />
                    {have.has(apiSymbol(r.symbol)) && ' (you own it)'}
                    <Text size="xs" c="dimmed">
                      {r.name}
                    </Text>
                  </>
                ),
              },
              { label: 'Weight in the fund', right: true, value: (r) => r.weight, cell: (r) => percent(r.weight) },
            ]}
          />
        ) : (
          picks('Examples', PICKS[sector].companies)
        )}

        <Alert color="gray" title="What this list is, and why">
          {top.length
            ? `These are the companies making up the most of ${fund}, a fund of this sector's companies in the S&P 500, as Alpha Vantage reported it on ${entry!.profileFetchedAt!.slice(0, 10)}. Weight roughly follows company size, so it shows what index investors hold the most of.`
            : `These examples are built into the app and are not ranked or updated. Rank them to see which companies make up the most of ${fund}, a fund of this sector's companies in the S&P 500.`}{' '}
          It is here to give you well-known places to start reading. It does not measure popularity, trading or quality,
          leaves out companies outside the S&P 500, and is not a recommendation. Buying one company adds risk that a
          whole fund spreads out, and you may already hold it through a fund.
        </Alert>

        {!current && (
          <Group>
            <Button variant="light" onClick={rank} loading={busy} disabled={!key || usage().remaining === 0}>
              {top.length ? 'Update the ranking' : 'Rank by weight'}
            </Button>
            <Text size="sm">
              {!key
                ? 'Ranking needs an Alpha Vantage key, which you can add in Settings.'
                : `1 request; ${usage().remaining} left today.`}
            </Text>
          </Group>
        )}
        <Text size="sm" role="status">
          {message}
        </Text>
      </Stack>
    </Paper>
  );
}
