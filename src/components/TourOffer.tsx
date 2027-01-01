import { Alert, Button, Group, Text } from '@mantine/core';
import { IconRoute } from '@tabler/icons-react';
import { useState } from 'react';

const KEY = 'portfolio-analyzer:tour-offer';

/** Stops the offer for good, once you have taken the tour or turned it down. */
export function tourAnswered() {
  try {
    localStorage.setItem(KEY, 'answered');
  } catch {
    /* storage blocked: it is offered again next time */
  }
}

function answered() {
  try {
    return localStorage.getItem(KEY) === 'answered';
  } catch {
    return false;
  }
}

/** For someone with nothing entered yet, who would not know to look in Settings. */
export default function TourOffer({ onTour }: { onTour: () => void }) {
  const [hidden, setHidden] = useState(answered);
  if (hidden) return null;

  return (
    <Alert color="teal" title="New here? Take the tour">
      <Text size="sm" mb="xs">
        A short walk through the app with an example portfolio. It is in Settings too.
      </Text>
      <Group gap="xs">
        <Button size="xs" onClick={onTour} leftSection={<IconRoute size={14} />}>
          Start the tour
        </Button>
        <Button
          size="xs"
          variant="subtle"
          color="gray"
          onClick={() => {
            tourAnswered();
            setHidden(true);
          }}
        >
          No thanks
        </Button>
      </Group>
    </Alert>
  );
}
