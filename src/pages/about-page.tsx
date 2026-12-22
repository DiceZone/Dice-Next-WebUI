import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Check, Copy, Download, Info, RefreshCw, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { TimePicker } from '@/components/ui/date-time-picker';
import { Badge } from '@/components/ui/badge';
import { FeatureHelp } from '@/components/ui/feature-help';
import { HelpLabel } from '@/components/ui/help-label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiClient, ApiTimeoutError } from '@/lib/api-client';
import { useCoreTime } from '@/lib/core-time';
import { canInstallPendingUpdate, formatVersion, formatScheduledInstallAt, isPendingUpdateMatchesLatest, isPendingUpdateOutdated, updateTimezoneLabel, isUpdateBusy, type UpdateAction, type UpdateSource, type UpdateSettings, type UpdateStatus } from '@/lib/system-update';
import { useSystemUpdateStore } from '@/store/system-update-store';
import { formatBuildTimeUtc8 } from '@/lib/build-time';
import { loadReleaseNotes, type ReleaseNote } from '@/lib/release-changelog';
import { useDialogs } from '@/hooks/use-dialogs';
import { PageHeader } from '@/components/ui/page-header';
import {
  getVisibleUpdateError,
  INITIAL_UPDATE_ERROR_NOTICE,
  updateErrorNoticeReducer,
} from '@/lib/update-error-notice';

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** index);
  return value.toFixed(index === 0 ? 0 : 1) + ' ' + units[index];
};

const PROJECT_CREDITS = [
  ['Dice!', 'https://github.com/Dice-Developer-Team/Dice'],
  ['SealDice', 'https://github.com/sealdice/sealdice-core'],
  ['OlivOS', 'https://github.com/OlivOS-Team/OlivOS'],
  ['NapCat', 'https://github.com/NapNeko/NapCatQQ'],
  ['LLOneBot', 'https://www.llonebot.com/'],
  ['SnowLuma', 'https://snowluma.github.io/'],
  ['MaiBot', 'https://github.com/Mai-with-u/MaiBot'],
  ['CatOfficial', 'https://github.com/DiceZone/CatOfficial'],
] as const;

/** The panel covers the core and the web panel only; client technologies are listed in the App. */
const STACK_GROUPS = ['backend', 'script', 'frontend', 'adapter', 'build'] as const;

export const AboutPage: React.FC = () => {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const dialogs = useDialogs(t);
  const version = useSystemUpdateStore((state) => state.version);
  const updateStatus = useSystemUpdateStore((state) => state.status);
  const setUpdateStatus = useSystemUpdateStore((state) => state.accept);
  const [buildTime, setBuildTime] = useState('');
  const [updateDraft, setUpdateDraft] = useState<UpdateSettings | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const settingsDirtyRef = useRef(settingsDirty);
  settingsDirtyRef.current = settingsDirty;
  const [statusUncertain, setStatusUncertain] = useState(false);
  const [working, setWorking] = useState('');
  const operationRef = useRef(false);
  const actionEpochRef = useRef(0);
  const [errorNotice, dispatchErrorNotice] = useReducer(
    updateErrorNoticeReducer,
    INITIAL_UPDATE_ERROR_NOTICE,
  );
  const [errorCopied, setErrorCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const visibleUpdateError = getVisibleUpdateError(errorNotice);

  useEffect(() => {
    setErrorCopied(false);
  }, [visibleUpdateError]);

  useEffect(() => {
    void apiClient.get<{ buildTime?: string }>('/system/status', { timeoutMs: 10000 })
      .then((response) => setBuildTime(response.data.buildTime || ''))
      .catch(() => {});
  }, []);

  const loadUpdateStatus = useCallback(async () => {
    const startedAt = actionEpochRef.current;
    try {
      const status = await useSystemUpdateStore.getState().refresh();
      if (startedAt !== actionEpochRef.current) return;
      setStatusUncertain(false);
      setUpdateDraft((current) => (settingsDirtyRef.current && current ? current : status.settings));
      dispatchErrorNotice({ type: 'poll-succeeded', error: status.error });
    } catch (error) {
      if (startedAt !== actionEpochRef.current) return;
      dispatchErrorNotice({
        type: 'poll-failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  useEffect(() => {
    void loadUpdateStatus();
    const timer = window.setInterval(() => void loadUpdateStatus(), 3000);
    return () => window.clearInterval(timer);
  }, [loadUpdateStatus]);

  const operationError = (error: unknown) => error instanceof ApiTimeoutError
    ? t('about.update_request_timeout') : error instanceof Error ? error.message : String(error);

  const invalidateStatus = () => {
    actionEpochRef.current++;
    useSystemUpdateStore.getState().invalidate();
  };

  const runAction = async (action: 'check' | 'download' | 'cancel') => {
    if (operationRef.current) return;
    operationRef.current = true;
    invalidateStatus();
    setWorking(action);
    dispatchErrorNotice({ type: 'operation-started' });
    setSaved(false);
    try {
      const response = await apiClient.post<UpdateStatus>('/system/update/' + action, undefined, { timeoutMs: 15000 });
      setUpdateStatus(response.data);
      setUpdateDraft((current) => (settingsDirtyRef.current && current ? current : response.data.settings));
      dispatchErrorNotice({ type: 'operation-finished', error: response.data.error });
    } catch (error) {
      dispatchErrorNotice({
        type: 'operation-finished',
        error: operationError(error),
      });
      setStatusUncertain(true);
      invalidateStatus();
      await loadUpdateStatus();
    } finally {
      operationRef.current = false;
      setWorking('');
    }
  };

  const installUpdate = async () => {
    if (operationRef.current) return;
    const confirmed = await dialogs.confirm({
      title: t('about.update_install_confirm_title'),
      description: t(
        updateStatus?.platform?.os === 'android'
          ? 'about.update_install_confirm_desc_android'
          : 'about.update_install_confirm_desc',
      ),
      confirmText: t(
        updateStatus?.platform?.os === 'android' ? 'about.update_install_android' : 'about.update_install',
      ),
      destructive: true,
    });
    if (!confirmed) return;

    if (operationRef.current) return;
    operationRef.current = true;
    invalidateStatus();
    setWorking('install');
    dispatchErrorNotice({ type: 'operation-started' });
    setSaved(false);
    try {
      const response = await apiClient.post<UpdateStatus>('/system/update/install', undefined, { timeoutMs: 15000 });
      setUpdateStatus(response.data);
      dispatchErrorNotice({ type: 'operation-finished', error: response.data.error });
    } catch (error) {
      dispatchErrorNotice({
        type: 'operation-finished',
        error: operationError(error),
      });
      setStatusUncertain(true);
      invalidateStatus();
      await loadUpdateStatus();
    } finally {
      operationRef.current = false;
      setWorking('');
    }
  };

  const deletePendingUpdate = async () => {
    if (operationRef.current) return;
    const confirmed = await dialogs.confirm({
      title: t('about.package_delete_confirm_title'),
      description: t('about.package_delete_confirm_desc'),
      confirmText: t('about.package_delete'),
      destructive: true,
    });
    if (!confirmed) return;

    if (operationRef.current) return;
    operationRef.current = true;
    invalidateStatus();
    setWorking('delete');
    dispatchErrorNotice({ type: 'operation-started' });
    setSaved(false);
    try {
      const response = await apiClient.delete<UpdateStatus>('/system/update/pending', { timeoutMs: 15000 });
      setUpdateStatus(response.data);
      dispatchErrorNotice({ type: 'operation-finished', error: response.data.error });
    } catch (error) {
      dispatchErrorNotice({
        type: 'operation-finished',
        error: operationError(error),
      });
      setStatusUncertain(true);
      invalidateStatus();
      await loadUpdateStatus();
    } finally {
      operationRef.current = false;
      setWorking('');
    }
  };

  const saveUpdateSettings = async () => {
    if (!updateDraft || operationRef.current) return;
    operationRef.current = true;
    invalidateStatus();
    setWorking('save');
    dispatchErrorNotice({ type: 'operation-started' });
    setSaved(false);
    try {
      const response = await apiClient.put<UpdateStatus>('/system/update', updateDraft, { timeoutMs: 15000 });
      setUpdateStatus(response.data);
      setUpdateDraft(response.data.settings);
      setSettingsDirty(false);
      setSaved(true);
      dispatchErrorNotice({ type: 'operation-finished', error: response.data.error });
    } catch (error) {
      dispatchErrorNotice({
        type: 'operation-finished',
        error: operationError(error),
      });
    } finally {
      operationRef.current = false;
      setWorking('');
    }
  };

  const updateSetting = <K extends keyof UpdateSettings>(key: K, value: UpdateSettings[K]) => {
    setUpdateDraft((current) => (current ? { ...current, [key]: value } : current));
    setSettingsDirty(true);
    setSaved(false);
  };

  const copyUpdateError = async () => {
    if (!visibleUpdateError) return;
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(visibleUpdateError);
        copied = true;
      } catch {
        // HTTP deployments may not expose Clipboard API; fall back below.
      }
    }
    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = visibleUpdateError;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      try {
        textarea.select();
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        textarea.remove();
      }
    }
    setErrorCopied(copied);
  };

  const phase = updateStatus?.phase ?? 'idle';
  const updateBusy = isUpdateBusy(phase);
  const isAndroid = updateStatus?.platform?.os === 'android';
  const pendingMatchesLatest = isPendingUpdateMatchesLatest(updateStatus);
  const canInstallPending = canInstallPendingUpdate(updateStatus);
  const pendingOutdated = isPendingUpdateOutdated(updateStatus);
  const autoInstallLocked = !updateStatus?.installSupported || isAndroid;
  const scheduleDisabled = !updateDraft?.autoCheck || updateDraft.autoAction !== 'install'
    || !updateStatus?.scheduledInstallSupported || !!working;
  const phaseVariant = phase === 'error'
    ? 'danger'
    : phase === 'up_to_date'
      ? 'success'
      : updateBusy
        ? 'info'
        : updateStatus?.updateAvailable
          ? 'warning'
          : 'neutral';

  return (
    <div className="@container space-y-6">
      <PageHeader icon={Info} title={t('about.title')} description={t('about.subtitle')} help={t('page_help.about')} />

      <div className="grid items-start gap-6 @min-[54rem]:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('about.intro_title')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p dangerouslySetInnerHTML={{ __html: t('about.intro_text') }} />
              <p>{t('about.license')}</p>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-medium text-foreground">{t('about.thanks_title')}</span>
                {PROJECT_CREDITS.map(([name, url]) => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{name}</a>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card data-tour="about-version">
            <CardHeader>
              <CardTitle className="text-base">{t('about.version_title')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t('about.current_version')}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-medium">{formatVersion(version)}</span>
                </div>
              </div>
              {buildTime && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('about.build_time')}</span>
                  <span className="font-mono text-xs">{formatBuildTimeUtc8(buildTime)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('about.backend_framework')}</span>
                <span>Drogon (C++20)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('about.frontend_framework')}</span>
                <span>React + TypeScript</span>
              </div>
            </CardContent>
          </Card>

          <Card data-tour="about-stack">
            <CardHeader>
              <CardTitle className="text-base">{t('about.stack_title')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              {STACK_GROUPS.map((group) => (
                <p key={group}><strong className="text-foreground">{t(`about.stack_${group}`)}</strong>：{t(`about.stack_${group}_text`)}</p>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('about.testers_title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3">
                {TESTERS.map((p) => (
                  <div key={p.qq} className="flex items-center gap-2.5">
                    <img
                      src={`https://q1.qlogo.cn/g?b=qq&nk=${p.qq}&s=100`}
                      alt={p.name}
                      loading="lazy"
                      className="h-9 w-9 rounded-full bg-muted object-cover shrink-0"
                    />
                    <span className="text-sm font-medium truncate">{p.name}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
        <div className="@container min-w-0 space-y-6">
          <Card data-setting-anchor="about-update">
            <CardHeader className="space-y-1">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <RefreshCw className="h-4 w-4" />
                  {t('about.update_title')}
                  <FeatureHelp title={t('about.update_title')} description={<p>{t('about.update_desc')}</p>} />
                </CardTitle>
                <Badge variant={phaseVariant}>
                  {t('about.phase_' + phase, { defaultValue: phase })}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">{t('about.current_version')}</span>
                  <span className="font-mono">{formatVersion(updateStatus?.current ?? version)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">{t('about.latest_version')}</span>
                  <span className="font-mono">
                    {updateStatus?.latest?.tag ?? t('about.update_not_checked')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">{t('about.update_platform')}</span>
                  <span className="font-mono">
                    {updateStatus ? updateStatus.platform.os + '/' + updateStatus.platform.arch : '—'}
                  </span>
                </div>
                {updateStatus?.source && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t('about.update_source_used')}</span>
                    <span className="font-mono text-xs break-all text-right">{updateStatus.source}</span>
                  </div>
                )}
                {!!updateStatus?.checkedAt && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t('about.update_checked_at')}</span>
                    <span>{coreTime(updateStatus.checkedAt)}</span>
                  </div>
                )}
                {updateStatus?.latest?.asset && (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">{t('about.update_asset')}</span>
                      <span className="min-w-0 break-all font-mono text-xs text-right">
                        {updateStatus.latest.asset.name} ({formatBytes(updateStatus.latest.asset.size)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">{t('about.update_integrity')}</span>
                      <span className="font-mono text-xs">{updateStatus.latest.asset.sha256.slice(0, 12)}…</span>
                    </div>
                  </>
                )}
                {['connecting', 'downloading', 'verifying', 'preparing', 'cancelling'].includes(phase) && updateStatus && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{t('about.phase_' + phase)}</span>
                      <span>{formatBytes(updateStatus.downloadedBytes)} / {formatBytes(updateStatus.totalBytes)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{
                          width: Math.min(100, updateStatus.totalBytes > 0
                            ? (updateStatus.downloadedBytes / updateStatus.totalBytes) * 100
                            : 0) + '%',
                        }}
                      />
                    </div>
                  </div>
                )}
                {updateStatus?.pending && (
                  <div className="mt-1 space-y-2 rounded-md border bg-muted/30 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-medium text-muted-foreground">
                          {t('about.package_staged')}
                          {updateStatus.pendingTag ? ` (${updateStatus.pendingTag})` : ''}
                        </div>
                        <div className="break-all font-mono text-xs text-foreground select-all">
                          {updateStatus.pendingAssetName || updateStatus.pendingTag || '—'}
                          {updateStatus.pendingAssetSize ? ` (${formatBytes(updateStatus.pendingAssetSize)})` : ''}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 shrink-0 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={updateBusy || !!working || statusUncertain}
                        onClick={() => void deletePendingUpdate()}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('about.package_delete')}
                      </Button>
                    </div>
                    {pendingOutdated && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        {t('about.package_outdated_hint', { staged: updateStatus.pendingTag, latest: updateStatus.latest?.tag })}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {visibleUpdateError && (
                <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words select-text">
                    {t('about.update_error')}: {visibleUpdateError}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-destructive hover:text-destructive"
                    onClick={() => void copyUpdateError()}
                    title={t('common.copy')}
                  >
                    {errorCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {t(errorCopied ? 'common.copied' : 'common.copy')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-destructive hover:text-destructive"
                    onClick={() => {
                      dispatchErrorNotice({ type: 'dismissed' });
                      setErrorCopied(false);
                    }}
                    aria-label={t('about.update_error_dismiss')}
                    title={t('about.update_error_dismiss')}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {updateStatus?.selfUpdateBlockedReason === 'container' ? (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
                  {t('about.update_container_hint', {
                    type: updateStatus.runtime?.containerType || 'container',
                  })}
                </div>
              ) : updateStatus?.platform?.os === 'android' ? (
                <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                  {t('about.update_android_hint')}
                </div>
              ) : updateStatus && !updateStatus.installSupported ? (
                <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                  {t('about.update_manual_hint')}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => void runAction('check')}
                  disabled={updateBusy || !!working || statusUncertain}
                >
                  <RefreshCw className={'mr-2 h-4 w-4 ' + (phase === 'checking' ? 'animate-spin' : '')} />
                  {t('about.update_check')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void runAction('download')}
                  disabled={updateStatus?.downloadSupported === false || !updateStatus?.updateAvailable || !updateStatus.latest?.asset || pendingMatchesLatest || updateBusy || !!working || statusUncertain}
                >
                  <Download className="mr-2 h-4 w-4" />
                  {t('about.update_download')}
                </Button>
                <Button
                  onClick={() => void installUpdate()}
                  disabled={!updateStatus?.installSupported || !updateStatus.pending || !canInstallPending || updateBusy || !!working || statusUncertain}
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  {t(isAndroid ? 'about.update_install_android' : 'about.update_install')}
                </Button>
                {updateStatus?.cancelSupported && (updateStatus.canCancel || phase === 'cancelling') && (
                  <Button variant="outline" onClick={() => void runAction('cancel')}
                    disabled={!updateStatus.canCancel || !!working}>
                    <X className="mr-2 h-4 w-4" />
                    {t(phase === 'cancelling' ? 'about.phase_cancelling' : 'about.update_cancel')}
                  </Button>
                )}
                {statusUncertain && (
                  <Button variant="outline" onClick={() => void loadUpdateStatus()} disabled={!!working}>
                    <RefreshCw className="mr-2 h-4 w-4" />{t('about.update_refresh_status')}
                  </Button>
                )}
              </div>
              {statusUncertain && <p className="text-sm text-muted-foreground">{t('about.update_status_uncertain')}</p>}
              {!!updateStatus?.scheduledInstallAt && pendingMatchesLatest && (
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm" role="status">
                  {t('about.update_scheduled_pending', {
                    tag: updateStatus.pendingTag || updateStatus.latest?.tag || '',
                    time: formatScheduledInstallAt(updateStatus.scheduledInstallAt, updateStatus.timezoneMinutes ?? 0),
                  })}
                </div>
              )}

              <Separator />

              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-medium">{t('about.update_settings')}</h3>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <HelpLabel htmlFor="update-auto-check" title={t('about.update_auto_check')} description={<p>{t('about.update_auto_check_desc')}</p>} />
                  </div>
                  <Switch
                    id="update-auto-check"
                    checked={updateDraft?.autoCheck ?? false}
                    disabled={!updateDraft}
                    onCheckedChange={(checked) => updateSetting('autoCheck', checked)}
                  />
                </div>

                <div className="grid gap-4 @sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <div className="flex min-h-6 flex-1 items-center">
                      <Label htmlFor="update-interval">{t('about.update_interval')}</Label>
                    </div>
                    <Select
                      value={String(updateDraft?.intervalHours ?? 6)}
                      disabled={!updateDraft || !updateDraft.autoCheck}
                      onValueChange={(value) => updateSetting('intervalHours', Number(value))}
                    >
                      <SelectTrigger id="update-interval"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[1, 3, 6, 12, 24, 48, 72, 168].map((hours) => (
                          <SelectItem key={hours} value={String(hours)}>
                            {t('about.update_hours', { count: hours })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex min-h-6 flex-1 items-center gap-1.5">
                      <Label htmlFor="update-auto-action">{t('about.update_auto_action')}</Label>
                      <FeatureHelp title={t('about.update_auto_action')} description={
                        <dl className="space-y-2">
                          {(['notify', 'download', 'install'] as const).map((action) => (
                            <div key={action}>
                              <dt className="font-medium">{t(`about.action_${action}`)}</dt>
                              <dd>{t(`about.update_action_${action}_desc`)}</dd>
                            </div>
                          ))}
                        </dl>
                      } />
                    </div>
                    <Select
                      value={isAndroid && updateDraft?.autoAction === 'install'
                        ? 'download'
                        : (updateDraft?.autoAction ?? 'notify')}
                      disabled={!updateDraft || !updateDraft.autoCheck}
                      onValueChange={(value) => {
                        if (isAndroid && value === 'install') return;
                        updateSetting('autoAction', value as UpdateAction);
                      }}
                    >
                      <SelectTrigger id="update-auto-action"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="notify">{t('about.action_notify')}</SelectItem>
                        <SelectItem value="download" disabled={updateStatus?.downloadSupported === false}>
                          {t('about.action_download')}
                        </SelectItem>
                        <SelectItem value="install" disabled={autoInstallLocked}>
                          {t('about.action_install')}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div data-setting-anchor="about-update-schedule" role="group" aria-disabled={scheduleDisabled}
                    className={'space-y-3 rounded-lg border p-3 sm:col-span-2' + (scheduleDisabled ? ' bg-muted/40 opacity-50' : '')}>
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-1.5">
                        <Label htmlFor="update-scheduled-install">{t('about.update_scheduled_install')}</Label>
                        <FeatureHelp title={t('about.update_scheduled_install')}
                          ariaLabel={t('about.update_scheduled_install_help')}
                          description={<>
                            <p>{t('about.update_scheduled_install_desc')}</p>
                            {!updateStatus?.scheduledInstallSupported && <p>{t('about.update_schedule_unsupported')}</p>}
                          </>}
                        />
                      </div>
                      <Switch id="update-scheduled-install"
                        checked={updateDraft?.scheduledInstall ?? false}
                        disabled={scheduleDisabled}
                        onCheckedChange={(checked) => updateSetting('scheduledInstall', checked)}
                      />
                    </div>
                    {updateDraft?.scheduledInstall && (
                      <div className="max-w-sm space-y-2">
                        <Label>{t('about.update_install_time')}</Label>
                        <TimePicker value={updateDraft.installTime ?? '04:00'}
                          label={t('about.update_install_time')}
                          disabled={scheduleDisabled}
                          onValueChange={(value) => updateSetting('installTime', value)}
                        />
                        <p className="text-xs text-muted-foreground">{t('about.update_install_timezone', {
                          timezone: updateTimezoneLabel(updateStatus?.timezoneMinutes ?? 0),
                        })}</p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 sm:col-span-2">
                    <div className="flex items-center gap-1.5">
                      <Label>{t('about.update_source')}</Label>
                      <FeatureHelp title={t('about.update_source')} description={<>
                        <p>{t('about.update_settings_desc')}</p>
                        <p>{t('about.update_source_desc')}</p>
                      </>} />
                    </div>
                    <Select
                      value={updateDraft?.source ?? 'auto'}
                      disabled={!updateDraft}
                      onValueChange={(value) => updateSetting('source', value as UpdateSource)}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">{t('about.source_auto')}</SelectItem>
                        <SelectItem value="direct">{t('about.source_direct')}</SelectItem>
                        <SelectItem value="mirror">{t('about.source_mirror')}</SelectItem>
                        <SelectItem value="custom">{t('about.source_custom')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {updateDraft?.source === 'custom' && (
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="update-custom-mirror">{t('about.update_custom_mirror')}</Label>
                      <Input
                        id="update-custom-mirror"
                        value={updateDraft.customMirror}
                        placeholder={t('about.custom_mirror_placeholder')}
                        onChange={(event) => updateSetting('customMirror', event.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">{t('about.custom_mirror_desc')}</p>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    onClick={() => void saveUpdateSettings()}
                    disabled={!settingsDirty || !!working || !updateDraft}
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {t('about.update_save')}
                  </Button>
                  {saved && <span className="text-sm text-green-600 dark:text-green-400">{t('about.update_saved')}</span>}
                </div>
              </div>
            </CardContent>
          </Card>

          <ReleaseChangelog />
        </div>
      </div>

      {dialogs.node}
    </div>
  );
};

const RELEASES_PAGE = 'https://github.com/DiceZone/Dice-Next/releases';

function ReleaseChangelog() {
  const { t } = useTranslation();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [notes, setNotes] = useState<ReleaseNote[]>([]);
  const [cached, setCached] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    loadReleaseNotes(controller.signal)
      .then(({ notes: parsed, source }) => {
        if (controller.signal.aborted) return;
        setNotes(parsed); setCached(source === 'cache');
        setState('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState('error');
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('about.changelog_title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm text-muted-foreground">
        {state === 'loading' && <p>{t('about.changelog_loading')}</p>}
        {state === 'error' && (
          <p>
            {t('about.changelog_unavailable')}{' '}
            <Button variant="link" size="sm" onClick={() => setAttempt(value => value + 1)}>{t('common.retry')}</Button>{' '}
            <a className="text-primary hover:underline" href={RELEASES_PAGE} target="_blank" rel="noopener noreferrer">
              {t('about.changelog_all')}
            </a>
          </p>
        )}
        {state === 'ready' && cached && <p>{t('about.changelog_cached')}{' '}
          <Button variant="link" size="sm" onClick={() => setAttempt(value => value + 1)}>{t('common.retry')}</Button>
        </p>}
        {state === 'ready' && notes.map((release, index) => (
          <div key={release.tag}>
            {index > 0 && <Separator className="mb-4" />}
            <p className="font-medium text-foreground">
              <a className="hover:underline" href={release.url} target="_blank" rel="noopener noreferrer">
                {release.tag}
              </a>
              {release.publishedOn && <span className="ml-2 font-normal text-muted-foreground">{release.publishedOn}</span>}
            </p>
            <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{release.notes || t('about.changelog_no_detail')}</p>
          </div>
        ))}
        {state === 'ready' && (
          <p>
            <a className="text-primary hover:underline" href={RELEASES_PAGE} target="_blank" rel="noopener noreferrer">
              {t('about.changelog_all')}
            </a>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// Beta testers — nickname shown, QQ used to load the avatar.
const TESTERS: { name: string; qq: string }[] = [
  { name: '剪影', qq: '25373790' },
  { name: '平衡', qq: '869154801' },
  { name: '云嗣', qq: '2984360687' },
  { name: '贰狐', qq: '1735450' },
  { name: '条辣困', qq: '2404823271' },
  { name: '叶川', qq: '3190096508' },
  { name: '韶华', qq: '2130369737' },
  { name: '细雪', qq: '2431692084' },
  { name: '察生', qq: '2294044530' },
  { name: '霜桦', qq: '404507568' },
];

export default AboutPage;
