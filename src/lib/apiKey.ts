// Keys are kept apart from portfolio data so they never end up in a backup file.
// Only the dev server reads .env.local. Production builds drop those branches,
// so the keys are not copied into the published JavaScript.
function keyStore(name: string, devKey: string) {
  return {
    load(): { key: string; fromEnv: boolean } {
      let saved = '';
      try {
        saved = localStorage.getItem(name) ?? '';
      } catch {
        /* storage blocked */
      }
      return saved ? { key: saved, fromEnv: false } : { key: devKey.trim(), fromEnv: Boolean(devKey.trim()) };
    },
    store(key: string) {
      try {
        if (key) localStorage.setItem(name, key);
        else localStorage.removeItem(name);
      } catch {
        /* storage blocked: the key lasts until the page closes */
      }
    },
  };
}

const alpha = keyStore('portfolio-analyzer:api-key', import.meta.env.DEV ? (import.meta.env.VITE_ALPHA_VANTAGE_KEY ?? '') : '');
const massive = keyStore('portfolio-analyzer:massive-key', import.meta.env.DEV ? (import.meta.env.VITE_MASSIVE_KEY ?? '') : '');

export const loadApiKey = alpha.load;
export const storeApiKey = alpha.store;
export const loadMassiveKey = massive.load;
export const storeMassiveKey = massive.store;
