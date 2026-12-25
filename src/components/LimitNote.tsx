import { Alert } from '@mantine/core';
import { usage } from '../lib/usage';

/**
 * Says why part of a view is blank when Alpha Vantage cannot be asked: the day's
 * requests are used up, or there is no key.
 */
export default function LimitNote({ hasKey, missing }: { hasKey: boolean; missing: string }) {
  const { remaining, nextAt } = usage();
  if (hasKey && remaining > 0) return null;
  return (
    <Alert color="yellow" title="This is not the complete picture">
      {hasKey
        ? `Alpha Vantage's daily request limit is used up${nextAt ? `; more from ${nextAt.toLocaleString()}` : ''}.`
        : 'There is no Alpha Vantage key.'}{' '}
      Still missing: {missing}. Everything else shown is from saved lookups and Massive.
    </Alert>
  );
}
