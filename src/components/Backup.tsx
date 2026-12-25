import { Button, FileButton, Group, Paper, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconDownload, IconRestore } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { loadCache, mergeCaches, readBackupCache, saveCache } from '../lib/market';
import { download } from '../lib/download';
import { parseData } from '../lib/storage';
import type { AppData } from '../lib/types';

export default function Backup({ data, onRestore }: { data: AppData; onRestore: (d: AppData) => void }) {
  const [message, setMessage] = useState('');
  const reset = useRef<() => void>(null);

  function backUp() {
    download(
      `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ ...data, market: loadCache() }, null, 2),
      'application/json',
    );
  }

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
    <Paper>
      <Title order={2} size="h3" mb="xs">
        Backup
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Your data lives only in this browser. Clearing site data erases it, so keep a backup.
        Backups include saved price, dividend and fund lookups, but not your API keys.
      </Text>
      <Group>
        <Button variant="light" onClick={backUp} leftSection={<IconDownload size={16} />}>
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
    </Paper>
  );
}
