import { Anchor, Paper, Title } from '@mantine/core';
import { money, number } from '../format';
import { ACCOUNT_TYPES } from '../lib/accounts';
import type { Combined } from '../lib/combine';
import DataTable from './DataTable';
import SymbolLink from './SymbolLink';

const amount = (n: number | undefined) => (n === undefined ? '—' : money(n));

export function ByAccount({ accounts, onOpen }: { accounts: Combined['accounts']; onOpen: (id: string) => void }) {
  const total = accounts.reduce((s, a) => s + a.value, 0);
  return (
    <Paper>
      <Title order={2} size="h3" mb="sm">
        By account
      </Title>
      <DataTable
        rows={accounts}
        rowKey={(a) => a.id}
        minWidth={520}
        columns={[
          {
            label: 'Account',
            value: (a) => a.name,
            cell: (a) => (
              <Anchor component="button" type="button" inherit onClick={() => onOpen(a.id)}>
                {a.name}
              </Anchor>
            ),
          },
          {
            label: 'Type',
            value: (a) => (a.account ? ACCOUNT_TYPES[a.account] : 'Not set'),
            cell: (a) => (a.account ? ACCOUNT_TYPES[a.account] : 'Not set'),
          },
          { label: 'Value', right: true, value: (a) => a.value, cell: (a) => money(a.value) },
          { label: 'Annual income', right: true, value: (a) => a.income, cell: (a) => money(a.income) },
          {
            label: 'Share of value',
            right: true,
            value: (a) => a.value,
            cell: (a) => (total ? `${((a.value / total) * 100).toFixed(1)}%` : '—'),
          },
        ]}
      />
    </Paper>
  );
}

/** Read only: a change has to be made in the account that holds the shares. */
export function AllHoldings({ combined }: { combined: Combined }) {
  const { portfolio, heldIn } = combined;
  const value = (h: (typeof portfolio.holdings)[number]) => (h.price === undefined ? undefined : h.shares * h.price);
  const income = (h: (typeof portfolio.holdings)[number]) =>
    h.annualDividend === undefined ? undefined : h.shares * h.annualDividend;
  return (
    <Paper>
      <Title order={2} size="h3" mb="sm">
        Holdings in all accounts
      </Title>
      <DataTable
        rows={portfolio.holdings}
        rowKey={(h) => h.symbol}
        search={(h) => `${h.symbol} ${h.name ?? ''} ${heldIn(h.symbol).join(' ')}`}
        searchLabel="Symbol, name or account"
        minWidth={600}
        columns={[
          { label: 'Symbol', value: (h) => h.symbol, cell: (h) => <SymbolLink symbol={h.symbol} /> },
          { label: 'Shares', right: true, value: (h) => h.shares, cell: (h) => number(h.shares) },
          { label: 'Value', right: true, value: value, cell: (h) => amount(value(h)) },
          { label: 'Annual income', right: true, value: income, cell: (h) => amount(income(h)) },
          { label: 'Held in', value: (h) => heldIn(h.symbol).join(', '), cell: (h) => heldIn(h.symbol).join(', ') },
        ]}
      />
    </Paper>
  );
}
