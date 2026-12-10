export interface VersionInfo {
  version: string;
  build?: number | string;
  buildNumber?: number | string;
  prerelease?: boolean;
  tag?: string;
}

export type UpdateAction = 'notify' | 'download' | 'install';
export type UpdateSource = 'auto' | 'direct' | 'mirror' | 'custom';
export interface UpdateSettings {
  autoCheck: boolean;
  intervalHours: number;
  autoAction: UpdateAction;
  scheduledInstall?: boolean;
  installTime?: string;
  source: UpdateSource;
  customMirror: string;
}
export interface UpdateStatus {
  current: VersionInfo & { build: number; tag: string };
  platform: { os: string; arch: string };
  latest: null | {
    tag: string;
    version: string;
    build: number;
    prerelease: boolean;
    publishedAt: string;
    releaseUrl: string;
    asset?: { name: string; size: number; sha256: string };
  };
  updateAvailable: boolean;
  phase: string;
  error: string;
  source: string;
  downloadedBytes: number;
  totalBytes: number;
  checkedAt: number;
  downloadSupported?: boolean;
  installSupported: boolean;
  scheduledInstallSupported?: boolean;
  scheduledInstallAt?: number;
  pendingTag?: string;
  pendingAssetName?: string;
  pendingAssetSize?: number;
  pendingMatchesLatest?: boolean;
  timezoneMinutes?: number;
  cancelSupported?: boolean;
  canCancel?: boolean;
  selfUpdateBlockedReason?: string;
  runtime?: { container: boolean; containerType: string; containerDetection: string };
  pending: boolean;
  settings: UpdateSettings;
}

export function isPendingUpdateMatchesLatest(status: UpdateStatus | null): boolean {
  if (!status?.pending) return false;
  if (status.pendingTag && status.current?.tag && status.pendingTag === status.current.tag) {
    return false;
  }
  if (typeof status.pendingMatchesLatest === 'boolean') {
    return status.pendingMatchesLatest;
  }
  if (status.updateAvailable && status.latest?.tag) {
    return Boolean(status.pendingTag && status.pendingTag === status.latest.tag);
  }
  return true;
}

export function canInstallPendingUpdate(status: UpdateStatus | null): boolean {
  return Boolean(status?.installSupported && status.pending && isPendingUpdateMatchesLatest(status));
}

export function isPendingUpdateOutdated(status: UpdateStatus | null): boolean {
  return Boolean(status?.pending && !isPendingUpdateMatchesLatest(status));
}

// Older servers omit channel metadata; existing builds were all beta releases.
export function formatVersion(info: VersionInfo | null): string {
  if (!info?.version) return '—';
  const prerelease = info.prerelease ?? (info.tag ? /-beta\./.test(info.tag) : true);
  const rawBuild = info.build ?? info.buildNumber;
  const numericBuild = Number(rawBuild);
  const build = rawBuild !== undefined && Number.isInteger(numericBuild) && numericBuild >= 0
    ? String(numericBuild) : '?';
  return `${prerelease ? 'beta-' : 'v'}${info.version}(${build})`;
}

export const isUpdateBusy = (phase: string) => (
  ['checking', 'connecting', 'downloading', 'verifying', 'preparing', 'cancelling', 'installing'].includes(phase)
);

export function updateTimezoneLabel(offsetMinutes: number): string {
  const minutes = Math.abs(offsetMinutes);
  return `UTC${offsetMinutes >= 0 ? '+' : '-'}${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Never use the browser timezone for a server-side installation deadline.
export function formatScheduledInstallAt(seconds: number, offsetMinutes: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(offsetMinutes)) return '—';
  const date = new Date((seconds + offsetMinutes * 60) * 1000);
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} (${updateTimezoneLabel(offsetMinutes)})`;
}
