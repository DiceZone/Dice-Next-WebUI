import { describe, expect, it } from 'vitest';
import {
  canInstallPendingUpdate,
  isPendingUpdateMatchesLatest,
  isPendingUpdateOutdated,
  type UpdateStatus,
} from '@/lib/system-update';

function makeStatus(overrides: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    current: { version: '3.0.0', build: 1000, tag: 'v3.0.0-beta.1000' },
    platform: { os: 'linux', arch: 'amd64' },
    latest: {
      tag: 'v3.0.3-beta.1003',
      version: '3.0.3',
      build: 1003,
      prerelease: true,
      publishedAt: '2026-04-02T00:00:00Z',
      releaseUrl: 'https://example.invalid/release/1003',
      asset: { name: 'DiceNext-v3.0.3.tar.gz', size: 1024, sha256: 'abc123' },
    },
    updateAvailable: true,
    phase: 'staged',
    error: '',
    source: 'direct',
    downloadedBytes: 0,
    totalBytes: 0,
    checkedAt: 1700000000,
    downloadSupported: true,
    installSupported: true,
    pending: true,
    pendingTag: 'v3.0.3-beta.1003',
    pendingMatchesLatest: true,
    settings: {
      autoCheck: true,
      intervalHours: 6,
      autoAction: 'download',
      source: 'auto',
      customMirror: '',
    },
    ...overrides,
  };
}

describe('system-update pending package helpers', () => {
  it('allows installing when staged package matches latest release', () => {
    const status = makeStatus();
    expect(isPendingUpdateMatchesLatest(status)).toBe(true);
    expect(canInstallPendingUpdate(status)).toBe(true);
    expect(isPendingUpdateOutdated(status)).toBe(false);
  });

  it('blocks installing an outdated staged package when a newer release exists', () => {
    const status = makeStatus({
      pendingTag: 'v3.0.1-beta.1001',
      pendingMatchesLatest: false,
      phase: 'available',
    });
    expect(isPendingUpdateMatchesLatest(status)).toBe(false);
    expect(canInstallPendingUpdate(status)).toBe(false);
    expect(isPendingUpdateOutdated(status)).toBe(true);
  });

  it('blocks installing an already-installed staged package even on older cores without pendingMatchesLatest', () => {
    const status = makeStatus({
      current: { version: '3.0.1', build: 1001, tag: 'v3.0.1-beta.1001' },
      pendingTag: 'v3.0.1-beta.1001',
      pendingMatchesLatest: undefined,
      updateAvailable: false,
      latest: null,
    });
    expect(isPendingUpdateMatchesLatest(status)).toBe(false);
    expect(canInstallPendingUpdate(status)).toBe(false);
    expect(isPendingUpdateOutdated(status)).toBe(true);
  });

  it('falls back to tag comparison on older cores when latest is newer than staged package', () => {
    const status = makeStatus({
      pendingTag: 'v3.0.1-beta.1001',
      pendingMatchesLatest: undefined,
    });
    expect(isPendingUpdateMatchesLatest(status)).toBe(false);
    expect(canInstallPendingUpdate(status)).toBe(false);
    expect(isPendingUpdateOutdated(status)).toBe(true);
  });
});
