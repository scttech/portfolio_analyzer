// Remembers when a backup was last downloaded and whether anything you entered
// has changed since. Figures that a lookup can fetch again do not count.
import { download } from './download';
import { loadCache } from './market';
import type { AppData, Holding } from './types';

export interface BackupRecord {
  at?: string;
  fingerprint?: string;
  snoozedUntil?: string;
}

const KEY = 'portfolio-analyzer:backup';
export const SNOOZE_DAYS = 7;

export function loadBackupRecord(): BackupRecord {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as BackupRecord) : {};
  } catch {
    return {};
  }
}

export function saveBackupRecord(record: BackupRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    /* the reminder just comes back */
  }
}

const entered = (h: Holding) => [
  h.symbol,
  // Sized holdings change their share count whenever the price does.
  h.targetAmount ?? h.shares,
  h.costPerShare,
  h.category,
  h.stock,
  h.priceManual ? h.price : undefined,
  h.dividendManual ? h.annualDividend : undefined,
];

/** Short stand-in for everything you would lose. */
export function fingerprint(data: AppData) {
  const text = JSON.stringify([data.portfolios.map((p) => [p.name, p.kind, p.holdings.map(entered), ...(p.account ? [p.account] : [])]), data.profile ?? {}]);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) | 0;
  return `${text.length}:${hash >>> 0}`;
}

/** Why a reminder is due, if it is. */
export function backupDue(data: AppData, record: BackupRecord, now = new Date()): 'never' | 'changed' | undefined {
  if (!data.portfolios.some((p) => p.holdings.length)) return undefined;
  if (record.snoozedUntil && Date.parse(record.snoozedUntil) > now.getTime()) return undefined;
  if (!record.at) return 'never';
  return record.fingerprint === fingerprint(data) ? undefined : 'changed';
}

export const backedUp = (data: AppData, now = new Date()): BackupRecord => ({
  at: now.toISOString(),
  fingerprint: fingerprint(data),
});

export const snoozed = (record: BackupRecord, now = new Date()): BackupRecord => ({
  ...record,
  snoozedUntil: new Date(now.getTime() + SNOOZE_DAYS * 86_400_000).toISOString(),
});

export function downloadBackup(data: AppData) {
  download(
    `portfolio-backup-${new Date().toLocaleDateString('en-CA')}.json`,
    JSON.stringify({ ...data, market: loadCache() }, null, 2),
    'application/json',
  );
}
