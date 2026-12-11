import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTourActive } from '@/components/onboarding/tour-data';
import { Button } from '@/components/ui/button';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import apiClient from '@/lib/api-client';
import { panelQueryClient } from '@/lib/query-client';

const queryKey = ['panel', 'sn-auto'];
function readSettings(data: { enabled: boolean }) {
  if (typeof data?.enabled !== 'boolean') throw new Error('Invalid settings response');
  return data;
}

export function SnAutoSetting() {
  const { t } = useTranslation();
  const touring = useTourActive();
  const toast = useToast();
  const query = useQuery({ queryKey, enabled: !touring,
    queryFn: async () => readSettings((await apiClient.get<{ enabled: boolean }>('/system/sn-auto')).data),
  }, panelQueryClient);
  const save = useMutation({
    mutationFn: async (enabled: boolean) => readSettings((await apiClient.put<{ enabled: boolean }>('/system/sn-auto', { enabled })).data),
    onSuccess: (data) => {
      panelQueryClient.setQueryData(queryKey, data);
      toast({ title: t('common.save_success') });
    },
    onError: (error) => toast({ title: t('common.save_fail'), description: String(error), variant: 'destructive' }),
  }, panelQueryClient);
  return <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0" data-setting-anchor="settings-sn-auto">
    <div className="min-w-0 flex-1 pr-2">
      <div className="flex items-center gap-1.5">
        <Label htmlFor="sn-auto" className="text-sm font-medium">{t('settings.sn_auto')}</Label>
        <FeatureHelp title={t('settings.sn_auto')} description={<><p>{t('settings.sn_auto_desc')}</p><p>{t('settings.sn_auto_help')}</p></>} />
      </div>
      <p id="sn-auto-description" className="text-xs text-muted-foreground mt-0.5">{t('settings.sn_auto_desc')}</p>
      {!touring && query.isError && <div role="alert" className="mt-2 flex items-center gap-2 text-xs text-destructive">
        {t('common.load_fail')}<Button size="sm" variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>{t('common.retry')}</Button>
      </div>}
    </div>
    <Switch id="sn-auto" aria-label={t('settings.sn_auto')} aria-describedby="sn-auto-description"
      className="shrink-0" checked={!touring && query.data?.enabled === true}
      disabled={touring || query.isPending || query.isError || save.isPending}
      onCheckedChange={(enabled) => save.mutate(enabled)} />
  </div>;
}
