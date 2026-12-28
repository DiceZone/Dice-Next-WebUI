import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { apiClient } from './api-client';

export type CoreTimeStyle = 'full' | 'date' | 'clock';

/** Minutes east of UTC from Settings › Time zone; null until the core has answered. */
let timezoneMinutes: number | null = null;
let loading = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function setCoreTimezone(minutes: unknown): void {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes === timezoneMinutes) return;
  timezoneMinutes = minutes;
  for (const listener of listeners) listener();
}

async function loadCoreTimezone(): Promise<void> {
  if (loading) return;
  loading = true;
  try {
    const { data } = await apiClient.get<{ effective_offset_minutes?: number } | null>('/system/timezone');
    setCoreTimezone(data?.effective_offset_minutes);
  } catch {
    /* Times stay in the browser's time zone until the core answers. */
  } finally {
    loading = false;
  }
}

/** The core stores UTC and often leaves the zone out, which `Date` would read as local. */
function epochOf(value: string | number): number {
  if (typeof value === 'number') return value > 1e11 ? value : value * 1000;
  const iso = value.trim().replace(' ', 'T');
  return Date.parse(/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) || !iso.includes('T') ? iso : `${iso}Z`);
}

/** Shows a time from the core at the given offset; text that is no time is returned unchanged. */
export function formatCoreTime(
  value: string | number | null | undefined, offsetMinutes: number | null, style: CoreTimeStyle = 'full',
): string {
  if (!value) return '—';
  const epoch = epochOf(value);
  if (!Number.isFinite(epoch)) return String(value);
  const offset = offsetMinutes ?? -new Date(epoch).getTimezoneOffset();
  const [date, clock] = new Date(epoch + offset * 60_000).toISOString().slice(0, 19).split('T');
  return style === 'date' ? date : style === 'clock' ? clock : `${date} ${clock}`;
}

/** Minutes east of UTC used for core times; the browser's own until the core has answered. */
export function useCoreOffset(): number {
  const minutes = useSyncExternalStore(subscribe, () => timezoneMinutes, () => null);
  useEffect(() => { if (timezoneMinutes === null) void loadCoreTimezone(); }, []);
  return minutes ?? -new Date().getTimezoneOffset();
}

/** Every time from the core is shown in the time zone chosen in Settings, not the browser's. */
export function useCoreTime(): (value: string | number | null | undefined, style?: CoreTimeStyle) => string {
  const minutes = useSyncExternalStore(subscribe, () => timezoneMinutes, () => null);
  useEffect(() => { if (timezoneMinutes === null) void loadCoreTimezone(); }, []);
  return useCallback((value, style) => formatCoreTime(value, minutes, style), [minutes]);
}
