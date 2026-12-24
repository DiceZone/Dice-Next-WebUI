import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Activity, Cpu, MemoryStick, HardDrive, Server, Box, RefreshCw, ArrowLeftRight, Network, Gauge, ArrowLeft, CircuitBoard } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTourActive } from '@/components/onboarding/tour-data';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import apiClient from '@/lib/api-client';
import { useCoreTime } from '@/lib/core-time';
import { panelQueryClient } from '@/lib/query-client';
import { loadColor } from '@/lib/server-info-history';
import { available, chartSegments, chartSpan, formatReading, mergePerformance,
  type Metric, type PerformanceHistory, type PerformanceSnapshot, type ResourcePoint } from '@/lib/performance-history';
import { cn } from '@/lib/utils';
import { HardwareInfo } from '@/components/performance/hardware-info';
import { StoragePanel, storageKey } from '@/components/performance/storage-panel';

const queryKey = ['panel', 'performance'];
const preview = () => {
  const end = Math.floor(Date.now() / 1000);
  const resources = Array.from({ length: 720 }, (_, i) => ({
    t: end - (719 - i) * 5, cpu_load: 16 + 5 * Math.sin(i / 5),
    mem_used_mb: 2400 + 120 * Math.sin(i / 12), swap_used_mb: 256 + 12 * Math.cos(i / 15),
    proc_rss_mb: 110 + 0.04 * i + 2 * Math.sin(i / 8), proc_swap_mb: 6 + Math.floor(i / 120), disk_used_mb: 153600 + i / 4,
    disk_read_bps: 3e6 * (1 + Math.sin(i / 17)), disk_write_bps: 2e6 * (1 + Math.cos(i / 9)),
    net_rx_bps: 1e5 * (1 + Math.sin(i / 11)), net_tx_bps: 5e4 * (1 + Math.cos(i / 8)),
    load_1: 1.6 + .6 * Math.sin(i / 4), load_5: 1.4 + .4 * Math.cos(i / 23), load_15: 1.2,
  }));
  return mergePerformance(undefined, { ...resources[719], os: 'Linux', os_id: 'linux', mem_total_mb: 4096,
    swap_total_mb: 2048, disk_total_mb: 256000,  history: { resources } });
};

interface Line {
  metric: Metric;
  label: string;
  total?: number | null;
}
interface RowProps {
  rows: ResourcePoint[];
  info: PerformanceSnapshot;
  end: number;
  span: number;
  lines: Line[];
  icon: LucideIcon;
  title?: string;
}

const palette = ['text-chart-1', 'text-chart-2', 'text-chart-3'];

function PerformanceRow({ rows, info, end, span, lines, icon: Icon, title }: RowProps) {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const [focus, setFocus] = React.useState<Metric | null>(null);
  const [time, setTime] = React.useState<number | null>(null);
  const series = React.useMemo(() => lines.map(({ metric, label, total }, index) => {
    const value = info[metric];
    const segments = chartSegments(rows, metric);
    const peak = segments.flat().reduce((max, p) => Math.max(max, p.value), -1);
    const pct = metric === 'cpu_load' ? value
      : available(value) && total && total > 0 ? Math.min(100, value / total * 100) : undefined;
    const color = lines.length === 1 && available(pct) ? loadColor(pct) : palette[index];
    return { metric, label, total, segments, value, peak, pct, color };
  }), [lines, info, rows]);
  const isolated = series.find(s => s.metric === focus && s.peak >= 0);
  const visible = isolated ? [isolated] : series.filter(s => s.peak >= 0);
  const points = rows.filter(row => visible.some(s => available(row[s.metric])));
  const active = points.find(p => p.t === time);
  const top = lines[0].metric === 'cpu_load' ? 100
    : lines.length === 1 && lines[0].total ? lines[0].total
    : Math.max(0.001, ...visible.map(s => s.peak * 1.08));
  const x = (ts: number) => 1000 * (ts - end + span) / span;
  const y = (v: number) => 46 - Math.min(1, v / top) * 43;
  const inspect = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const target = end - span + (event.clientX - rect.left) / rect.width * span;
    const near = points.reduce((a, b) => Math.abs(a.t - target) < Math.abs(b.t - target) ? a : b);
    setTime(Math.abs(near.t - target) <= Math.max(5, span * 0.02) ? near.t : null);
  };
  const name = title || lines.map(line => line.label).join(' · ');
  return <section className="min-w-0 py-3 first:pt-0 last:pb-0" data-tour={lines[0].metric === 'proc_rss_mb' ? 'performance-core' : undefined}>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm tabular-nums">
      {title && <h2 className="flex items-center gap-2 font-medium">
        <Icon className="h-4 w-4 text-muted-foreground" />{title}
      </h2>}
      {series.map(({ label, metric, total, value, peak, pct, color }, index) => {
        const toggle = lines.length > 1 && peak >= 0;
        return <button type="button" key={metric} aria-label={label} disabled={!toggle}
          aria-pressed={toggle ? !isolated || focus === metric : undefined}
          title={toggle ? t('performance.isolate') : undefined}
          onClick={() => setFocus(isolated?.metric === metric ? null : metric)}
          className={cn('flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-sm text-left',
            toggle && 'cursor-pointer hover:text-primary focus-visible:outline-ring',
            isolated && focus !== metric && 'opacity-50', lines.length === 1 && 'flex-1')}>
          <span className="flex items-center gap-2 font-medium">
            {!title && index === 0 && <Icon className="h-4 w-4 text-muted-foreground" />}
            {lines.length > 1 && <span className={cn('h-2 w-2 rounded-full bg-current', peak < 0 ? 'text-muted-foreground/40' : color)} />}
            {label}
          </span>
          <span className={cn('font-semibold', lines.length === 1 && 'ml-auto')}>{formatReading(metric, value)}</span>
          {available(total) && <span className="text-xs text-muted-foreground">/ {formatReading(metric, total)}</span>}
          {available(pct) && metric !== 'cpu_load' && <span className="text-xs font-medium">{pct.toFixed(1)}%</span>}
          {peak >= 0 && <span className="text-xs text-muted-foreground">{t('performance.peak')} {formatReading(metric, peak)}</span>}
        </button>;
      })}
    </div>
    {series.length === 1 && available(series[0].pct) && <div data-skin="progress" className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
      <div data-skin="progress.bar" data-skin-own="bg text" className={cn('h-full rounded-full bg-current transition-all', series[0].color)} style={{ width: series[0].pct + '%' }} />
    </div>}
    {!!points.length && <div className="relative mt-1">
      <svg className="h-11 w-full touch-pan-y overflow-visible rounded-sm focus-visible:outline-ring"
        viewBox="0 0 1000 48" preserveAspectRatio="none" role="img" aria-label={name} tabIndex={0}
        onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={e => { if (e.pointerType !== 'touch') setTime(null); }}
        onBlur={() => setTime(null)} onKeyDown={e => {
          if (e.key === 'Escape') setTime(null);
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const i = active ? points.indexOf(active) + (e.key === 'ArrowLeft' ? -1 : 1) : points.length - 1;
          setTime(points[Math.max(0, Math.min(points.length - 1, i))].t);
        }}>
        {visible.map(({ metric, segments, color }) => <g key={metric} className={color} data-series={metric}>
          {segments.map(segment => {
            const first = segment[0], last = segment[segment.length - 1];
            const path = segment.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(2) + ' ' + y(p.value).toFixed(2)).join('');
            return <g key={first.t}>
              <path d={path + 'L' + x(last.t) + ' 48L' + x(first.t) + ' 48Z'} fill="currentColor" fillOpacity=".13" />
              <path d={path} stroke="currentColor" fill="none" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              {segment.length === 1 && <circle cx={x(first.t)} cy={y(first.value)} r="2.3" fill="currentColor" />}
            </g>;
          })}
        </g>)}
        {active && <line x1={x(active.t)} x2={x(active.t)} y1="0" y2="48" stroke="currentColor" strokeOpacity=".45" />}
      </svg>
      {active && <output className="pointer-events-none absolute bottom-1 max-w-full rounded-md border bg-popover px-2 py-1 text-xs tabular-nums shadow-sm"
        style={{ [x(active.t) > 500 ? 'left' : 'right']: 0 }}>
        {coreTime(active.t, 'clock')}{visible.map(s => ' · ' + s.label + ' ' + formatReading(s.metric, active[s.metric])).join('')}
      </output>}
    </div>}
  </section>;
}

export function PerformancePage() {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const tour = useTourActive();
  const tab = useLocation({ select: location => String(location.search.tab ?? '') });
  const hardware = tab === 'hardware' && !tour;
  const storage = tab === 'storage' && !tour;
  const [minutes, setMinutes] = React.useState(60);
  const demo = React.useMemo(() => tour ? preview() : undefined, [tour]);
  const query = useQuery({
    queryKey, enabled: !tour && !storage, refetchInterval: 5000, staleTime: 0,
    queryFn: async () => {
      const old = panelQueryClient.getQueryData<PerformanceHistory>(queryKey);
      const { data } = await apiClient.get<PerformanceSnapshot>('/system/sysinfo?performance=1&since=' + (old?.cursor ?? 0));
      return mergePerformance(old, data);
    },
  }, panelQueryClient);
  const data = demo ?? query.data, info = data?.snapshot;
  const span = chartSpan(data?.rows ?? [], minutes);
  const end = data?.rows[data.rows.length - 1]?.t ?? Math.floor(Date.now() / 1000);
  const rows = React.useMemo(() => data?.rows.filter(p => p.t > end - span) ?? [], [data, end, span]);
  const line = (metric: Metric, key: string, total?: number | null): Line =>
    ({ metric, label: t('performance.' + key), total });
  let hidden = false;
  const row = (icon: LucideIcon, metrics: Line[], title?: string) => {
    if (!info) return null;
    const lines = info.os_id === 'android'
      ? metrics.filter(({ metric }) => available(info[metric]) || rows.some(p => available(p[metric])))
      : metrics;
    // The first sample has no baseline for transfer rates.
    const warmingUp = rows.length < 2 && metrics[0].metric.endsWith('_bps');
    if (!warmingUp && lines.length < metrics.length) hidden = true;
    if (!lines.length) return null;
    return <PerformanceRow key={lines[0].metric + minutes} {...{ icon, lines, rows, span, end, title, info }} />;
  };
  const card = (...items: (React.ReactElement | null)[]) => {
    const visible = items.filter(item => item !== null);
    if (!visible.length) return null;
    return <Card key={visible[0].key} className={cn('px-4 py-3', visible.length > 1 && 'divide-y')}>{visible}</Card>;
  };
  const system = !info || hardware ? [] : [
    card(row(Gauge, ([1, 5, 15] as const).map(n => ({ metric: ('load_' + n) as Metric, label: n + ' ' + t('performance.min') })), t('performance.load'))),
    card(row(Cpu, [line('cpu_load', 'cpu')])),
    card(row(MemoryStick, [line('mem_used_mb', 'ram', info.mem_total_mb || null), line('swap_used_mb', 'swap', info.swap_total_mb)])),
    card(
      row(HardDrive, [line('disk_used_mb', 'disk', info.disk_total_mb)]),
      row(ArrowLeftRight, [line('disk_read_bps', 'read'), line('disk_write_bps', 'write')], t('performance.io')),
    ),
    card(row(Network, [line('net_rx_bps', 'rx'), line('net_tx_bps', 'tx')], t('performance.network'))),
  ].filter(Boolean);
  const core = info && !hardware && card(row(Box, [line('proc_rss_mb', 'core_rss'), line('proc_swap_mb', 'core_swap'),
    ...(info.os_id === 'macos' ? [line('proc_compressed_mb', 'core_compressed')] : [])]));
  if (storage) return <div className="space-y-4" data-setting-anchor="performance-storage">
    <PageHeader title={t('storage.title')} icon={HardDrive} description={t('storage.scope')} help={t('storage.safe')}
      actions={<Button asChild variant="outline" size="sm"><a href="#/performance">
        <ArrowLeft className="h-4 w-4" />{t('performance.title')}
      </a></Button>} />
    <StoragePanel />
  </div>;
  const refresh = <Button variant="outline" size="sm" disabled={tour || query.isFetching} onClick={() => {
    void query.refetch();
    if (!hardware) void panelQueryClient.refetchQueries({ queryKey: storageKey, type: 'active' });
  }}>
    <RefreshCw className={cn('h-4 w-4', !tour && query.isFetching && 'animate-spin')} />{t('common.refresh')}
  </Button>;
  return <div className="space-y-4" data-setting-anchor={hardware ? 'performance-hardware' : 'page-performance'}>
    {hardware ? <PageHeader title={t('hardware.title')} icon={CircuitBoard} description={t('hardware.subtitle')} help={t('hardware.help')}
      actions={<div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm"><a href="#/performance">
          <ArrowLeft className="h-4 w-4" />{t('performance.title')}
        </a></Button>{refresh}
      </div>} /> :
    <PageHeader title={t('performance.title')} icon={Activity} description={t('performance.subtitle')} help={[t('performance.isolate'), t('performance.scope'), t('performance.help'), t('hardware.subtitle'), t('storage.scope'), t('storage.safe')].join('\n\n')}
      actions={<div className="flex flex-wrap items-center gap-2" data-tour="performance-range">
        <div role="group" aria-label={t('performance.range')} className="flex rounded-lg bg-muted p-1">
          {[10, 30, 60].map(m => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}
            className={cn('rounded-md px-3 py-1.5 text-xs font-medium tabular-nums', m === minutes ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {m} {t('performance.min')}</button>)}
        </div>
        <Button asChild variant="outline" size="sm"><a href="#/performance?tab=storage" data-tour="performance-storage">
          <HardDrive className="h-4 w-4" />{t('storage.title')}
        </a></Button>
        <Button asChild variant="outline" size="sm"><a href="#/performance?tab=hardware" data-tour="performance-hardware">
          <CircuitBoard className="h-4 w-4" />{t('hardware.title')}
        </a></Button>{refresh}
      </div>} />}
    {!tour && query.isError && <div role="alert" className="rounded-lg border px-4 py-3 text-sm text-destructive">
      {t('common.load_fail')}{data && ' · ' + t('dashboard.cached_snapshot')}
    </div>}
    {!data && query.isPending && <Skeleton className="h-64" role="status" aria-label={t('common.loading')} />}
    {hardware && info && <HardwareInfo info={info} />}
    {!hardware && data && info && <>
      {data.legacy && <p className="text-sm text-muted-foreground">{t('performance.legacy')}</p>}
      {hidden && <p className="text-xs text-muted-foreground">{t('performance.android_unavailable')}</p>}
      <div className="space-y-2.5">
        {system.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <h2 className="flex items-center gap-2 font-medium"><Server className="h-4 w-4" />{t('performance.system')} · {info.os}</h2>
          <span className="tabular-nums">{t('performance.range')} · {coreTime(end - span, 'clock')} – {coreTime(end, 'clock')}</span>
        </div>}
        {system}
        {core && <>
          <h2 className="pt-1 text-xs font-medium text-muted-foreground">{t('performance.core')}</h2>
          {core}
        </>}
      </div>
      {!tour && <StoragePanel compact />}
      <p className="text-xs leading-relaxed text-muted-foreground">{t('performance.isolate')} {t('performance.note')}</p>
    </>}
  </div>;
}
