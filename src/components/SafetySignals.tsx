import { Badge, List, Paper, Text, Title } from '@mantine/core';
import { money } from '../format';
import DataTable from './DataTable';
import SymbolLink from './SymbolLink';
import { SIGNAL_LIMITS, type Safety } from '../lib/safety';

export interface Signaled {
  symbol: string;
  income?: number;
  safety: Safety;
}

const BADGE = { warning: { label: 'Warning signs', color: 'red' }, watch: { label: 'Worth a look', color: 'yellow' } };
const names = (rows: Signaled[]) => rows.map((r) => r.symbol).join(', ');

export default function SafetySignals({ rows }: { rows: Signaled[] }) {
  const flagged = rows
    .filter((r): r is Signaled & { safety: { level: keyof typeof BADGE } } => r.safety.level in BADGE)
    .sort((a, b) => Number(b.safety.level === 'warning') - Number(a.safety.level === 'warning') || (b.income ?? 0) - (a.income ?? 0));
  const quiet = rows.filter((r) => r.safety.level === 'ok');
  const unjudged = rows.filter((r) => r.safety.level === 'unknown');
  const total = rows.reduce((s, r) => s + (r.income ?? 0), 0);
  const atRisk = flagged.reduce((s, r) => s + (r.income ?? 0), 0);

  return (
    <Paper>
      <Title order={3} size="h4" mb="xs">
        Dividend safety signals
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Reasons to look harder, drawn from past payments, prices and, for individual stocks, payout ratios. Debt and
        cash flow are not checked, so no signal does not mean a dividend is safe.
      </Text>
      {flagged.length === 0 ? (
        <Text mb="sm">No warning signs among the holdings checked.</Text>
      ) : (
        <>
          <Text mb="sm">
            {flagged.length} of {rows.length} payers checked have something to look at, together {money(atRisk)} of{' '}
            {money(total)} yearly income.
          </Text>
          <DataTable
            rows={flagged}
            rowKey={(r) => r.symbol}
            search={(r) => r.symbol}
            searchLabel="Find a flagged holding"
            filters={[
              {
                label: 'Signal',
                options: Object.entries(BADGE).map(([level, b]) => ({
                  label: b.label,
                  test: (r: (typeof flagged)[number]) => r.safety.level === level,
                })),
              },
            ]}
            columns={[
              {
                label: 'Holding',
                value: (r) => r.symbol,
                cell: (r) => (
                  <>
                    <SymbolLink symbol={r.symbol} />
                    <Badge variant="light" color={BADGE[r.safety.level].color} display="block" mt={4} w="max-content">
                      {BADGE[r.safety.level].label}
                    </Badge>
                  </>
                ),
              },
              {
                label: 'Why',
                value: (r) => r.safety.concerns.length,
                cell: (r) => (
                  <>
                    <List size="sm" spacing={2}>
                      {r.safety.concerns.map((c) => (
                        <List.Item key={c}>{c}</List.Item>
                      ))}
                    </List>
                    {r.safety.strengths.length > 0 && (
                      <Text size="xs" c="dimmed" mt={4}>
                        In its favor: {r.safety.strengths.join(' ')}
                      </Text>
                    )}
                  </>
                ),
              },
              { label: 'Yearly income', right: true, value: (r) => r.income, cell: (r) => (r.income === undefined ? '—' : money(r.income)) },
            ]}
          />
        </>
      )}
      {quiet.length > 0 && <Text size="sm" mt="sm">No warning signs: {names(quiet)}.</Text>}
      {unjudged.length > 0 && <Text size="sm" mt="xs">Too little history to judge: {names(unjudged)}.</Text>}
      <Text size="sm" c="dimmed" mt="sm">
        "Worth a look" covers any of: an earlier cut, a yield of {SIGNAL_LIMITS.highYield * 100}% or more, a price{' '}
        {SIGNAL_LIMITS.priceFall * 100}% below its past-year high (needs history from the Risk tab), dividends lower
        than five years earlier, or a payout above {SIGNAL_LIMITS.highPayout * 100}% of earnings (above{' '}
        {SIGNAL_LIMITS.overPayout * 100}%, or during a loss, is a warning). Option-income funds often trip these, because
        their payouts vary by design.
      </Text>
    </Paper>
  );
}
