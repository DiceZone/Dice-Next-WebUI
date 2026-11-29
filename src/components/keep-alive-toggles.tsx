import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Switch } from '@/components/ui/switch';
import {
  canOpenKeepAliveSettings,
  getKeepAliveState,
  openKeepAliveItem,
  type KeepAliveItemId,
  type KeepAliveState,
} from '@/lib/app-bridge';

const ITEMS: { id: KeepAliveItemId; labelKey: string; detectableKey?: keyof KeepAliveState }[] = [
  { id: 'battery', labelKey: 'about.keep_alive_battery' },
  { id: 'autostart', labelKey: 'about.keep_alive_autostart', detectableKey: 'autostartDetectable' },
  { id: 'background', labelKey: 'about.keep_alive_background', detectableKey: 'backgroundDetectable' },
];

export function KeepAliveToggles() {
  const { t } = useTranslation();
  const [state, setState] = useState<KeepAliveState | null>(() => getKeepAliveState());

  const refresh = useCallback(() => {
    setState(getKeepAliveState());
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 1500);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  if (!canOpenKeepAliveSettings() || !state) return null;

  return (
    <div className="space-y-1">
      {ITEMS.map((item) => {
        const on = state[item.id];
        const detectable = item.detectableKey ? state[item.detectableKey] !== false : true;
        const hint = on
          ? t('about.keep_alive_on')
          : detectable
            ? t('about.keep_alive_off_hint')
            : t('about.keep_alive_undetectable');
        return (
          <div key={item.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="text-sm text-foreground">{t(item.labelKey)}</p>
              <p className="text-xs text-muted-foreground">{hint}</p>
            </div>
            <Switch
              checked={on}
              disabled={on}
              aria-label={t(item.labelKey)}
              onCheckedChange={(checked) => {
                if (on || !checked) return;
                openKeepAliveItem(item.id);
                window.setTimeout(refresh, 400);
              }}
            />
          </div>
        );
      })}
      <p className="pt-1 text-xs text-muted-foreground">{t('about.keep_alive_lock_hint')}</p>
    </div>
  );
}

export function KeepAliveSettingsCard() {
  const { t } = useTranslation();
  if (!canOpenKeepAliveSettings()) return null;
  return (
    <Card data-setting-anchor="settings-keep-alive">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-1.5">{t('about.keep_alive_title')}
          <FeatureHelp title={t('about.keep_alive_title')} description={<><p>{t('about.keep_alive_body')}</p></>} />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('about.keep_alive_banner')}</p>
        <KeepAliveToggles />
      </CardContent>
    </Card>
  );
}
