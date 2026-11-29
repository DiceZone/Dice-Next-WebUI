import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canOpenKeepAliveSettings,
  downloadHttpFile,
  downloadPanelPath,
  getKeepAliveState,
  openKeepAliveItem,
  openKeepAliveSettings,
  saveDownload,
  syncNativeTheme,
} from '../../src/lib/app-bridge';

describe('native file download', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'DiceNext');
  });

  it('hands http downloads to the embedded app instead of a blob link', () => {
    const downloadUrl = vi.fn();
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: { downloadUrl } });
    expect(downloadHttpFile('/api/backup/download?name=a.zip', 'a.zip')).toBe(true);
    expect(downloadUrl).toHaveBeenCalledTimes(1);
    expect(downloadUrl.mock.calls[0][0]).toMatch(/\/api\/backup\/download\?name=a\.zip$/);
    expect(downloadUrl.mock.calls[0][1]).toBe('a.zip');
  });

  it('calls downloadUrl as a method on the injected object', () => {
    const holders: unknown[] = [];
    const downloadUrl = vi.fn(function (this: unknown) {
      holders.push(this);
    });
    const bridge = { downloadUrl };
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: bridge });
    expect(downloadHttpFile('/api/backup/download?name=a.zip', 'a.zip')).toBe(true);
    expect(holders).toEqual([bridge]);
  });

  it('falls back when the native bridge is missing', () => {
    expect(downloadHttpFile('/api/backup/download?name=a.zip', 'a.zip')).toBe(false);
  });

  it('writes small generated files through the native saver', async () => {
    const saveFile = vi.fn();
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: { saveFile } });
    await saveDownload(new Blob(['{"ok":true}'], { type: 'application/json' }), 'report.json');
    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(saveFile.mock.calls[0][1]).toBe('report.json');
    expect(saveFile.mock.calls[0][2]).toBe('application/json');
    expect(JSON.parse(atob(saveFile.mock.calls[0][0] as string))).toEqual({ ok: true });
  });

  it('streams large generated files through native chunks', async () => {
    const beginSave = vi.fn(() => 'save-1');
    const appendSave = vi.fn();
    const finishSave = vi.fn();
    Object.defineProperty(window, 'DiceNext', {
      configurable: true,
      value: { beginSave, appendSave, finishSave },
    });
    await saveDownload(new Blob(['x'.repeat(400_000)], { type: 'application/zip' }), 'images.zip');
    expect(beginSave).toHaveBeenCalledWith('images.zip', 'application/zip');
    expect(appendSave.mock.calls.length).toBeGreaterThan(1);
    expect(appendSave.mock.calls.every((call) => call[0] === 'save-1')).toBe(true);
    expect(finishSave).toHaveBeenCalledWith('save-1');
  });

  it('calls openKeepAliveSettings as a method on the injected object', () => {
    const holders: unknown[] = [];
    const open = vi.fn(function (this: unknown) {
      holders.push(this);
    });
    const bridge = { openKeepAliveSettings: open };
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: bridge });
    expect(openKeepAliveSettings()).toBe(true);
    expect(holders).toEqual([bridge]);
  });

  it('reads keep-alive state and skips items that are already on', () => {
    const holders: unknown[] = [];
    const getKeepAliveStateFn = vi.fn(function (this: unknown) {
      holders.push(this);
      return JSON.stringify({
        battery: true,
        autostart: false,
        background: false,
        autostartDetectable: true,
        backgroundDetectable: false,
      });
    });
    const openKeepAliveItemFn = vi.fn(function (this: unknown) {
      holders.push(this);
    });
    const bridge = { getKeepAliveState: getKeepAliveStateFn, openKeepAliveItem: openKeepAliveItemFn };
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: bridge });
    expect(canOpenKeepAliveSettings()).toBe(true);
    expect(getKeepAliveState()).toEqual({
      battery: true,
      autostart: false,
      background: false,
      autostartDetectable: true,
      backgroundDetectable: false,
    });
    expect(openKeepAliveItem('battery')).toBe(false);
    expect(openKeepAliveItem('autostart')).toBe(true);
    expect(openKeepAliveItemFn).toHaveBeenCalledTimes(1);
    expect(openKeepAliveItemFn).toHaveBeenCalledWith('autostart');
    expect(holders).toEqual([bridge, bridge, bridge, bridge]);
  });

  it('hands panel GET files to the native downloader', () => {
    const downloadUrl = vi.fn();
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: { downloadUrl } });
    downloadPanelPath('/api/logs/9/export?format=txt', 'log-9.txt');
    expect(downloadUrl).toHaveBeenCalledTimes(1);
    expect(downloadUrl.mock.calls[0][0]).toMatch(/\/api\/logs\/9\/export\?format=txt$/);
    expect(downloadUrl.mock.calls[0][1]).toBe('log-9.txt');
  });

  it('writes theme preference onto the injected object', () => {
    const holders: unknown[] = [];
    const setThemePref = vi.fn(function (this: unknown) {
      holders.push(this);
    });
    const setDark = vi.fn(function (this: unknown) {
      holders.push(this);
    });
    const bridge = { setThemePref, setDark };
    Object.defineProperty(window, 'DiceNext', { configurable: true, value: bridge });
    syncNativeTheme('light', false);
    expect(setThemePref).toHaveBeenCalledWith('light');
    expect(setDark).toHaveBeenCalledWith(false);
    expect(holders).toEqual([bridge, bridge]);
  });
});
