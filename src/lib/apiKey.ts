// Keys are kept apart from portfolio data so they never end up in a backup file.
// Only the dev server reads .env.local. Production builds drop those branches,
// so the keys are not copied into the published JavaScript.
const listeners = new Set<() => void>();
let version = 0;

/** So every view notices a key being saved or removed. */
export const subscribeKeys = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const keysVersion = () => version;

function keyStore(name: string, devKey: string) {
  // Used only when storage is blocked, so a key still lasts until the page closes.
  let unsaved = '';
  return {
    load(): { key: string; fromEnv: boolean } {
      let saved = unsaved;
      try {
        saved = localStorage.getItem(name) ?? unsaved;
      } catch {
        /* storage blocked */
      }
      return saved ? { key: saved, fromEnv: false } : { key: devKey.trim(), fromEnv: Boolean(devKey.trim()) };
    },
    store(key: string) {
      try {
        if (key) localStorage.setItem(name, key);
        else localStorage.removeItem(name);
        unsaved = '';
      } catch {
        unsaved = key;
      }
      version++;
      listeners.forEach((l) => l());
    },
  };
}

const alpha = keyStore('portfolio-analyzer:api-key', import.meta.env.DEV ? (import.meta.env.VITE_ALPHA_VANTAGE_KEY ?? '') : '');
const massive = keyStore('portfolio-analyzer:massive-key', import.meta.env.DEV ? (import.meta.env.VITE_MASSIVE_KEY ?? '') : '');

export const loadApiKey = alpha.load;
export const storeApiKey = alpha.store;
export const loadMassiveKey = massive.load;
export const storeMassiveKey = massive.store;
