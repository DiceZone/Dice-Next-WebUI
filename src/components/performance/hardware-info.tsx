import { useTranslation } from 'react-i18next';
import { HardDrive, MemoryStick, Monitor, Server, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { available, formatMetric, type PerformanceSnapshot } from '@/lib/performance-history';

type Fields = Record<string, string | number | undefined>;
const positive = (n?: number) => available(n) && n > 0 ? n : undefined;
const frequency = (n?: number) => positive(n) ? n + ' MHz' : undefined;
const capacity = (n?: number | null) => available(n) ? formatMetric(n) : undefined;

function HardwareGroup({ title, icon: Icon, fields }: { title: string; icon: LucideIcon; fields: Fields }) {
  const { t } = useTranslation();
  const rows = Object.entries(fields).filter(([, value]) =>
    value != null && String(value).trim() && String(value).trim().toLowerCase() !== 'unknown');
  if (!rows.length) return null;
  return <Card className="px-4 py-3 sm:px-5">
    <h2 className="mb-1 flex items-center gap-2 text-sm font-medium">
      <Icon className="h-4 w-4 text-muted-foreground" />{title}
    </h2>
    <dl className="divide-y text-sm">
      {rows.map(([key, value]) => <div key={key} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2 last:pb-0">
        <dt className="text-muted-foreground">{t('hardware.' + key)}</dt>
        <dd className="text-right tabular-nums [overflow-wrap:anywhere]">{value}</dd>
      </div>)}
    </dl>
  </Card>;
}

export function HardwareInfo({ info }: { info: PerformanceSnapshot }) {
  const { t } = useTranslation();
  const disk = info.disks?.[0];
  const total = info.disk_total_mb ?? (disk?.total_gb ? disk.total_gb * 1024 : undefined);
  const used = info.disk_used_mb ?? (disk && available(disk.used_gb) ? disk.used_gb * 1024 : undefined);
  const screen = window.screen;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return <div className="grid gap-4 xl:grid-cols-2">
    <HardwareGroup title={t('performance.system')} icon={Server} fields={{
      os: info.os, cpu: info.cpu_model, physical: positive(info.cpu_physical),
      logical: positive(info.cpu_cores), frequency: frequency(info.cpu_mhz),
    }} />
    <HardwareGroup title={t('dashboard.memory')} icon={MemoryStick} fields={{
      ram: capacity(positive(info.mem_total_mb)), used: capacity(info.mem_used_mb),
      speed: frequency(info.mem_speed_mhz), swap: capacity(info.swap_total_mb), swapUsed: capacity(info.swap_used_mb),
    }} />
    <HardwareGroup title={t('dashboard.disk')} icon={HardDrive} fields={{
      model: disk?.model, volume: disk?.label, mount: disk?.mount, fs: disk?.fs,
      total: capacity(total), used: capacity(used),
      free: available(total) && available(used) ? capacity(total - used) : undefined,
    }} />
    <HardwareGroup title={t('hardware.browser')} icon={Monitor} fields={{
      threads: positive(navigator.hardwareConcurrency), estimate: positive(memory) ? memory + ' GiB' : undefined,
      screen: screen.width && screen.height ? screen.width + ' × ' + screen.height + ' CSS px' : undefined,
      scale: positive(window.devicePixelRatio), depth: positive(screen.colorDepth) ? screen.colorDepth + ' bit' : undefined,
    }} />
  </div>;
}
