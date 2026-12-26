// @vitest-environment jsdom
// What depends on the browser: downloads, saved data and the backup record.
import { describe, expect, it, vi } from 'vitest';
import { catchDownloads, holding, readBlob, saveCacheFixture } from '../test/render';
import { backedUp, downloadBackup, loadBackupRecord, saveBackupRecord } from './backupStatus';
import { emptyData, loadData, saveData, STORAGE_KEY } from './storage';
import type { AppData } from './types';

const data: AppData = { version: 1, portfolios: [{ id: 'a', name: 'a', kind: 'current', updatedAt: '', holdings: [holding('VTI', 1)] }] };
const blocked = (method: 'getItem' | 'setItem') =>
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new Error('blocked');
  });

describe('saved portfolios', () => {
  it('starts fresh, then reads back what was saved', () => {
    expect(loadData().data.portfolios[0].name).toBe('My portfolio');
    expect(saveData(data)).toBeUndefined();
    expect(loadData()).toEqual({ data: { ...data, profile: undefined } });
  });

  it('sets unreadable data aside and says so', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    const loaded = loadData();
    expect(loaded.warning).toContain('could not be read');
    expect(localStorage.getItem('portfolio-analyzer:unreadable')).toBe('{broken');
  });

  it('warns when the browser blocks storage', () => {
    let spy = blocked('getItem');
    expect(loadData().warning).toContain('blocking local storage');
    spy.mockRestore();
    spy = blocked('setItem');
    expect(saveData(emptyData())).toContain('Could not save');
    spy.mockRestore();
  });
});

describe('backup record', () => {
  it('is remembered, and survives damage or a full browser', () => {
    const record = backedUp(data);
    saveBackupRecord(record);
    expect(loadBackupRecord()).toEqual(record);
    localStorage.setItem('portfolio-analyzer:backup', 'nonsense');
    expect(loadBackupRecord()).toEqual({});
    const spy = blocked('setItem');
    expect(() => saveBackupRecord(record)).not.toThrow();
    spy.mockRestore();
  });

  it('downloads portfolios with their lookups and no keys', async () => {
    saveCacheFixture({ VTI: { price: 300 } });
    localStorage.setItem('portfolio-analyzer:api-key', 'secret');
    const files = catchDownloads();
    downloadBackup(data);
    expect(files[0].name).toMatch(/^portfolio-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const text = await readBlob(files[0].blob);
    expect(JSON.parse(text)).toMatchObject({ portfolios: [{ name: 'a' }], market: { VTI: { price: 300 } } });
    expect(text).not.toContain('secret');
  });
});
