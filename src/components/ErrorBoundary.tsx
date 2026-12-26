import { Alert, Button, Container, Group, Stack, Text, Title } from '@mantine/core';
import { Component, useState, type ReactNode } from 'react';
import { downloadSaved, setAside } from '../lib/recovery';

interface Props {
  children: ReactNode;
  /** Tries again when any of these change, such as after an edit or a change of view. */
  resetKeys?: unknown[];
  /** Around the whole app, where the way out is through the saved data. */
  whole?: boolean;
}

/** Keeps an error while drawing from blanking the page. */
export default class ErrorBoundary extends Component<Props, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidUpdate(before: Props, was: { error?: Error }) {
    // Only an error that was already showing, or the change that caused it would retry it at once.
    const changed = this.props.resetKeys?.some((key, i) => key !== before.resetKeys?.[i]);
    if (changed && was.error && this.state.error) this.setState({ error: undefined });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.whole) return <Recovery message={error.message} />;
    return (
      <Alert color="red" title="This view ran into a problem">
        <Text size="sm">The rest of the app still works, and your saved data has not been changed.</Text>
        <Text size="sm" c="dimmed" my="xs">
          {error.message}
        </Text>
        <Group>
          <Button size="xs" onClick={() => this.setState({ error: undefined })}>
            Try again
          </Button>
          <Button size="xs" variant="default" onClick={() => location.reload()}>
            Reload the page
          </Button>
        </Group>
      </Alert>
    );
  }
}

function Recovery({ message }: { message: string }) {
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);

  return (
    <Container size="sm" py="xl" role="alert">
      <Stack>
        <Title order={1} size="h2">
          Something went wrong
        </Title>
        <Text>Portfolio Analyzer could not draw the page. Your saved data is still in this browser.</Text>
        <Text size="sm" c="dimmed">
          {message}
        </Text>
        <Group>
          <Button onClick={() => location.reload()}>Reload the page</Button>
          <Button
            variant="default"
            onClick={() => setNote(downloadSaved() ? 'Downloaded your saved data.' : 'There is no saved data to download.')}
          >
            Download my data
          </Button>
        </Group>
        {note && <Text size="sm">{note}</Text>}
        <Text size="sm">
          If reloading brings you back here, the saved data may be the cause. Download it first, then start fresh: the old
          data is set aside in this browser, not deleted. API keys are kept.
        </Text>
        <Group>
          {confirming ? (
            <>
              <Button
                color="red"
                onClick={() => {
                  setAside();
                  location.reload();
                }}
              >
                Yes, start fresh
              </Button>
              <Button variant="subtle" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="subtle" color="red" onClick={() => setConfirming(true)}>
              Start fresh…
            </Button>
          )}
        </Group>
      </Stack>
    </Container>
  );
}
