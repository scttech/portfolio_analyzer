import { Anchor, Button, Group, PasswordInput, Text } from '@mantine/core';
import { useState, type FormEvent } from 'react';

interface Props {
  name: string;
  hint: string;
  url: string;
  saved: { key: string; fromEnv: boolean };
  disabled: boolean;
  onSave: (key: string) => void;
}

export default function KeyField({ name, hint, url, saved, disabled, onSave }: Props) {
  const [draft, setDraft] = useState('');

  if (saved.key) {
    return (
      <Group gap="xs">
        <Text size="sm">
          {name} key {saved.fromEnv ? 'from .env.local' : 'saved'}.
        </Text>
        {!saved.fromEnv && (
          <Button variant="subtle" color="gray" size="compact-sm" disabled={disabled} onClick={() => onSave('')}>
            Forget {name} key
          </Button>
        )}
      </Group>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(draft.trim());
    setDraft('');
  };

  return (
    <form onSubmit={submit}>
      <Group align="flex-end">
        <PasswordInput
          label={`${name} API key`}
          description={hint}
          autoComplete="off"
          w={320}
          value={draft}
          onChange={(e) => setDraft(e.currentTarget.value)}
        />
        <Button type="submit" disabled={!draft.trim()}>
          Save {name} key
        </Button>
        <Anchor href={url} target="_blank" rel="noreferrer" size="sm">
          Get a free key
        </Anchor>
      </Group>
    </form>
  );
}
