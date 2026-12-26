import { Button, Group, NativeSelect, Table, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconArrowDown, IconArrowsSort, IconArrowUp, IconSearch } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { sortRows, type SortValue, type TableSort } from '../lib/tableSort';

export interface Column<T> {
  label: string;
  /** What the column sorts by; without it the column cannot be sorted. */
  value?: (row: T) => SortValue;
  cell: (row: T) => ReactNode;
  right?: boolean;
  width?: number;
}

export interface Choice<T> {
  label: string;
  options: { label: string; test: (row: T) => boolean }[];
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** Text the search box matches; without it there is no search box. */
  search?: (row: T) => string;
  searchLabel?: string;
  filters?: Choice<T>[];
  /** Most rows to show, after filtering and sorting. */
  limit?: number;
  minWidth?: number;
}

/** A table with sortable columns. The first column names the row. */
export default function DataTable<T>({ columns, rows, rowKey, search, searchLabel = 'Search', filters = [], limit, minWidth = 280 }: Props<T>) {
  const [sort, setSort] = useState<TableSort>();
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<Record<string, string>>({});

  const query = text.trim().toLowerCase();
  const matches = rows.filter(
    (row) =>
      (!query || !search || search(row).toLowerCase().includes(query)) &&
      filters.every((f) => f.options.find((o) => o.label === chosen[f.label])?.test(row) ?? true),
  );
  const by = columns.find((c) => c.label === sort?.key);
  const sorted = by?.value ? sortRows(matches, by.value, sort!.descending) : matches;
  const shown = limit ? sorted.slice(0, limit) : sorted;
  const filtered = matches.length !== rows.length;
  const changed = sort || text || Object.values(chosen).some(Boolean);

  function toggle({ label, value }: Column<T> & Required<Pick<Column<T>, 'value'>>) {
    const active = sort?.key === label;
    // Text starts A to Z; numbers start with the largest.
    const first = !rows.some((r) => typeof value(r) === 'string');
    setSort({ key: label, descending: active ? !sort.descending : first });
  }

  return (
    <>
      {(search || filters.length > 0 || changed) && (
        <Group align="flex-end" mb="sm">
          {search && (
            <TextInput
              label={searchLabel}
              leftSection={<IconSearch size={16} />}
              w={220}
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
            />
          )}
          {filters.map((f) => (
            <NativeSelect
              key={f.label}
              label={f.label}
              value={chosen[f.label] ?? ''}
              onChange={(e) => {
                const value = e.currentTarget.value;
                setChosen((c) => ({ ...c, [f.label]: value }));
              }}
              data={[{ value: '', label: 'All' }, ...f.options.map((o) => ({ value: o.label, label: o.label }))]}
            />
          ))}
          {changed && (
            <Button
              variant="subtle"
              color="gray"
              onClick={() => {
                setSort(undefined);
                setText('');
                setChosen({});
              }}
            >
              Reset
            </Button>
          )}
        </Group>
      )}
      <Table.ScrollContainer minWidth={minWidth}>
        <Table striped highlightOnHover className="figures">
          <Table.Thead>
            <Table.Tr>
              {columns.map((c) => {
                const active = sort?.key === c.label;
                const Icon = !active ? IconArrowsSort : sort.descending ? IconArrowDown : IconArrowUp;
                return (
                  <Table.Th
                    key={c.label}
                    w={c.width}
                    ta={c.right ? 'right' : undefined}
                    aria-sort={!active ? undefined : sort.descending ? 'descending' : 'ascending'}
                  >
                    {c.value ? (
                      <UnstyledButton
                        fz="sm"
                        fw={700}
                        ta={c.right ? 'right' : undefined}
                        onClick={() => toggle({ ...c, value: c.value! })}
                      >
                        {c.label} <Icon size={14} opacity={active ? 1 : 0.4} aria-hidden />
                      </UnstyledButton>
                    ) : (
                      c.label
                    )}
                  </Table.Th>
                );
              })}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((row) => (
              <Table.Tr key={rowKey(row)}>
                {columns.map((c, i) =>
                  i === 0 ? (
                    <Table.Th key={c.label} scope="row">
                      {c.cell(row)}
                    </Table.Th>
                  ) : (
                    <Table.Td key={c.label} ta={c.right ? 'right' : undefined}>
                      {c.cell(row)}
                    </Table.Td>
                  ),
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {(filtered || shown.length < matches.length) && (
        <Text size="sm" c="dimmed" mt="xs" role="status">
          {matches.length === 0
            ? 'Nothing matches.'
            : `Showing ${shown.length} of ${matches.length}${filtered ? ` matching (${rows.length} in all)` : ''}.`}
        </Text>
      )}
    </>
  );
}
