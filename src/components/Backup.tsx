import { Button, FileButton, Group, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconDownload, IconRestore } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { loadCache, mergeCaches, readBackupCache, saveCache } from '../lib/market';
import { parseData } from '../lib/storage';
import type { AppData } from '../lib/types';

interface Props {
  /** When the last backup was downloaded. */
  lastAt?: string;
  onDownload: () => void;
  onRestore: (d: AppData) => void;
}

export default function Backup({ lastAt, onDownload, onRestore }: Props) {
  const [message, setMessage] = useState('');
  const reset = useRef<() => void>(null);

  async function restore(file: File | null) {
    if (!file) return;
    try {
      const contents = await file.text();
      const restored = parseData(contents);
      const history = readBackupCache(contents);
      modals.openConfirmModal({
        title: 'Restore backup?',
        children: <Text size="sm">This replaces every portfolio saved in this browser.</Text>,
        labels: { confirm: 'Restore', cancel: 'Cancel' },
        confirmProps: { color: 'red' },
        zIndex: 300, // above the settings panel
        onConfirm: () => {
          saveCache(mergeCaches(loadCache(), history));
          onRestore(restored);
          setMessage('Backup restored.');
        },
      });
    } catch (err) {
      setMessage((err as Error).message);
    }
    reset.current?.();
  }

  return (
    <section aria-label="Backup">
      <Title order={3} size="h4" mb="xs">
        Backup
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Your data lives only in this browser. Clearing site data erases it, so keep a backup.
        Backups include saved price, dividend and fund lookups, but not your API keys.
      </Text>
      <Text size="sm" mb="sm">
        {lastAt ? `Last backup: ${new Date(lastAt).toLocaleString()}.` : 'No backup yet from this browser.'}
      </Text>
      <Group>
        <Button variant="light" onClick={onDownload} leftSection={<IconDownload size={16} />}>
          Download backup
        </Button>
        <FileButton onChange={restore} accept=".json,application/json" resetRef={reset}>
          {(props) => (
            <Button {...props} variant="default" leftSection={<IconRestore size={16} />}>
              Restore from backup
            </Button>
          )}
        </FileButton>
      </Group>
      {message && (
        <Text mt="sm" role="status">
          {message}
        </Text>
      )}
    </section>
  );
}
