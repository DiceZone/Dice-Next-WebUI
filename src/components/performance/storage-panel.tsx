import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import apiClient, { ApiError } from '@/lib/api-client';
import { panelQueryClient } from '@/lib/query-client';

export const storageKey = ['panel', 'storage'];
interface Category { id: string; cleanable: boolean; count: number; bytes: number }
interface Report {
  scan_id: string;
  core_bytes?: number;
  data_bytes: number;
  incomplete: boolean;
  categories: Category[];
  removed: number;
  released_bytes: number;
  failed: number;
  stale: boolean;
}

const eligible = (item: Category) => item.cleanable && ['transfers', 'logs', 'updates', 'exports'].includes(item.id);
function bytes(value?: number) {
  if (value == null || !Number.isFinite(value)) return '—';
  const unit = Math.min(4, Math.floor(Math.log2(Math.max(value, 1)) / 10));
  return (value / 1024 ** unit).toFixed(unit === 0 ? 0 : 1) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit];
}
const sum = (items: Category[]) => bytes(items.reduce((n, item) => n + item.bytes, 0));

export function StoragePanel({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const [selected, select] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const query = useQuery({
    queryKey: storageKey,
    queryFn: async () => {
      const { data } = await apiClient.get<Report>('/system/storage', { timeoutMs: 60000 });
      if (!Array.isArray(data?.categories) || !data.scan_id) throw new ApiError(404, 'Missing storage report');
      return data;
    },
  }, panelQueryClient);
  const auth = useQuery({
    queryKey: ['panel', 'storage-role'], enabled: !compact,
    queryFn: async () => (await apiClient.get<{role: string}>('/auth/status')).data.role,
  }, panelQueryClient);
  const readOnly = auth.data !== 'full';
  const cleanup = useMutation({
    mutationFn: async (body: { scan_id: string; categories: string[] }) =>
      (await apiClient.post<Report>('/system/storage', body, { timeoutMs: 120000 })).data,
    onSuccess: report => panelQueryClient.setQueryData(storageKey, report),
    onSettled: () => select([]),
  }, panelQueryClient);
  const busy = query.isFetching || cleanup.isPending;
  function refresh() {
    select([]);
    cleanup.reset();
    void query.refetch();
    if (auth.isError) void auth.refetch();
  }
  const scan = <Button variant="outline" size="sm" disabled={busy} onClick={refresh}>
    <RefreshCw className="h-4 w-4" />{t('storage.scan')}
  </Button>;
  const report = query.data;
  if (query.isPending) return <p className="text-sm text-muted-foreground">{t('storage.scanning')}</p>;
  if (query.isError || !report || cleanup.isError) {
    const missing = query.error instanceof ApiError && query.error.code === 404;
    if (compact && missing) return null;
    return <Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
      <p role="alert">{t(missing ? 'storage.upgrade' : 'storage.failed')}</p>{scan}
    </Card>;
  }
  const summary = <Card className="space-y-2 p-4 text-sm">
    <h2 className="font-medium">{t('storage.usage')}</h2>
    <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
      {([['core', report.core_bytes], ['data', report.data_bytes]] as const).map(([key, value]) =>
        <div key={key} className="flex flex-wrap justify-between gap-2">
          <dt className="text-muted-foreground">{t('storage.' + key)}</dt>
          <dd className="font-medium tabular-nums">{bytes(value)}</dd>
        </div>)}
    </dl>
    {report.incomplete && <p className="text-xs text-muted-foreground">{t('storage.incomplete')}</p>}
  </Card>;
  if (compact) return summary;
  const items = report.categories.filter(eligible);
  const kept = report.categories.filter(item => !eligible(item) && item.count > 0);
  const chosen = items.filter(item => item.count > 0 && selected.includes(item.id));
  const row = (item: Category) => {
    const label = t('storage.' + item.id);
    return <label key={item.id} className="flex items-center gap-3 py-3 text-sm">
      {eligible(item) && !readOnly && <Checkbox aria-label={label} checked={selected.includes(item.id)}
        disabled={busy || !item.count} onCheckedChange={checked =>
          select(old => checked ? [...old, item.id] : old.filter(id => id !== item.id))} />}
      <span className="min-w-0 flex-1">{label}
        <span className="block text-xs text-muted-foreground">{t('storage.files', {count: item.count})}</span>
      </span>
      <span className="tabular-nums">{bytes(item.bytes)}</span>
    </label>;
  };
  const result = cleanup.data;
  return <>
    {summary}
    {result && <p role="status" className="text-sm">
      {result.stale ? t('storage.stale') : t('storage.result', { count: result.removed, size: bytes(result.released_bytes) })}
      {result.failed > 0 && ' ' + t('storage.failedCount', { count: result.failed })}
    </p>}
    <Card className="p-4">
      <h2 className="font-medium">{t('storage.available', { size: sum(items) })}</h2>
      <div className="divide-y">{items.map(row)}</div>
      {!items.some(item => item.count) && <p className="text-sm">{t('storage.empty')}</p>}
      <p className="text-xs text-muted-foreground">{t(readOnly ? 'storage.readOnly' : 'storage.safe')}</p>
      <div className="mt-4 flex flex-wrap gap-2">{scan}
        {!readOnly && <Button variant="destructive" size="sm" disabled={busy || !chosen.length} onClick={() => setConfirm(true)}>
          <Trash2 className="h-4 w-4" />{t('storage.clean')} · {sum(chosen)}
        </Button>}
      </div>
    </Card>
    {!!kept.length && <Card className="p-4">
      <h2 className="font-medium">{t('storage.protected')}</h2>
      <div className="divide-y">{kept.map(row)}</div>
    </Card>}
    <Dialog open={confirm} onOpenChange={setConfirm}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('storage.confirmTitle')}</DialogTitle>
          <DialogDescription>{t('storage.confirm', {size: sum(chosen)})}</DialogDescription>
        </DialogHeader>
        <ul className="text-sm">{chosen.map(item => <li key={item.id}>{t('storage.' + item.id)} · {bytes(item.bytes)}</li>)}</ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>
          <Button variant="destructive" disabled={readOnly || busy || !chosen.length} onClick={() => {
            setConfirm(false);
            cleanup.mutate({scan_id: report.scan_id, categories: chosen.map(item => item.id)});
          }}>{t('storage.clean')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
