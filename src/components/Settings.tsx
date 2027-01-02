import { Button, Checkbox, Divider, NativeSelect, NumberInput, Stack, Text, Title } from '@mantine/core';
import { IconRoute } from '@tabler/icons-react';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Profile } from '../lib/allocation';
import { NO_CATEGORY_OPTIONS, PROVIDER_OPTIONS } from '../lib/categories';
import { loadApiKey, loadMassiveKey, storeApiKey, storeMassiveKey } from '../lib/apiKey';
import { autoFetch, setAutoFetch } from '../lib/fetchAll';
import { OVERLAP_LIMIT } from '../lib/lookThrough';
import { SECTOR_LIMIT } from '../lib/sectors';
import { jobState, subscribe } from '../lib/historyJob';
import type { AppData } from '../lib/types';
import { DAILY_LIMIT, usage } from '../lib/usage';
import Backup from './Backup';
import KeyField from './KeyField';
import ThemeToggle from './ThemeToggle';

interface Props {
  profile: Profile;
  onProfile: (profile: Profile) => void;
  lastBackup?: string;
  onDownload: () => void;
  onRestore: (d: AppData) => void;
  onTour: () => void;
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title}>
    <Title order={3} size="h4" mb="xs">
      {title}
    </Title>
    <Stack gap="sm">{children}</Stack>
  </section>
);

/** Everything about the app itself rather than a portfolio. */
export default function Settings({ profile, onProfile, lastBackup, onDownload, onRestore, onTour }: Props) {
  const [auto, setAuto] = useState(autoFetch);
  // Taking a key away halfway through a lookup would only confuse it.
  const looking = useSyncExternalStore(subscribe, jobState).running;

  return (
    <Stack gap="lg">
      <Section title="Getting started">
        <div>
          <Button variant="light" leftSection={<IconRoute size={16} />} onClick={onTour}>
            Take the tour
          </Button>
        </div>
        <Text size="sm" c="dimmed">
          A walk through the app with an example portfolio. Yours is not changed.
        </Text>
      </Section>
      <Divider />

      <Section title="Appearance">
        <div>
          <ThemeToggle />
        </div>
      </Section>
      <Divider />

      <Section title="API keys">
        <Text size="sm" c="dimmed">
          For looking up prices, dividends and fund details. Keys are saved in this browser only and are left out of
          backups.
        </Text>
        <KeyField
          name="Massive"
          hint="Prices and dividends for most symbols, quickly."
          url="https://massive.com/"
          saved={loadMassiveKey()}
          disabled={looking}
          onSave={storeMassiveKey}
        />
        <KeyField
          name="Alpha Vantage"
          hint="Fund holdings, fees, returns and mutual funds. 25 requests a day."
          url="https://www.alphavantage.co/support/#api-key"
          saved={loadApiKey()}
          disabled={looking}
          onSave={storeApiKey}
        />
        <Text size="sm">
          Alpha Vantage requests left today: {usage().remaining} of {DAILY_LIMIT}.
        </Text>
        <Checkbox
          label="Fetch everything by itself each time I open the app, until nothing is missing"
          description="It uses that day's Alpha Vantage requests, leaving none for other lookups."
          checked={auto}
          onChange={(e) => {
            setAutoFetch(e.currentTarget.checked);
            setAuto(e.currentTarget.checked);
          }}
        />
      </Section>
      <Divider />

      <Section title="Preferences">
        <NumberInput
          label="Monthly dividend income you want"
          description="Used by the Overview, Plan and Stress test."
          prefix="$"
          thousandSeparator=","
          min={0}
          allowNegative={false}
          value={profile.incomeTarget ?? ''}
          onChange={(v) => onProfile({ ...profile, incomeTarget: typeof v === 'number' ? v : undefined })}
        />
        <NativeSelect
          label="Example funds from"
          description="Which funds the Plan suggests."
          value={profile.provider ?? 'any'}
          onChange={(e) =>
            onProfile({ ...profile, provider: e.currentTarget.value as Profile['provider'], picks: undefined })
          }
          data={PROVIDER_OPTIONS}
        />
        <NativeSelect
          label="Holdings with no category"
          description="For those that neither you, the built-in fund list nor a lookup has classified."
          value={profile.noCategory ?? 'auto'}
          onChange={(e) => onProfile({ ...profile, noCategory: e.currentTarget.value as Profile['noCategory'] })}
          data={NO_CATEGORY_OPTIONS}
        />
        <NumberInput
          label="Warn when one sector reaches"
          description={`Share of your stock money. ${SECTOR_LIMIT}% if left empty.`}
          suffix="%"
          min={1}
          max={100}
          allowNegative={false}
          clampBehavior="blur"
          placeholder={`${SECTOR_LIMIT}%`}
          defaultValue={profile.sectorLimit ?? SECTOR_LIMIT}
          onChange={(v) => onProfile({ ...profile, sectorLimit: typeof v === 'number' ? v : undefined })}
        />
        <NumberInput
          label="Call two funds duplicates when they share"
          description={`Used by the Overview and What you own. ${OVERLAP_LIMIT}% if left empty.`}
          suffix="%"
          min={1}
          max={100}
          allowNegative={false}
          clampBehavior="blur"
          placeholder={`${OVERLAP_LIMIT}%`}
          defaultValue={profile.overlapLimit ?? OVERLAP_LIMIT}
          onChange={(v) => onProfile({ ...profile, overlapLimit: typeof v === 'number' ? v : undefined })}
        />
      </Section>
      <Divider />

      <Backup lastAt={lastBackup} onDownload={onDownload} onRestore={onRestore} />
    </Stack>
  );
}
