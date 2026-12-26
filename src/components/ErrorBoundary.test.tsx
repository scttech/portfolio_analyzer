// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from '../lib/storage';
import { catchDownloads, pageText, readBlob, show } from '../test/render';
import ErrorBoundary from './ErrorBoundary';

let broken = true;
function Fragile() {
  if (broken) throw new Error('boom');
  return <p>Fine</p>;
}
const reload = vi.fn();

beforeEach(() => {
  broken = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('location', { reload });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a broken view', () => {
  it('says so, keeps the rest of the page, and can be tried again', async () => {
    const { user } = show(
      <>
        <p>Elsewhere</p>
        <ErrorBoundary>
          <Fragile />
        </ErrorBoundary>
      </>,
    );
    expect(pageText()).toContain('This view ran into a problem');
    expect(pageText()).toContain('boom');
    expect(screen.getByText('Elsewhere')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Reload the page' }));
    expect(reload).toHaveBeenCalled();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Fine')).toBeTruthy();
  });

  it('tries again when what it shows changes', async () => {
    function Views() {
      const [clicks, setClicks] = useState(0);
      return (
        <>
          <button onClick={() => setClicks(clicks + 1)}>Change</button>
          {/* Only every second click changes the key. */}
          <ErrorBoundary resetKeys={[Math.floor(clicks / 2)]}>
            <Fragile />
          </ErrorBoundary>
        </>
      );
    }
    const { user } = show(<Views />);
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.queryByText('Fine')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByText('Fine')).toBeTruthy();
  });
});

describe('a broken app', () => {
  const whole = () =>
    show(
      <ErrorBoundary whole>
        <Fragile />
      </ErrorBoundary>,
    );

  it('downloads the saved data with the lookups, as a backup would', async () => {
    localStorage.setItem(STORAGE_KEY, '{"version":1,"portfolios":[]}');
    localStorage.setItem('portfolio-analyzer:market', '{"KO":{}}');
    const downloads = catchDownloads();
    const { user } = whole();
    await user.click(screen.getByRole('button', { name: 'Download my data' }));
    expect(JSON.parse(await readBlob(downloads[0].blob))).toEqual({ version: 1, portfolios: [], market: { KO: {} } });
  });

  it('downloads unreadable data as it is, and says when there is none', async () => {
    const downloads = catchDownloads();
    const { user } = whole();
    await user.click(screen.getByRole('button', { name: 'Download my data' }));
    expect(pageText()).toContain('There is no saved data');
    localStorage.setItem(STORAGE_KEY, 'not json');
    await user.click(screen.getByRole('button', { name: 'Download my data' }));
    expect(await readBlob(downloads[0].blob)).toBe('not json');
  });

  it('starts fresh only after asking, setting the old data aside', async () => {
    localStorage.setItem(STORAGE_KEY, 'old');
    const { user } = whole();
    await user.click(screen.getByRole('button', { name: 'Start fresh…' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(localStorage.getItem(STORAGE_KEY)).toBe('old');
    await user.click(screen.getByRole('button', { name: 'Start fresh…' }));
    await user.click(screen.getByRole('button', { name: 'Yes, start fresh' }));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem('portfolio-analyzer:unreadable')).toBe('old');
    expect(reload).toHaveBeenCalled();
  });
});
