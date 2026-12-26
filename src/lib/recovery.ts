// For when the app cannot run: these work from local storage alone, not from app state.
import { download } from './download';
import { CORRUPT_KEY, STORAGE_KEY } from './storage';

const MARKET_KEY = 'portfolio-analyzer:market';

/** Saves what is stored as a file, in the backup's shape where it can be read. False if nothing is stored. */
export function downloadSaved(): boolean {
  const data = localStorage.getItem(STORAGE_KEY);
  if (data === null) return false;
  let text = data;
  try {
    const market = localStorage.getItem(MARKET_KEY);
    text = JSON.stringify({ ...JSON.parse(data), ...(market && { market: JSON.parse(market) }) }, null, 2);
  } catch {
    /* save it just as it is */
  }
  download(`portfolio-recovery-${new Date().toLocaleDateString('en-CA')}.json`, text, 'application/json');
  return true;
}

/** Moves the saved data and lookups aside, so the app starts empty. Nothing is deleted. */
export function setAside() {
  for (const [from, to] of [
    [STORAGE_KEY, CORRUPT_KEY],
    [MARKET_KEY, `${CORRUPT_KEY}-market`],
  ]) {
    const text = localStorage.getItem(from);
    if (text === null) continue;
    localStorage.setItem(to, text);
    localStorage.removeItem(from);
  }
}
