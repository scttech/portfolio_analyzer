// Runs before each test file. Screen tests ask for a simulated browser with
// "@vitest-environment jsdom"; this fills in what that browser lacks.
import { afterEach, beforeEach, vi } from 'vitest';

beforeEach(() => {
  // No test reaches the real services. See fakeApi.ts for pretend answers.
  vi.stubGlobal('fetch', async (url: unknown) => {
    throw new Error(`Unexpected request: ${String(url)}`);
  });
});

afterEach(async () => {
  if (typeof window !== 'undefined') {
    const { cleanup } = await import('@testing-library/react');
    const { modals } = await import('@mantine/modals');
    modals.closeAll();
    cleanup();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  }
  vi.unstubAllGlobals();
});

if (typeof window !== 'undefined') {
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
}
