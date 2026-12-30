import { useTourState } from '@/components/onboarding/tour-data';
import { tourSamples } from '@/lib/tour-samples';
import { useCoreTime } from '@/lib/core-time';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TimePicker } from '@/components/ui/date-time-picker';
import { useToast } from '@/hooks/use-toast';
import { useDialogs } from '@/hooks/use-dialogs';
import { Archive, Clock3, Database, Download, Loader2, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { LegacyTextReport } from '@/components/persona/legacy-text-report';
import { readLegacyTextReport, type LegacyTextReport as TextReport } from '@/lib/legacy-templates';
import { readMigrationView, uploadLegacyArchive, type LegacyArchive } from '@/lib/legacy-import';
import { Switch } from '@/components/ui/switch';
import { downloadHttpFile, saveDownload } from '@/lib/app-bridge';

type StoredBackup = { name: string; size: number; createdAt: number; automatic: boolean };
type ReplyReferenceReport = {
  converted: number; ambiguous: number; unresolved: number;
  details: { rule: string; field: string; reference: string; status: string; reason: string; target: string }[];
};
type BackupSelection = {
  config: boolean;
  coreDatabase: boolean;
  openopq: boolean;
  characterCards: boolean;
  chatHistory: boolean;
  gameLogs: boolean;
  runtimeLogs: boolean;
  auditLogs: boolean;
  decks: boolean;
  rules: boolean;
  help: boolean;
  cardTemplates: boolean;
  jsPlugins: boolean;
  luaMods: boolean;
  uploadedAssets: boolean;
  resourceImages: boolean;
  gameLogImages: boolean;
  chatMedia: boolean;
};
type AutoBackupConfig = { openopqAvailable?: boolean; enabled: boolean; schedule: 'interval' | 'daily'; intervalHours: number; dailyTime: string; keepDays: number; selection: BackupSelection; lastAutoAt: number };
const autoSelectionDefaults: BackupSelection = {
  config: true,
  coreDatabase: true,
  openopq: false,
  characterCards: true,
  chatHistory: true,
  gameLogs: true,
  runtimeLogs: false,
  auditLogs: false,
  decks: true,
  rules: true,
  help: true,
  cardTemplates: true,
  jsPlugins: true,
  luaMods: true,
  uploadedAssets: false,
  resourceImages: false,
  gameLogImages: false,
  chatMedia: false,
};
const fullSelection: BackupSelection = {
  ...autoSelectionDefaults,
  openopq: true,
  runtimeLogs: true,
  auditLogs: true,
  uploadedAssets: true,
  resourceImages: true,
  gameLogImages: true,
  chatMedia: true,
};

const normalizeSelection = (value?: Partial<BackupSelection>): BackupSelection => ({
  ...autoSelectionDefaults,
  ...(value || {}),
});

const formatSize = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
type SelectionItem = { key: keyof BackupSelection; large?: boolean };
// Labels come from backup.sel_<key> / backup.sel_<key>_desc so they follow the panel language.
const selectionGroups: Array<{ title: string; items: SelectionItem[] }> = [
  { title: 'group_data', items: [
    { key: 'config' }, { key: 'coreDatabase' }, { key: 'openopq' }, { key: 'characterCards' }, { key: 'chatHistory' },
  ] },
  { title: 'group_logs', items: [{ key: 'gameLogs' }, { key: 'runtimeLogs' }, { key: 'auditLogs' }] },
  { title: 'group_resources', items: [
    { key: 'decks' }, { key: 'rules' }, { key: 'help' }, { key: 'cardTemplates' }, { key: 'jsPlugins' }, { key: 'luaMods' },
  ] },
  { title: 'group_media', items: [
    { key: 'uploadedAssets', large: true }, { key: 'resourceImages', large: true },
    { key: 'gameLogImages', large: true }, { key: 'chatMedia', large: true },
  ] },
];

const SelectionOptions: React.FC<{
  value: BackupSelection;
  openopqAvailable?: boolean;
  onChange: (value: BackupSelection) => void;
}> = ({ value, openopqAvailable, onChange }) => {
  const { t } = useTranslation();
  return <div className="space-y-4">
    {selectionGroups.map((group) => (
      <div key={group.title} className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">{t(`backup.${group.title}`)}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {group.items.filter(item => item.key !== 'openopq' || openopqAvailable).map((item) => (
            <label key={item.key} className="flex cursor-pointer items-start gap-2 rounded border px-3 py-2.5 text-sm">
              <input className="mt-0.5" type="checkbox" checked={value[item.key]}
                onChange={(e) => onChange({ ...value, [item.key]: e.target.checked })} />
              <span className="min-w-0">
                <span className="font-medium">{t(`backup.sel_${item.key}`)}</span>
                {item.large && <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-400">{t('backup.large')}</span>}
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{t(`backup.sel_${item.key}_desc`)}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
    ))}
  </div>;
};

export const BackupPage: React.FC = () => {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const toast = useToast();
  const dlg = useDialogs(t);
  const [legacyDir, setLegacyDir] = useTourState('', '');
  const [importing, setImporting] = useState(false);
  const [overwriteFiles, setOverwriteFiles] = useState(false);
  const [overwriteData, setOverwriteData] = useState(false);
  const [targetAdapter, setTargetAdapter] = useState('__shared__');
  const [importAdapters, setImportAdapters] = useState<{ id: string; name: string; type: string }[]>([]);
  const [importReport, setImportReport] = useState<Record<string, unknown> | null>(null);
  const [sessionMappings, setSessionMappings] = useState<Record<string, string>>({});
  const migrationView = useMemo(() => importReport ? readMigrationView(importReport) : null, [importReport]);
  const visibleMigrationDetails = migrationView?.details.filter(item => item.status !== 'ignored') ?? [];
  const [importResult, setImportResult] = useTourState<string>('', '');
  const [referenceReport, setReferenceReport] = useState<ReplyReferenceReport | null>(null);
  const [textReport, setTextReport] = useState<TextReport | null>(null);
  const [upgradeReport, setUpgradeReport] = useState<TextReport | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [archives, setArchives] = useTourState<StoredBackup[]>([], tourSamples.archives);
  const [selection, setSelection] = useTourState<BackupSelection>(fullSelection, fullSelection);
  const [autoConfig, setAutoConfig] = useTourState<AutoBackupConfig>({ enabled: true, schedule: 'interval', intervalHours: 24, dailyTime: '04:00', keepDays: 7, selection: autoSelectionDefaults, lastAutoAt: 0 }, { enabled: true, schedule: 'daily', intervalHours: 24, dailyTime: '04:00', keepDays: 7, selection: autoSelectionDefaults, lastAutoAt: tourSamples.archives[0].createdAt });
  const [savingAuto, setSavingAuto] = useState(false);
  const restoreFileRef = useRef<HTMLInputElement>(null);
  const archiveInput = useRef<HTMLInputElement>(null);
  const archiveKind = useRef<LegacyArchive['kind']>('dice');
  const sessionArchive = useRef<LegacyArchive | undefined>(undefined);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  useEffect(() => {
    sessionArchive.current = undefined;
    setSessionMappings({}); setImportReport(null); setImportResult(''); setTextReport(null); setReferenceReport(null);
  }, [legacyDir, targetAdapter]);

  const loadBackupState = useCallback(async () => {
    try {
      const [listRes, configRes] = await Promise.all([fetch('/api/backup/list'), fetch('/api/backup/config')]);
      const list = await listRes.json(); const config = await configRes.json();
      if (list.code === 0) setArchives(list.data ?? []);
      if (config.code === 0) setAutoConfig({ ...config.data, selection: normalizeSelection(config.data?.selection) });
    } catch { /* 页面首次加载失败时保留可用的手动备份入口 */ }
  }, []);
  useEffect(() => { void loadBackupState(); }, [loadBackupState]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/adapters', { signal: controller.signal }).then(r => r.json()).then(result => {
      if (controller.signal.aborted || result.code !== 0 || !Array.isArray(result.data)) return;
      setImportAdapters(result.data.filter((item: { type?: string }) => item.type === 'onebot_v11' || item.type === 'milky')
        .map((item: { id: string; name: string; type: string }) => ({ id: String(item.id), name: item.name, type: item.type })));
    }).catch(() => { /* Keep the explicit shared-compatibility option available. */ });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/legacy/texts/upgrade-report', { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const result = await response.json();
      if (!controller.signal.aborted && result.code === 0) setUpgradeReport(readLegacyTextReport(result.data));
    }).catch(() => { /* Older backends do not have the historical report. */ });
    return () => controller.abort();
  }, []);

  const saveBlob = (blob: Blob, name: string) => {
    void saveDownload(blob, name);
  };

  const runImport = async (archive?: LegacyArchive, applying = false) => {
    if (importing || (!archive && !legacyDir.trim())) return;
    if (archive && !applying) {
      const { file, kind } = archive;
      if (!file.size || file.size > 2 ** 31 || !/\.zip$/i.test(file.name)) {
        toast({ title: t('legacy_import.archive_invalid'), variant: 'destructive' }); return;
      }
      if (!(await dlg.confirm({ title: t('legacy_import.archive_' + kind),
        description: t('legacy_import.archive_confirm', { name: file.name }), confirmText: t('backup.legacy_import') }))) return;
    }
    if (overwriteData && !(await dlg.confirm({ title: t('legacy_import.confirm_title'),
      description: t('legacy_import.confirm_desc'), destructive: true, confirmText: t('common.ok') }))) return;
    setImporting(true); setImportResult(''); setImportReport(null); setReferenceReport(null); setTextReport(null);
    if (!applying) setSessionMappings({});
    try {
      if (archive) setUploadProgress(0);
      const source = archive
        ? { archive_type: archive.kind, upload_id: await uploadLegacyArchive(archive.file, setUploadProgress, t('legacy_import.archive_update')) }
        : { dir: legacyDir.trim() };
      setUploadProgress(null);
      const r = await fetch('/api/legacy/import', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...source, overwrite: overwriteFiles, overwrite_data: overwriteData,
          target_adapter_id: targetAdapter === '__shared__' ? '' : targetAdapter,
          session_mappings: applying ? sessionMappings : {} }) });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      const d = j.data;
      setImportReport(d);
      const view = readMigrationView(d);
      sessionArchive.current = view.sessionConfirmations.length ? archive : undefined;
      setReferenceReport(d.replyReferences ?? null);
      setTextReport(readLegacyTextReport(d.customTextDetails));
      const importedFiles = (value: unknown) => typeof value === 'number'
        ? value
        : (value && typeof value === 'object' && 'success' in value
          ? Number((value as { success?: unknown }).success ?? 0)
          : 0);
      setImportResult(t('backup.legacy_result', { cards: d.cards, users: d.profiles, black: d.blacklist, replies: d.replies, help: d.help, msgs: d.msgs, masters: d.masters, censor: d.censorWords ?? 0 })
        + '\n' + (d.source === 'seal'
          ? t('backup.seal_result2', { plugins: importedFiles(d.plugins), images: importedFiles(d.images), rules: importedFiles(d.rules), decks: importedFiles(d.decks),
            variables: d.variables ?? 0, shortcuts: d.shortcuts ?? 0, groups: d.chatGroups ?? 0, settings: d.chatSettings ?? 0 })
          : t('backup.legacy_result2', { mods: importedFiles(d.mods), decks: importedFiles(d.decks), groups: d.chatGroups ?? 0, settings: d.chatSettings ?? 0 })));
      toast({ title: t('legacy_import.' + view.status), variant: view.status === 'failed' ? 'destructive' : undefined });
      await loadBackupState();
    } catch (e) { setImportResult(''); toast({ title: t('backup.legacy_fail'), description: String(e), variant: 'destructive' }); }
    finally { setImporting(false); setUploadProgress(null); }
  };

  const createStoredBackup = async () => {
    setBackingUp(true);
    try {
      const r = await fetch('/api/backup/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selection }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      toast({ title: t('backup.ui_saved_to_server'), description: j.data?.name }); await loadBackupState();
    } catch (e) {
      toast({ title: t('backup.backup_fail'), description: String(e), variant: 'destructive' });
    } finally { setBackingUp(false); }
  };

  const downloadStored = async (name: string, automatic: boolean) => {
    const href = `/api/backup/download?name=${encodeURIComponent(name)}&automatic=${automatic ? '1' : '0'}`;
    try {
      if (downloadHttpFile(href, name)) return;
      const r = await fetch(href);
      if (!r.ok) throw new Error(await r.text());
      await saveDownload(await r.blob(), name);
    } catch (e) { toast({ title: t('backup.backup_fail'), description: String(e), variant: 'destructive' }); }
  };

  const deleteStored = async (name: string, automatic: boolean) => {
    if (!(await dlg.confirm({ title: t('common.confirm_delete'), description: t('backup.ui_delete_confirm', { name }), destructive: true, confirmText: t('common.delete') }))) return;
    try {
      const r = await fetch(`/api/backup/${encodeURIComponent(name)}?automatic=${automatic ? '1' : '0'}`, { method: 'DELETE' }); const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      await loadBackupState();
    } catch (e) { toast({ title: t('backup.ui_delete_failed'), description: String(e), variant: 'destructive' }); }
  };

  const restoreStored = async (name: string, automatic: boolean) => {
    if (!(await dlg.confirm({ title: t('backup.backup_restore_title'), description: `${t('backup.ui_restore_stored_confirm', { name })}\n${t('mcp.restore_backup_hint')}`, confirmText: t('common.ok') }))) return;
    setRestoring(true);
    try {
      const r = await fetch('/api/backup/restore-stored', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, automatic }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      toast({ title: t('backup.ui_restore_staged'), description: t('backup.ui_restore_staged_desc') });
    } catch (e) { toast({ title: t('backup.ui_restore_stage_failed'), description: String(e), variant: 'destructive' }); }
    finally { setRestoring(false); }
  };

  const saveAutoConfig = async () => {
    setSavingAuto(true);
    try {
      const r = await fetch('/api/backup/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(autoConfig) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      toast({ title: t('backup.ui_auto_saved') }); await loadBackupState();
    } catch (e) { toast({ title: t('backup.ui_auto_save_failed'), description: String(e), variant: 'destructive' }); }
    finally { setSavingAuto(false); }
  };

  const stageRestore = async (file?: File) => {
    if (!file) return;
    if (!(await dlg.confirm({ title: t('backup.backup_restore_title'), description: `${t('backup.restore_confirm')}\n${t('mcp.restore_backup_hint')}`, confirmText: t('common.ok') }))) return;
    setRestoring(true);
    try {
      const r = await fetch('/api/backup/restore', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      toast({ title: t('backup.restore_staged'), description: t('backup.restore_staged_desc') });
    } catch (e) {
      toast({ title: t('backup.backup_fail'), description: String(e), variant: 'destructive' });
    } finally {
      setRestoring(false);
      if (restoreFileRef.current) restoreFileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {dlg.node}
      <PageHeader icon={Archive} title={t('backup.title')} description={t('backup.subtitle')} help={t('page_help.backup')} />

      {/* 导入旧版数据 */}
      <Card data-tour="backup-legacy">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Database className="h-4 w-4" />{t('backup.legacy_title')}
            <FeatureHelp title={t('backup.legacy_title')} description={<><p>{t('backup.legacy_desc')}</p><p>{t('legacy_import.archive_hint')}</p><p>{t('backup.legacy_hint')}</p></>} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <fieldset aria-busy={importing} className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-sm font-medium">{t('legacy_import.target')}
                <FeatureHelp title={t('legacy_import.target')} description={t('legacy_import.target_hint')} />
              </div>
              <Select value={targetAdapter} onValueChange={setTargetAdapter} disabled={importing}>
                <SelectTrigger aria-label={t('legacy_import.target')}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__shared__">{t('legacy_import.shared')}</SelectItem>
                  {importAdapters.map(item => <SelectItem key={item.id} value={item.id}>{item.name} · {item.type}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
              <label className="flex items-center gap-2"><Switch checked={overwriteFiles} onCheckedChange={setOverwriteFiles} disabled={importing} />{t('legacy_import.files')}</label>
              <label className="flex items-center gap-2"><Switch checked={overwriteData} onCheckedChange={setOverwriteData} disabled={importing} />{t('legacy_import.data')}</label>
              <FeatureHelp title={t('backup.legacy_title')} description={t('legacy_import.options_hint')} />
            </div>
          </fieldset>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input placeholder="C:\…\DiceData  /  C:\…\sealdice\data" disabled={importing} value={legacyDir} onChange={(e) => setLegacyDir(e.target.value)} />
            <Button onClick={() => void runImport()} disabled={importing || !legacyDir.trim()}>
              {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Database className="mr-2 h-4 w-4" />}{t('backup.legacy_import')}
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(['dice', 'seal'] as const).map(kind => (
              <Button key={kind} variant="outline" disabled={importing} onClick={() => {
                archiveKind.current = kind;
                archiveInput.current?.click();
              }}>
                <Upload className="mr-2 h-4 w-4" />{t('legacy_import.archive_' + kind)}
              </Button>
            ))}
            <input ref={archiveInput} type="file" accept=".zip,application/zip" hidden onChange={e => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file) void runImport({ file, kind: archiveKind.current });
            }} />
          </div>
          <p className="text-xs text-muted-foreground" role="status">{uploadProgress === null
            ? t('legacy_import.archive_hint') : t('legacy_import.archive_progress', { percent: uploadProgress })}</p>
          {importResult && <p className={'text-sm whitespace-pre-wrap ' + (migrationView?.status === 'complete'
            ? 'text-green-600 dark:text-green-400' : migrationView?.status === 'failed' ? 'text-destructive' : 'text-amber-600 dark:text-amber-400')}>{importResult}</p>}
          {migrationView && <div className="space-y-2 rounded-md border p-3 text-sm">
            <p className="font-medium">{t('legacy_import.' + migrationView.status)}</p>
            <p>{t('legacy_import.sessions', { sessions: migrationView.sessions, logs: migrationView.logs, messages: migrationView.messages })}</p>
            {migrationView.backupPath && <p className="break-all text-xs text-muted-foreground">{t('legacy_import.backup', { path: migrationView.backupPath })}</p>}
            {migrationView.reportPath && <p className="break-all text-xs text-muted-foreground">{t('legacy_import.stored', { path: migrationView.reportPath })}</p>}
            {migrationView.reloadRequired && <p className="text-amber-600 dark:text-amber-400">{t('legacy_import.reload')}</p>}
            <Button size="sm" variant="outline" onClick={() => saveBlob(new Blob([JSON.stringify(importReport, null, 2)],
              { type: 'application/json' }), 'legacy-import-report.json')}><Download className="mr-2 h-4 w-4" />{t('legacy_import.download')}</Button>
            {migrationView.sessionConfirmations.length > 0 && <div className="space-y-3 rounded-md border border-amber-300 p-3">
              <div className="flex items-center gap-2 font-medium">{t('legacy_import.confirm_sessions')}
                <FeatureHelp title={t('legacy_import.confirm_sessions')} description={t('legacy_import.confirm_session_hint')} />
              </div>
              {migrationView.sessionConfirmations.map(item => <label key={item.key} className="block space-y-1">
                <span className="block break-words">{item.name} · {item.file}</span>
                <Select disabled={importing} value={sessionMappings[item.key] || '__skip__'} onValueChange={value => setSessionMappings(current => {
                  const next = { ...current }; if (value === '__skip__') delete next[item.key]; else next[item.key] = value; return next;
                })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__skip__">{t('legacy_import.session_choice_skip')}</SelectItem>
                    {item.candidates.map(candidate => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.code}</SelectItem>)}
                    <SelectItem value="__new__">{t('legacy_import.session_choice_new')}</SelectItem>
                  </SelectContent>
                </Select>
              </label>)}
              <Button size="sm" variant="outline" disabled={importing || !migrationView.sessionConfirmations.some(item => sessionMappings[item.key])}
                onClick={async () => { if (await dlg.confirm({ title: t('legacy_import.confirm_sessions'), description: t('legacy_import.confirm_session_hint'), confirmText: t('common.ok') })) await runImport(sessionArchive.current, true); }}>
                {t('legacy_import.apply_session_mappings')}
              </Button>
            </div>}
            {migrationView.details.length > 0 && <details>
              <summary className="cursor-pointer">{t('legacy_import.details')}</summary>
              <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                {visibleMigrationDetails.slice(0, 100).map((item, index) => <li key={index} className="break-words rounded bg-muted/50 p-2">
                  <span className="font-medium">{item.name || item.stage}</span> · {t('legacy_import.' + (item.status === 'failed' ? 'failed_item' : item.status), { defaultValue: item.status })}
                  {item.reason && <p className="mt-1 text-xs text-muted-foreground">{item.reason}</p>}
                </li>)}
              </ul>
              {visibleMigrationDetails.length > 100 && <p className="mt-2 text-xs text-muted-foreground">{t('legacy_import.more', { count: visibleMigrationDetails.length - 100 })}</p>}
            </details>}
          </div>}
          {textReport && <LegacyTextReport report={textReport} onDownload={() => saveBlob(
            new Blob([JSON.stringify(textReport, null, 2)], { type: 'application/json' }), 'legacy-reply-text-import.json')} />}
          {upgradeReport && <LegacyTextReport report={upgradeReport} historical onDownload={() => saveBlob(
            new Blob([JSON.stringify(upgradeReport, null, 2)], { type: 'application/json' }), 'legacy-reply-text-upgrade.json')} />}
          {referenceReport && <div className="space-y-2 rounded-md border p-3 text-sm">
            <p>{t('backup.reply_reference_summary', referenceReport)}</p>
            {(referenceReport.ambiguous > 0 || referenceReport.unresolved > 0) &&
              <p className="text-amber-600 dark:text-amber-400">{t('backup.reply_reference_warning')}</p>}
            <Button size="sm" variant="outline" onClick={() => saveBlob(
              new Blob([JSON.stringify(referenceReport, null, 2)], { type: 'application/json' }), 'reply-reference-migration.json')}>
              <Download className="mr-2 h-4 w-4" />{t('backup.reply_reference_download')}
            </Button>
            {referenceReport.details.length > 0 && <details>
              <summary className="cursor-pointer">{t('backup.reply_reference_details')}</summary>
              <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                {referenceReport.details.map((item, index) => <li key={index} className="break-words rounded bg-muted/50 p-2">
                  <span className="font-medium">{item.rule}</span> · {item.field} · {t('backup.reply_reference_' + item.status)}
                  <div className="font-mono text-xs">{item.reference}{item.target && ' → ' + item.target}</div>
                  {item.status !== 'converted' && <p className="text-xs text-muted-foreground">{t('backup.reply_reference_reason_' + item.reason)}</p>}
                </li>)}
              </ul>
            </details>}
          </div>}
        </CardContent>
      </Card>

      <Card data-tour="backup-manual">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Archive className="h-4 w-4" />{t('backup.backup_restore_title')}
            <FeatureHelp title={t('backup.backup_restore_title')} description={<><p>{t('backup.backup_restore_desc')}</p><p>{t('feature_help.backup_selection_desc')}</p></>} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={createStoredBackup} disabled={backingUp}>
              {backingUp ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}{t('backup.ui_backup_now')}
            </Button>
            <Button variant="outline" onClick={() => restoreFileRef.current?.click()} disabled={restoring}>
              {restoring ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}{t('common.upload')}
            </Button>
            <input ref={restoreFileRef} className="hidden" type="file" accept=".zip,application/zip" onChange={(e) => void stageRestore(e.target.files?.[0])} />
          </div>
          <SelectionOptions openopqAvailable={autoConfig.openopqAvailable} value={selection} onChange={setSelection} />
          <p className="text-xs text-muted-foreground">{t('feature_help.backup_selection_note')}</p>
          <p className="text-xs text-amber-600 dark:text-amber-400">{t('backup.restore_warning')}</p>
        </CardContent>
      </Card>

      <Card data-tour="backup-auto">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Clock3 className="h-4 w-4" />{t('feature_help.backup_auto')}
            <FeatureHelp title={t('feature_help.backup_auto')} description={<><p>{t('feature_help.backup_auto_desc')}</p><p>{t('feature_help.backup_auto_selection')}</p></>} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoConfig.enabled} onChange={(e) => setAutoConfig({ ...autoConfig, enabled: e.target.checked })} />{t('backup.ui_auto_enable')}</label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-sm">{t('backup.ui_schedule')}
              <Select value={autoConfig.schedule} onValueChange={(value) => setAutoConfig({ ...autoConfig, schedule: value as 'interval' | 'daily' })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="interval">{t('backup.ui_schedule_interval')}</SelectItem><SelectItem value="daily">{t('backup.ui_schedule_daily')}</SelectItem></SelectContent>
              </Select>
            </label>
            {autoConfig.schedule === 'interval' ? <label className="space-y-1 text-sm">{t('backup.ui_interval_hours')}<Input type="number" min={1} max={720} value={autoConfig.intervalHours} onChange={(e) => setAutoConfig({ ...autoConfig, intervalHours: Number(e.target.value) })} /></label>
              : <label className="space-y-1 text-sm">{t('backup.ui_daily_time')}<TimePicker label={t('backup.ui_daily_time')} value={autoConfig.dailyTime} onValueChange={(value) => setAutoConfig({ ...autoConfig, dailyTime: value })} /></label>}
            <label className="space-y-1 text-sm">{t('backup.ui_keep_days')}<Input type="number" min={1} max={3650} value={autoConfig.keepDays} onChange={(e) => setAutoConfig({ ...autoConfig, keepDays: Number(e.target.value) })} /></label>
          </div>
          <SelectionOptions openopqAvailable={autoConfig.openopqAvailable} value={autoConfig.selection}
            onChange={(next) => setAutoConfig({ ...autoConfig, selection: next })} />
          <p className="text-xs text-muted-foreground">{t('feature_help.backup_retention_note')}</p>
          <Button variant="outline" onClick={() => void saveAutoConfig()} disabled={savingAuto}>{savingAuto ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{t('backup.ui_auto_save')}</Button>
        </CardContent>
      </Card>

      <Card className="rt-section" data-tour="backup-archives">
        <CardHeader className="rt-section-header"><CardTitle className="text-base flex items-center gap-1.5">{t('feature_help.backup_archives')}
          <FeatureHelp title={t('feature_help.backup_archives')} description={<p>{t('feature_help.backup_archives_desc')}</p>} />
        </CardTitle></CardHeader>
        <CardContent className="rt-section-content p-0">
          {archives.length === 0 ? <p className="px-6 py-8 text-center text-sm text-muted-foreground">{t('backup.ui_no_archives')}</p> : <div className="overflow-x-auto"><table className="rt rt-record w-full text-sm"><thead className="border-y bg-muted/50 text-muted-foreground"><tr><th className="p-3 text-left">{t('backup.ui_col_file')}</th><th className="p-3 text-left">{t('backup.ui_col_source')}</th><th className="p-3 text-left">{t('common.size')}</th><th className="p-3 text-left">{t('common.created_at')}</th><th className="p-3 text-right">{t('common.actions')}</th></tr></thead><tbody>{archives.map((item) => <tr key={`${item.automatic}-${item.name}`} className="border-b last:border-0"><td data-label={t('backup.ui_col_file')} className="rt-title p-3 font-mono text-xs break-all">{item.name}</td><td data-label={t('backup.ui_col_source')} className="p-3">{item.automatic ? t('backup.ui_source_auto') : t('backup.ui_source_manual')}</td><td data-label={t('common.size')} className="p-3">{formatSize(item.size)}</td><td data-label={t('common.created_at')} className="rt-body p-3 whitespace-nowrap">{coreTime(item.createdAt)}</td><td data-label={t('common.actions')} className="rt-footer p-3 text-right whitespace-nowrap"><Button size="sm" variant="ghost" disabled={restoring} onClick={() => void restoreStored(item.name, item.automatic)}><RotateCcw className="mr-1 h-4 w-4" />{t('backup.ui_restore')}</Button><Button size="sm" variant="ghost" onClick={() => void downloadStored(item.name, item.automatic)}><Download className="mr-1 h-4 w-4" />{t('backup.ui_download')}</Button><Button size="icon" variant="ghost" aria-label={t('backup.ui_delete_aria', { name: item.name })} className="text-destructive" onClick={() => void deleteStored(item.name, item.automatic)}><Trash2 className="h-4 w-4" /></Button></td></tr>)}</tbody></table></div>}
        </CardContent>
      </Card>
    </div>
  );
};

export default BackupPage;
