import type { DiskInfo, SystemInfo } from '@/types/dashboard';

export interface ResourcePoint {
  t: number;
  cpu_load?: number | null;
  mem_used_mb?: number | null;
  swap_used_mb?: number | null;
  proc_rss_mb?: number | null;
  proc_swap_mb?: number | null;
  proc_compressed_mb?: number | null;
  disk_used_mb?: number | null;
  disk_read_bps?: number | null;
  disk_write_bps?: number | null;
  net_rx_bps?: number | null;
  net_tx_bps?: number | null;
  load_1?: number | null;
  load_5?: number | null;
  load_15?: number | null;
}
export interface PerformanceSnapshot extends Omit<ResourcePoint, 't'>,
  Partial<Pick<SystemInfo, 'cpu_model' | 'cpu_cores' | 'cpu_physical' | 'cpu_mhz' | 'mem_speed_mhz'>> {
  os: string;
  os_id: string;
  mem_total_mb?: number;
  swap_total_mb?: number | null;
  disk_total_mb?: number | null;
  disks?: DiskInfo[];
  proc_mem_mb?: number;
  history?: { first_ts?: number; resources?: ResourcePoint[] };
}
export interface PerformanceHistory {
  snapshot: PerformanceSnapshot;
  rows: ResourcePoint[];
  cursor: number;
  legacy: boolean;
}
export type Metric = Exclude<keyof ResourcePoint, 't'>;

// A fresh process starts with a one-minute axis, which grows up to the selected range.
export function chartSpan(rows: ResourcePoint[], minutes: number): number {
  const elapsed = rows.length ? rows[rows.length - 1].t - rows[0].t : 0;
  return Math.min(minutes, Math.floor(elapsed / 60) + 1) * 60;
}

export const available = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function formatReading(metric: Metric, v?: number | null): string {
  if (!available(v)) return '—';
  if (metric.startsWith('load_')) return v.toFixed(2);
  if (!metric.endsWith('_bps')) return formatMetric(v, metric === 'cpu_load');
  const units = ['B/s', 'KiB/s', 'MiB/s', 'GiB/s'];
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return Number(v.toFixed(i ? 2 : 1)) + ' ' + units[i];
}
export function formatMetric(v: number | null | undefined, cpu = false): string {
  if (!available(v)) return '—';
  if (cpu) return v.toFixed(1) + '%';
  if (v > 0 && v < 1) return Math.max(1, Math.round(v * 1024)) + ' KiB';
  return v >= 1024 ? (v / 1024).toFixed(2) + ' GiB' : Number(v.toFixed(1)) + ' MiB';
}

export function mergePerformance(old: PerformanceHistory | undefined, snapshot: PerformanceSnapshot,
  now = Math.floor(Date.now() / 1000)): PerformanceHistory {
  const history = snapshot.history;
  const legacy = !Array.isArray(history?.resources);
  // Old macOS cores report footprint, which cannot be plotted as RSS.
  const disk = legacy ? snapshot.disks?.[0] : undefined;
  const current = { ...snapshot, mem_used_mb: snapshot.mem_total_mb ? snapshot.mem_used_mb : null,
    disk_total_mb: disk?.total_gb ? disk.total_gb * 1024 : snapshot.disk_total_mb,
    disk_used_mb: disk?.total_gb ? disk.used_gb * 1024 : snapshot.disk_used_mb,
    proc_rss_mb: legacy && snapshot.os_id !== 'macos' ? snapshot.proc_mem_mb : snapshot.proc_rss_mb };
  const incoming = legacy ? [{ ...current, history: undefined, t: now }] : history!.resources!;
  const first = history?.first_ts ?? 0;
  const previous = old && legacy === old.legacy && (!incoming.length || incoming[incoming.length - 1].t >= old.cursor)
    ? old.rows : [];
  const byTime = new Map<number, ResourcePoint>();
  for (const row of [...previous, ...incoming]) {
    if (Number.isSafeInteger(row?.t) && row.t > 0 && row.t >= first) byTime.set(row.t, row);
  }
  const sorted = Array.from(byTime.values()).sort((a, b) => a.t - b.t);
  const end = sorted[sorted.length - 1]?.t ?? 0;
  return { snapshot: current, rows: sorted.filter((row) => row.t > end - 3600).slice(-720),
    cursor: legacy ? 0 : end, legacy };
}

export function chartSegments(rows: ResourcePoint[], key: Metric) {
  const segments: { t: number; value: number }[][] = [];
  let last: number | undefined;
  for (const row of rows) {
    const value = row[key];
    if (!available(value)) { last = undefined; continue; }
    if (last === undefined || row.t - last > 12) segments.push([]);
    segments[segments.length - 1].push({ t: row.t, value });
    last = row.t;
  }
  return segments;
}
