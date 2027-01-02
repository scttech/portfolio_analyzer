import { Alert, Badge, Button, Group, Paper, Progress, Stack, Text, Title } from '@mantine/core';
import { lazy, Suspense } from 'react';
import { money } from '../format';
import type { AccountType } from '../lib/accounts';
import type { Profile } from '../lib/allocation';
import { loadCache } from '../lib/market';
import { overview, type Check, type Status } from '../lib/overview';
import type { Category } from '../lib/categories';
import type { SectorChoice } from '../lib/sectors';
import type { Holding } from '../lib/types';
import Summary from './Summary';

const AssetAllocation = lazy(() => import('./AssetAllocation'));
const SectorAllocation = lazy(() => import('./SectorAllocation'));

interface Props {
  holdings: Holding[];
  profile: Profile;
  account?: AccountType;
  onOpen: (tab: Check['tab'] | 'categories') => void;
  onSector?: (symbol: string, sector: SectorChoice | undefined) => void;
  onCategory?: (symbol: string, category: Category | undefined) => void;
}

const STATUS: Record<Status, { label: string; color: string }> = {
  attention: { label: 'Look at this', color: 'red' },
  unknown: { label: 'Not fully checked', color: 'gray' },
  ok: { label: 'Looks fine', color: 'teal' },
};
const TABS: Record<Check['tab'], string> = {
  dividends: 'Dividends',
  sources: 'Income sources',
  exposure: 'What you own',
  risk: 'Risk',
  add: 'Add money',
  plan: 'Plan',
  portfolio: 'Portfolio',
};

export default function Overview({ holdings, profile, account, onOpen, onSector, onCategory }: Props) {
  if (!holdings.length) {
    return (
      <Alert color="blue">
        <Group justify="space-between">
          <Text size="sm">Add or import holdings to see an overview.</Text>
          <Button size="xs" onClick={() => onOpen('portfolio')}>
            Open Portfolio
          </Button>
        </Group>
      </Alert>
    );
  }

  const { summary, checks, fees } = overview(holdings, profile, loadCache());
  const monthly = summary.income / 12;
  const goal = profile.incomeTarget;
  const progress = goal ? (monthly / goal) * 100 : 0;
  const attention = checks.filter((c) => c.status === 'attention').length;

  return (
    <Stack gap="lg">
      <Summary summary={summary} account={account} />

      <Paper>
        <Title order={2} size="h3" mb="xs">
          Asset allocation
        </Title>
        <Suspense fallback={<Text size="sm">Loading chart…</Text>}>
          <AssetAllocation holdings={holdings} onReview={() => onOpen('categories')} onCategory={onCategory} />
        </Suspense>
      </Paper>

      <Paper>
        <Title order={2} size="h3" mb="xs">
          Sector allocation
        </Title>
        <Suspense fallback={<Text size="sm">Loading chart…</Text>}>
          <SectorAllocation holdings={holdings} limit={profile.sectorLimit} provider={profile.provider} onSector={onSector} />
        </Suspense>
      </Paper>

      <Paper>
        <Title order={2} size="h3" mb="xs">
          Income goal
        </Title>
        {goal ? (
          <>
            <Text mb="xs">
              <b>{money(monthly)}</b> of {money(goal)} a month, {Math.round(progress)}% of the way.
            </Text>
            <Progress value={Math.min(progress, 100)} size="lg" aria-label="Progress toward monthly income goal" />
          </>
        ) : (
          <Group justify="space-between">
            <Text size="sm">Set the monthly dividend income you want to track progress toward it.</Text>
            <Button size="xs" variant="default" onClick={() => onOpen('plan')}>
              Open Plan
            </Button>
          </Group>
        )}
        {fees && (
          <Text size="sm" mt="sm">
            Fund fees: about {money(fees.yearly)} a year{fees.complete ? '' : ' for the funds checked so far'}.
          </Text>
        )}
      </Paper>

      <Paper>
        <Title order={2} size="h3" mb="xs" data-tour="checks">
          {attention ? `${attention} ${attention === 1 ? 'thing' : 'things'} to look at` : 'Checks'}
        </Title>
        <Text size="sm" c="dimmed" mb="md">
          Simple rules applied to saved data; opening this page costs no requests. Something to look at is not
          necessarily something to change, and this is not financial advice.
        </Text>
        <Stack gap="md" component="ul" p={0} m={0} style={{ listStyle: 'none' }}>
          {checks.map((c) => (
            <Group key={c.title} component="li" justify="space-between" align="flex-start" gap="xs">
              <div style={{ flex: '1 1 260px' }}>
                <Group gap="xs" mb={2}>
                  <Text fw={700}>{c.title}</Text>
                  <Badge variant="light" color={STATUS[c.status].color}>
                    {STATUS[c.status].label}
                  </Badge>
                </Group>
                <Text size="sm">{c.detail}</Text>
              </div>
              <Button size="xs" variant="default" onClick={() => onOpen(c.tab)} aria-label={`Open ${TABS[c.tab]} for ${c.title}`}>
                Open {TABS[c.tab]}
              </Button>
            </Group>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
