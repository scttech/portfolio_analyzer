import { Alert, Button, Group, Text } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';

interface Props {
  due: 'never' | 'changed' | undefined;
  onDownload: () => void;
  onLater: () => void;
}

export default function BackupReminder({ due, onDownload, onLater }: Props) {
  if (!due) return null;
  return (
    <Alert color="blue" title={due === 'never' ? 'You have no backup yet' : 'You have changes that are not backed up'}>
      <Text size="sm" mb="xs">
        Your portfolios are saved only in this browser. Clearing its data would erase them.
      </Text>
      <Group gap="xs">
        <Button size="xs" onClick={onDownload} leftSection={<IconDownload size={14} />}>
          Back up now
        </Button>
        <Button size="xs" variant="subtle" color="gray" onClick={onLater}>
          Not now
        </Button>
      </Group>
    </Alert>
  );
}
