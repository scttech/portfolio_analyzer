import { Button, FileButton, Group, List, NativeSelect, Paper, SimpleGrid, Spoiler, Text, Title } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { FIELDS, guessMapping, parseCsv, toHoldings, type CsvTable, type FieldKey, type Mapping } from '../lib/csv';
import type { Holding } from '../lib/types';

interface Props {
  hasHoldings: boolean;
  onImport: (holdings: Holding[], mode: 'replace' | 'add') => void;
}

export default function CsvImport({ hasHoldings, onImport }: Props) {
  const [table, setTable] = useState<CsvTable>();
  const [mapping, setMapping] = useState<Mapping>({});
  const [message, setMessage] = useState('');
  const reset = useRef<() => void>(null);

  async function pick(file: File | null) {
    if (!file) return;
    const parsed = parseCsv(await file.text());
    reset.current?.(); // allow picking the same file again
    setMessage(parsed.rows.length ? '' : 'No rows found in that file.');
    setTable(parsed.rows.length ? parsed : undefined);
    setMapping(guessMapping(parsed.headers));
  }

  const ready = mapping.symbol !== undefined && mapping.shares !== undefined;
  const result = table && ready ? toHoldings(table, mapping) : undefined;

  function finish(mode: 'replace' | 'add') {
    if (!result) return;
    onImport(result.holdings, mode);
    setMessage(`Holdings imported: ${result.holdings.length}.`);
    setTable(undefined);
  }

  return (
    <Paper>
      <Title order={2} size="h3" mb="xs">
        Import from CSV
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Use a positions export from your broker. The file is read in your browser and never uploaded.
      </Text>
      <FileButton onChange={pick} accept=".csv,text/csv" resetRef={reset}>
        {(props) => (
          <Button {...props} variant="light" leftSection={<IconUpload size={16} />}>
            Choose CSV file
          </Button>
        )}
      </FileButton>
      {message && (
        <Text mt="sm" role="status">
          {message}
        </Text>
      )}
      {table && (
        <>
          <Text mt="md" mb="xs">
            Check which column holds each value.
          </Text>
          <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }}>
            {FIELDS.map((f) => (
              <NativeSelect
                key={f.key}
                label={f.label}
                withAsterisk={f.required}
                value={mapping[f.key] ?? ''}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  setMapping((m) => ({ ...m, [f.key as FieldKey]: value === '' ? undefined : Number(value) }));
                }}
                data={[
                  { value: '', label: '(not in file)' },
                  ...table.headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` })),
                ]}
              />
            ))}
          </SimpleGrid>
          {result && (
            <>
              <Text mt="md">
                {result.holdings.length} holdings found:{' '}
                {result.holdings.map((h) => `${h.symbol} (${h.shares})`).join(', ') || 'none'}
              </Text>
              {result.skipped.length > 0 && (
                <Spoiler maxHeight={26} showLabel="Show skipped rows" hideLabel="Hide" mt="xs">
                  <Text size="sm">{result.skipped.length} rows will be skipped:</Text>
                  <List size="sm">
                    {result.skipped.map((s, i) => (
                      <List.Item key={i}>
                        {s.text}: {s.reason}
                      </List.Item>
                    ))}
                  </List>
                </Spoiler>
              )}
              <Group mt="md">
                <Button disabled={!result.holdings.length} onClick={() => finish('replace')}>
                  {hasHoldings ? 'Replace holdings' : 'Import'}
                </Button>
                {hasHoldings && (
                  <Button variant="default" disabled={!result.holdings.length} onClick={() => finish('add')}>
                    Add to existing
                  </Button>
                )}
                <Button variant="subtle" color="gray" onClick={() => setTable(undefined)}>
                  Cancel
                </Button>
              </Group>
            </>
          )}
        </>
      )}
    </Paper>
  );
}
