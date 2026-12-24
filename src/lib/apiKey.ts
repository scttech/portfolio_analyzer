// Kept apart from portfolio data so it never ends up in a backup file.
const KEY = 'portfolio-analyzer:api-key';

// Only the dev server reads .env.local. Production builds drop this branch,
// so the key is not copied into the published JavaScript.
const devKey: string = import.meta.env.DEV ? (import.meta.env.VITE_ALPHA_VANTAGE_KEY ?? '') : '';

export function loadApiKey(): { key: string; fromEnv: boolean } {
  let saved = '';
  try {
    saved = localStorage.getItem(KEY) ?? '';
  } catch {
    /* storage blocked */
  }
  return saved ? { key: saved, fromEnv: false } : { key: devKey.trim(), fromEnv: Boolean(devKey.trim()) };
}

export function storeApiKey(key: string) {
  try {
    if (key) localStorage.setItem(KEY, key);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the key lasts until the page closes */
  }
}
