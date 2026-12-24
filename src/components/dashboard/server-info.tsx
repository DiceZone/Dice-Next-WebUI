import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTourActive, useTourValue } from '@/components/onboarding/tour-data';
import { panelQueryClient } from '@/lib/query-client';
import { available, formatMetric, formatReading } from '@/lib/performance-history';
import { appendServerInfo, loadColor, spacedPoints, visibleServerHistory, SERVER_CHART_WINDOW_SECONDS, type BackendHistory, type HistoryPoint, type ServerInfoHistory } from '@/lib/server-info-history';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { tourSamples } from '@/lib/tour-samples';
import { useTranslation } from 'react-i18next';
import { Cpu, MemoryStick, HardDrive, Server } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { FeatureHelp } from '@/components/ui/feature-help';
import { cn } from '@/lib/utils';
import apiClient from '@/lib/api-client';
import type { SystemInfo } from '@/types/dashboard';

const POLL_MS = 5000;        // the backend samples every 5 s; polls only fetch new samples
const HISTORY_KEY = ['panel', 'server-info-history'] as const;

function fmtMB(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`;
}
function fmtGHz(mhz: number): string {
  return mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${mhz} MHz`;
}

/** Tiny dependency-free area sparkline on a time axis: the right edge is the newest
 *  sample and the width spans `window` seconds. Values are 0–100. */
const Sparkline: React.FC<{ data: HistoryPoint[]; window: number; end: number; title?: string; className?: string; tall?: boolean }> = ({ data, window, end, title, className, tall }) => {
  const w = 100, h = 20;
  if (!data.length) return <div className={tall ? 'min-h-5 flex-1' : 'h-5'} />;
  const span = Math.max(1, window);
  const pts = data.map(({ t, v }) => {
    const x = Math.max(0, w - ((end - t) / span) * w);
    const y = h - (Math.min(100, Math.max(0, v)) / 100) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = pts.join(' ');
  const first = pts[0].split(',')[0];
  const last = pts[pts.length - 1].split(',')[0];
  return (
    <div className={cn('relative w-full', tall ? 'min-h-5 flex-1' : 'h-5', className)} title={title}>
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <polygon points={`${first},${h} ${line} ${last},${h}`} fill="currentColor" className="opacity-15" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth={1.5}
        strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {data.length === 1 && <circle cx={Number(first)} cy={h - data[0].v / 100 * h} r={1.5} fill="currentColor" />}
    </svg>
    </div>
  );
};

/** One resource: header row (icon + label + %), detail, progress bar, curve. */
const ResourceMeter: React.FC<{ icon: LucideIcon; label: string; pct: number; detail: string; history: HistoryPoint[]; window: number; end: number; note?: string; tall?: boolean }>
  = ({ icon: Icon, label, pct, detail, history, window, end, note, tall }) => {
  const known = Number.isFinite(pct) && pct >= 0;
  const clamped = known ? Math.min(100, pct) : 0;
  const color = known ? loadColor(clamped) : 'text-muted-foreground';
  return (
    <div className={cn('min-w-0 space-y-2 short-desktop:space-y-1', tall && 'flex h-full flex-col')}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-muted-foreground" />{label}</div>
        <div className="text-sm font-semibold tabular-nums">{known ? `${Math.round(clamped)}%` : '—'}</div>
      </div>
      <div className="truncate text-xs text-muted-foreground" title={detail}>{detail}</div>
      <div data-skin="progress" className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div data-skin="progress.bar" data-skin-own="bg text" className={cn('h-full rounded-full bg-current transition-all', color)} style={{ width: `${clamped}%` }} />
      </div>
      <Sparkline data={history} window={window} end={end} tall={tall} title={note} className={cn(color, tall && 'mt-auto')} />
    </div>
  );
};

// Keep two rows legible even in the narrow desktop sidebar. The full units
// and unabridged labels remain available on hover and to assistive technology.
function compactBytes(bytes: number, rate: boolean) {
  const units = ['B', 'K', 'M', 'G', 'T'];
  let i = 0;
  // Promote a four-digit rounded reading to the next binary unit.
  while (bytes >= 999.5 && i < units.length - 1) { bytes /= 1024; i++; }
  return Number(bytes.toFixed(bytes < 10 ? 1 : 0)) + units[i] + (rate ? '/s' : '');
}

function SnapshotStrip({ info }: { info: SystemInfo }) {
  const { t } = useTranslation();
  const reading = (label: string, short: string, metric: 'proc_rss_mb' | 'proc_virtual_mb' |
    'disk_write_bps' | 'disk_read_bps' | 'net_tx_bps' | 'net_rx_bps') => {
    const value = info[metric];
    if (info.os_id === 'android' && !available(value)) return null;
    const rate = metric.endsWith('_bps');
    const full = metric === 'proc_virtual_mb' ? formatMetric(value) : formatReading(metric, value);
    return <div className="flex items-center justify-between gap-0.5" title={label + ' · ' + full}>
      <dt className="text-muted-foreground"><span className="sr-only">{label}</span><span aria-hidden>{short}</span></dt>
      <dd className="font-medium tabular-nums"><span className="sr-only">{full}</span>
        <span aria-hidden>{available(value) ? compactBytes(rate ? value : value * 1024 ** 2, rate) : '—'}</span>
      </dd>
    </div>;
  };
  const group = (name: string, top: React.ReactNode, bottom: React.ReactNode) =>
    (top || bottom) && <div key={name} className="flex items-center gap-1 px-1 first:pl-0 last:pr-0 @[320px]:gap-1.5 @[320px]:px-2">
      <h3 className="whitespace-pre text-center font-medium">{name}</h3>
      <dl className="flex-1 whitespace-nowrap">{top}{bottom}</dl>
    </div>;
  const groups = [
    group(t('dashboard.core_memory'),
      reading(t('performance.core_rss'), t('dashboard.resident'), 'proc_rss_mb'),
      reading(t('dashboard.core_virtual'), t('dashboard.virtual'), 'proc_virtual_mb')),
    group(t('dashboard.disk_io'),
      reading(t('performance.write'), t('dashboard.write_short'), 'disk_write_bps'),
      reading(t('performance.read'), t('dashboard.read_short'), 'disk_read_bps')),
    group(t('dashboard.network_io'),
      reading(t('common.upload'), '↑', 'net_tx_bps'),
      reading(t('common.download'), '↓', 'net_rx_bps')),
  ].filter(Boolean);
  if (!groups.length) return null;
  return <div className="@container" data-setting-anchor="dashboard-resources">
    <div className={cn('grid divide-x text-[10px] leading-[1.65] tracking-tight @[300px]:text-[11px] @[340px]:text-xs @[340px]:tracking-normal',
      groups.length === 3 ? 'grid-cols-[1.1fr_1.05fr_1fr]' : groups.length === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
      {groups}
    </div>
  </div>;
}

export const ServerInfo: React.FC = () => {
  const { t } = useTranslation();
  const touring = useTourActive();
  const query = useQuery({
    queryKey: HISTORY_KEY, enabled: !touring,
    queryFn: async () => {
      // The backend keeps an hour of samples; after the first load only newer ones are fetched.
      const previous = panelQueryClient.getQueryData<ServerInfoHistory>(HISTORY_KEY);
      const since = previous?.backend ? previous.lastT : 0;
      const { data } = await apiClient.get<SystemInfo & { history?: BackendHistory }>(`/system/sysinfo?since=${since}`);
      if (!data?.os || !Array.isArray(data.disks)) throw new Error('Invalid server information');
      return appendServerInfo(previous, data);
    },
    staleTime: POLL_MS, gcTime: typeof document === 'undefined' ? 0 : 30 * 60_000, refetchInterval: POLL_MS,
  }, panelQueryClient);
  const info = useTourValue(query.data?.info ?? null, tourSamples.system);
  const cpuHistory = useTourValue(query.data?.cpu ?? [], spacedPoints(tourSamples.cpuHistory));
  const memHistory = useTourValue(query.data?.memory ?? [], spacedPoints(tourSamples.memHistory));
  const historyEnd = useTourValue(query.data?.lastT ?? 0, (Math.max(tourSamples.cpuHistory.length, tourSamples.memHistory.length) - 1) * 5);
  const historyWindow = SERVER_CHART_WINDOW_SECONDS;
  const historyNote = t('dashboard.history_window', { minutes: historyWindow / 60 });

  if (!info) return <Card className="h-full min-h-64 p-4" aria-busy={query.isPending}>
    <CardTitle className="mb-4 text-sm">{t('dashboard.server_info')}</CardTitle>
    {query.isError ? <div role="alert" className="space-y-3 text-sm text-destructive">{t('common.load_fail')}
      <Button variant="outline" size="sm" onClick={() => void query.refetch()}>{t('common.retry')}</Button></div>
      : <div role="status" aria-label={t('common.loading')} className="space-y-5"><div className="grid grid-cols-2 gap-4"><Skeleton className="h-28" /><Skeleton className="h-28" /></div><Skeleton className="h-12" /></div>}
  </Card>;
  const LOGOS = new Set(['windows', 'macos', 'ubuntu', 'debian', 'centos', 'rocky', 'android', 'server']);
  const logoSrc = `./os/${LOGOS.has(info.os_id) ? info.os_id : 'server'}.svg`;
  const android = info.os_id === 'android';
  const cpu = visibleServerHistory(cpuHistory, historyEnd);
  const memory = visibleServerHistory(memHistory, historyEnd);
  const showCpu = !android || available(info.cpu_load) || cpu.length > 0;
  const showMemory = !android || (info.mem_total_mb > 0 && available(info.mem_load));
  const cpuDetail = [
    info.cpu_model,
    `${info.cpu_physical || info.cpu_cores} ${t('dashboard.physical')} · ${info.cpu_cores} ${t('dashboard.logical')}`,
    info.cpu_mhz ? fmtGHz(info.cpu_mhz) : null,
  ].filter(Boolean).join(' · ');

  return (
    <Card className="flex h-full min-h-0 flex-col">
      <CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-3 p-4 pb-3 short-desktop:pt-3 short-desktop:pb-2">
        <CardTitle className="text-sm flex items-center gap-2"><Server className="h-4 w-4 text-muted-foreground" />{t('dashboard.server_info')}
          <FeatureHelp title={t('dashboard.server_info')} description={<div className="space-y-2">
            <p data-testid="server-history-window">{historyNote}</p><p>{t('dashboard.resources_hint')}</p>
          </div>} />
        </CardTitle>
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <img src={logoSrc} alt="" className="h-4 w-4 shrink-0 object-contain"
            onError={(e) => { const img = e.currentTarget; if (!img.src.endsWith('/os/server.svg')) img.src = './os/server.svg'; }} />
          <span className="truncate">{info.os}</span>
        </div>
      </CardHeader>
      <CardContent className={cn('grid min-h-0 flex-1 gap-3 p-4 pt-0 lg:grid-rows-[minmax(0,1fr)_auto] short-desktop:gap-y-1.5 short-desktop:pb-3',
        showCpu && showMemory ? 'grid-cols-2' : 'grid-cols-1')}>
        {!touring && query.isError && <p role="status" className="col-span-full text-xs text-amber-600">{t('common.load_fail')} · {t('dashboard.cached_snapshot')}</p>}
        {showCpu && <ResourceMeter tall icon={Cpu} label={t('dashboard.cpu')} pct={info.cpu_load}
          detail={cpuDetail} history={cpu} window={historyWindow} end={historyEnd} note={historyNote} />}
        {showMemory && <ResourceMeter tall icon={MemoryStick} label={t('dashboard.memory')} pct={info.mem_load}
          detail={`${fmtMB(info.mem_used_mb)} / ${fmtMB(info.mem_total_mb)}${info.mem_speed_mhz ? ` · ${info.mem_speed_mhz} MHz` : ''}`}
          history={memory} window={historyWindow} end={historyEnd} note={historyNote} />}

        <div className="col-span-full min-w-0 space-y-3 short-desktop:space-y-1.5">
          <SnapshotStrip info={info} />
          {(!android || info.disks.length > 0) && <div className="flex items-center gap-2 text-sm font-medium"><HardDrive className="h-4 w-4 text-muted-foreground" />{t('dashboard.disk')}
            <FeatureHelp title={t('dashboard.disk')} description={<p>{t('dashboard.disk_hint')}</p>} />
          </div>}
          {!android && info.disks.length === 0 && <p className="text-xs text-muted-foreground">{t('dashboard.disk_unavailable')}</p>}
          {info.disks.map((d) => (
            <div key={d.mount} data-disk-path={d.mount} className="space-y-1">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 truncate" title={d.mount}>
                  <span className="font-medium">{d.mount}</span>
                  {d.label && <span className="text-muted-foreground"> {d.label}</span>}
                  {d.model && <span className="text-muted-foreground"> · {d.model}</span>}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{d.used_gb} / {d.total_gb} GB · {d.load}%</span>
              </div>
              <div data-skin="progress" className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div data-skin="progress.bar" data-skin-own="bg text" className={cn('h-full rounded-full bg-current transition-all', loadColor(d.load))} style={{ width: `${Math.min(100, d.load)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default ServerInfo;
