import { Alert } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';

export default function Disclaimer() {
  return (
    <Alert color="yellow" title="Not financial advice" icon={<IconAlertTriangle />} role="note">
      This tool is for education and illustration only. Figures come from what you enter, import or look up and may be
      wrong or out of date. Dividends can be cut and investments can lose value. Talk to a licensed financial
      professional before making decisions.
    </Alert>
  );
}
