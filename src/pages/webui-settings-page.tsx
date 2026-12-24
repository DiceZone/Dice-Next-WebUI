import React, { useState, useEffect, useRef } from 'react';
import { useTourState, useTourValue } from '@/components/onboarding/tour-data';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LOG_LEVELS, normalizeLogLevel } from '@/lib/runtime-logs';
import type { LogLevel } from '@/types/log';
import { zustandAppStore } from '@/store/app-store';
import { useToast } from '@/hooks/use-toast';
import { useFormLeaveGuard } from '@/hooks/use-form-leave-guard';
import { ADMIN_PASSWORD_MAX_LENGTH, isValidAdminPassword, sanitizeAdminPassword } from '@/lib/admin-password';
import { Monitor, Key, Eye, EyeOff, Copy, Palette, Terminal, Lock, Server, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { SsoSettingsCard } from '@/components/settings/sso-settings-card';
import { SkinSettingsCard } from '@/components/settings/skin-settings-card';
import { useLockedMode } from '@/skin/active';
import { InstallAppCard } from '@/components/settings/install-app-card';
import { ThemeIcon } from '@/components/theme-icon';
import { usePanelLogout } from '@/hooks/use-panel-logout';

export const WebuiSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { apiKey, setApiKey, theme, setTheme } = zustandAppStore();
  const lockedTheme = useLockedMode();
  const toast = useToast();
  const { logout, busy: loggingOut } = usePanelLogout();
  const [apiKeyDraft, setLocalApiKey] = useTourState<string | null>(null, 'demo-api-key');
  const localApiKey = apiKeyDraft ?? apiKey ?? '';
  // Credential managers must not turn a background autofill into a settings edit.
  const [focusedCredential, setFocusedCredential] = useState<'key' | 'password' | null>(null);
  const [showKey, setShowKey] = useTourState(false, false);
  const [saving, setSaving] = useState(false);
  const [rawLog, setRawLog] = useTourState(false, false);
  const [logLevel, setLogLevel] = useTourState<LogLevel | 'off'>('info', 'info');
  const [logSaving, setLogSaving] = useState(false);
  // WebUI 登录口令
  const [pwInput, setPwInput] = useTourState('', '');
  const [pwEnabled, setPwEnabled] = useTourState(false, true);
  const [pwSaving, setPwSaving] = useState(false);
  const [showPw, setShowPw] = useTourState(false, false);
  // 运行 IP / 端口
  const [savedServer, setSavedServer] = useState({ host: '0.0.0.0', port: 18088 });
  const [serverDraft, setServerDraft] = useState<Partial<typeof savedServer>>({});
  const host = useTourValue(serverDraft.host ?? savedServer.host, '127.0.0.1');
  const port = useTourValue(serverDraft.port ?? savedServer.port, 18088);
  const [srvSaving, setSrvSaving] = useState(false);
  const guard = useFormLeaveGuard(!!pwInput || localApiKey !== (apiKey ?? '') ||
    host !== savedServer.host || port !== savedServer.port, saving || pwSaving || srvSaving);
  const [restartNeeded, setRestartNeeded] = useTourState(false, false);
  const [restarting, setRestarting] = useState(false);
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false);
  const mountedRef = useRef(true);
  const [passwordless, setPasswordless] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    void (async () => {
      try { const r = await fetch('/api/system/log-mode'); const j = await r.json(); if (j.code === 0) { setRawLog(!!j.data.raw); setLogLevel(j.data.level === 'off' ? 'off' : normalizeLogLevel(j.data.level)); } } catch { /* ignore */ }
      try { const r = await fetch('/api/auth/status'); const j = await r.json(); if (j?.data?.passwordless) setPasswordless(true); } catch { /* ignore */ }
      try { const r = await fetch('/api/system/webui-auth'); const j = await r.json(); if (j.code === 0) setPwEnabled(!!j.data.enabled); } catch { /* ignore */ }
      try { const r = await fetch('/api/system/server-config'); const j = await r.json(); if (j.code === 0) {
        const loaded = { host: j.data.host || '0.0.0.0', port: Number(j.data.port) || 18088 };
        setSavedServer(loaded);
      } } catch { /* ignore */ }
    })();
  }, []);

  const handleSavePassword = async () => {
    if (!isValidAdminPassword(pwInput, true)) { toast({ title: t('auth.setup_short'), variant: 'destructive' }); return; }
    setPwSaving(true);
    try {
      const r = await fetch('/api/system/webui-auth', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pwInput }) });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      setPwEnabled(!!j.data.enabled);
      setPwInput('');
      toast({ title: pwInput ? t('settings.webpw_set_ok') : t('settings.webpw_cleared') });
    } catch { toast({ title: t('common.save_fail'), variant: 'destructive' }); }
    finally { setPwSaving(false); }
  };

  const handleSaveServer = async () => {
    setSrvSaving(true);
    try {
      const r = await fetch('/api/system/server-config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ host, port }) });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      setRestartNeeded(!!j.data.restart_required);
      setSavedServer({ host, port });
      setServerDraft({});
      toast({ title: t('common.save_success') });
    } catch { toast({ title: t('common.save_fail'), variant: 'destructive' }); }
    finally { setSrvSaving(false); }
  };

  const handleRestart = async () => {
    if (restarting) return;
    setRestartConfirmOpen(false);
    setRestarting(true);
    try {
      const response = await fetch('/api/system/restart', { method: 'POST' });
      const result = await response.json();
      if (!response.ok || result.code !== 0) {
        if (mountedRef.current) setRestarting(false);
        toast({ title: result.message || t('common.operation_fail'), variant: 'destructive' });
        return;
      }
    } catch {
      /* 连接会断开属正常，继续等待核心恢复 */
    }

    const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
    await wait(900);
    const deadline = Date.now() + 30_000;
    let recovered = false;
    while (mountedRef.current && Date.now() < deadline) {
      try {
        const probe = await fetch('/api/system/status', { cache: 'no-store' });
        if (probe.ok) {
          const payload = await probe.json();
          if (payload?.code === 0) {
            recovered = true;
            break;
          }
        }
      } catch {
        /* 核心仍在重启中 */
      }
      await wait(800);
    }
    if (!mountedRef.current) return;
    setRestarting(false);
    if (recovered) {
      setRestartNeeded(false);
      try {
        const r = await fetch('/api/system/server-config');
        const j = await r.json();
        if (j.code === 0) {
          setSavedServer({ host: j.data.host || '0.0.0.0', port: Number(j.data.port) || 18088 });
        }
      } catch { /* ignore */ }
      toast({ title: t('settings.restart_done') });
    } else {
      toast({ title: t('settings.restarting') });
    }
  };

  const handleSaveApiKey = async () => {
    setSaving(true);
    try { setApiKey(localApiKey || null); setLocalApiKey(null); toast({ title: t('settings.key_saved') }); }
    catch { toast({ title: t('common.save_fail'), variant: 'destructive' }); }
    finally { setSaving(false); }
  };
  const handleCopyApiKey = async () => {
    if (!apiKey) { toast({ title: t('settings.key_not_set'), variant: 'destructive' }); return; }
    try { await navigator.clipboard.writeText(apiKey); toast({ title: t('common.copy_success') }); }
    catch { toast({ title: t('common.copy_fail'), variant: 'destructive' }); }
  };

  const toggleRawLog = async (raw: boolean) => {
    setRawLog(raw);
    try {
      const r = await fetch('/api/system/log-mode', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }) });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      toast({ title: t('common.save_success') });
    } catch { setRawLog(!raw); toast({ title: t('common.save_fail'), variant: 'destructive' }); }
  };
  const changeLogLevel = async (level: LogLevel) => {
    setLogSaving(true);
    try {
      const response = await fetch('/api/system/log-mode', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level }) });
      const result = await response.json();
      if (!response.ok || result.code !== 0) throw new Error(result.message);
      setLogLevel(normalizeLogLevel(result.data.level));
      toast({ title: t('common.save_success') });
    } catch { toast({ title: t('common.save_fail'), variant: 'destructive' }); }
    finally { setLogSaving(false); }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {guard.node}
      <PageHeader icon={Monitor} title={t('webui.title')} description={t('webui.desc')} help={t('page_help.webui')} />

      {/* API Key */}
      <Card data-setting-anchor="webui-api-key">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Key className="h-4 w-4" />{t('settings.api_key_title')}
            <FeatureHelp title={t('settings.api_key_title')} description={<p>{t('settings.api_key_desc')}</p>} />
          </CardTitle>
          <CardDescription>{t('feature_help.api_key_note')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="api-key">{t('settings.api_key_label')}</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input id="api-key" type={showKey ? 'text' : 'password'} placeholder={t('settings.api_key_placeholder')} value={localApiKey}
                  autoComplete="off" readOnly={focusedCredential !== 'key'}
                  onFocus={() => setFocusedCredential('key')} onBlur={() => setFocusedCredential(null)}
                  onChange={(e) => { if (!e.currentTarget.readOnly) setLocalApiKey(e.target.value); }} />
                <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-full" onClick={() => setShowKey(!showKey)}>
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              <Button variant="outline" size="icon" onClick={handleCopyApiKey} disabled={!apiKey}><Copy className="h-4 w-4" /></Button>
            </div>
          </div>
          <Button onClick={handleSaveApiKey} disabled={saving}>{saving ? t('common.saving') : t('settings.save_key')}</Button>
        </CardContent>
      </Card>

      <Card data-setting-anchor="webui-password">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Lock className="h-4 w-4" />{t('settings.webpw_title')}
            <FeatureHelp title={t('settings.webpw_title')} description={<>
              <p>{t(passwordless ? 'settings.webpw_local_desc' : 'settings.webpw_desc')}</p>
              <p>{t('settings.webpw_hint')}</p>
            </>} />
          </CardTitle>
          <CardDescription>{t(passwordless ? 'settings.webpw_local_desc' : 'settings.webpw_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">
            {t('settings.webpw_status')}：
            <span className={pwEnabled ? 'text-green-600 dark:text-green-400 font-medium' : 'text-muted-foreground'}>
              {pwEnabled ? t('common.enabled') : t('settings.webpw_off')}
            </span>
          </p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input type={showPw ? 'text' : 'password'} placeholder={t('settings.webpw_placeholder')} value={pwInput}
                autoCapitalize="none" spellCheck={false} inputMode="text" pattern="[!-~]*" maxLength={ADMIN_PASSWORD_MAX_LENGTH}
                autoComplete="new-password" readOnly={focusedCredential !== 'password'}
                onFocus={() => setFocusedCredential('password')} onBlur={() => setFocusedCredential(null)}
                onChange={(e) => { if (!e.currentTarget.readOnly) setPwInput(sanitizeAdminPassword(e.target.value)); }} />
              <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-full" onClick={() => setShowPw(!showPw)}>
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
            <Button onClick={handleSavePassword} disabled={pwSaving || (pwInput.length > 0 && !isValidAdminPassword(pwInput))}>{pwSaving ? t('common.saving') : t('common.save')}</Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('settings.webpw_hint')}</p>
          {pwEnabled && !passwordless && (
            <Button id="webui-logout" variant="outline" size="sm" onClick={() => void logout()} disabled={loggingOut}>{t('settings.logout')}</Button>
          )}
        </CardContent>
      </Card>

      {/* 第三方登录 */}
      <SsoSettingsCard />

      {/* 运行 IP / 端口 */}
      <Card data-setting-anchor="webui-server">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Server className="h-4 w-4" />{t('settings.server_title')}
            <FeatureHelp title={t('settings.server_title')} description={<>
              <p>{t('settings.server_desc')}</p>
              <p>{t('settings.server_hint')}</p>
              <p>{t('settings.restart_update_hint')}</p>
            </>} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="srv-host" className="text-xs">{t('settings.server_host')}</Label>
              <Input id="srv-host" className="h-9 w-44 text-sm" value={host} disabled={srvSaving} onChange={(e) => setServerDraft(draft => ({ ...draft, host: e.target.value }))} placeholder="0.0.0.0" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="srv-port" className="text-xs">{t('settings.server_port')}</Label>
              <Input id="srv-port" type="number" min={1} max={65535} className="h-9 w-28 text-sm" value={port} disabled={srvSaving} onChange={(e) => setServerDraft(draft => ({ ...draft, port: Number(e.target.value) }))} />
            </div>
            <Button size="sm" onClick={handleSaveServer} disabled={srvSaving}>{srvSaving ? t('common.saving') : t('common.save')}</Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('settings.server_hint')}</p>
          <p className="text-xs text-muted-foreground">{t('settings.restart_update_hint')}</p>
          {restarting && (
            <div className="flex items-center gap-2.5 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-foreground">
              <RefreshCw className="h-4 w-4 animate-spin text-primary shrink-0" />
              <span>{t('settings.restarting_wait')}</span>
            </div>
          )}
          {restartNeeded && !restarting && (
            <div className="flex items-center gap-3 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-sm">
              <span className="text-amber-700 dark:text-amber-400">{t('settings.server_restart_note')}</span>
              <Button size="sm" variant="outline" disabled={restarting} onClick={() => void handleRestart()}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t('settings.restart_now')}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <p className="text-xs text-muted-foreground">{t('settings.restart_core_desc')}</p>
            <Button
              size="sm"
              variant="outline"
              disabled={restarting}
              onClick={() => setRestartConfirmOpen(true)}
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${restarting ? 'animate-spin' : ''}`} />
              {restarting ? t('settings.restarting_short') : t('settings.restart_core')}
            </Button>
          </div>
          <Dialog open={restartConfirmOpen} onOpenChange={setRestartConfirmOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('settings.restart_confirm_title')}</DialogTitle>
                <DialogDescription>{t('settings.restart_confirm_desc')}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setRestartConfirmOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button onClick={() => void handleRestart()}>
                  {t('settings.restart_core')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>

      {/* 主题偏好 */}
      <Card data-setting-anchor="webui-theme">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Palette className="h-4 w-4" />{t('settings.theme_title')}
            <FeatureHelp title={t('settings.theme_title')} description={<p>{t('settings.theme_desc')}</p>} />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            {(['light', 'dark', 'system'] as const).map((tv) => (
              <Button key={tv} variant={(lockedTheme ?? theme) === tv ? 'default' : 'outline'} disabled={!!lockedTheme} size="sm" className="gap-1.5" onClick={() => setTheme(tv)}>
                <ThemeIcon mode={tv} className="h-4 w-4" />
                {t(`settings.theme_${tv}`)}
              </Button>
            ))}
          </div>
          {lockedTheme && <p className="mt-3 text-xs text-muted-foreground">{t(`skin.only_${lockedTheme}`)}</p>}
        </CardContent>
      </Card>

      <SkinSettingsCard />

      <InstallAppCard />

      {/* 控制台日志 */}
      <Card data-setting-anchor="webui-log">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Terminal className="h-4 w-4" />{t('settings.log_title')}
            <FeatureHelp title={t('settings.log_title')} description={t('runtime_logs.help')} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Label htmlFor="recording-log-level">{t('runtime_logs.recording_level')}</Label>
            <Select value={logLevel} disabled={logSaving} onValueChange={(value) => void changeLogLevel(value as LogLevel)}>
              <SelectTrigger id="recording-log-level" className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                {logLevel === 'off' && <SelectItem value="off" disabled>OFF</SelectItem>}
                {LOG_LEVELS.map((level) => <SelectItem key={level} value={level}>{level.toUpperCase()}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">{t('runtime_logs.recording_note')}</p>
          {(logLevel === 'debug' || logLevel === 'trace') && <p className="text-xs text-amber-700 dark:text-amber-300">{t('runtime_logs.debug_content_note')}</p>}
          <div className="flex items-center justify-between">
            <Label htmlFor="raw-log" className="font-normal">{t('runtime_logs.protocol')}</Label>
            <Switch id="raw-log" checked={rawLog} onCheckedChange={toggleRawLog} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
export default WebuiSettingsPage;
