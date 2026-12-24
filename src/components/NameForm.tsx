import { Button, Group, TextInput } from '@mantine/core';
import { modals } from '@mantine/modals';
import { useState, type FormEvent } from 'react';

function NameForm({ initial, onSubmit }: { initial: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(initial);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit(name.trim());
    modals.closeAll();
  }
  return (
    <form onSubmit={submit}>
      <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus />
      <Group justify="flex-end" mt="md">
        <Button type="submit" disabled={!name.trim()}>
          Save
        </Button>
      </Group>
    </form>
  );
}

export function askName(title: string, initial: string, onSubmit: (name: string) => void) {
  modals.open({ title, children: <NameForm initial={initial} onSubmit={onSubmit} /> });
}
