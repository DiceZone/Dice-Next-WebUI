import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, Trash2, RefreshCw, Loader2, FileJson, Pencil, FolderKanban, Search, Download, Layers3, ArrowUpRight, X, BookOpen, CopyPlus } from 'lucide-react';
import { useTourActive, useTourState } from '@/components/onboarding/tour-data';
import { tourSamples } from '@/lib/tour-samples';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/state';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DeckEditor } from '@/components/deck-editor';
import { useToast } from '@/hooks/use-toast';
import { useDialogs } from '@/hooks/use-dialogs';
import { DECK_METADATA, convertedByServer, deckFileKey, isReadonlyDeck, parseDeckDocument, canCopyDeckGroup, deckCopyFilename, type DeckFileIdentity } from '@/lib/deck-document';
import { sendDeckPackage, fetchDeckPackage } from '@/lib/deck-package';
import { downloadHttpFile, saveDownload } from '@/lib/app-bridge';
import { ApiError } from '@/lib/api-client';

interface DeckFile extends DeckFileIdentity { id: number; title: string; author?: string | null; version?: string | null; date?: string | null; description?: string | null; entries: string[]; hidden_entries?: string[] }
interface FileContent extends DeckFileIdentity { content: string }
interface PendingImport extends FileContent { packageFile?: File; packageFiles?: string[]; images?: number; warnings?: string[]; }

async function deckRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/decks${path}`, options);
  const result = await response.json();
  if (!response.ok || result.code !== 0) throw new Error(result.message || `HTTP ${response.status}`);
  return result.data as T;
}

const sampleContent = JSON.stringify({ 森林奇遇: ['一只白鹿停在林间，似乎在等你跟上。', '古老的树洞中藏着一封未寄出的信。'], 酒馆传闻: ['北方的钟楼昨夜响了十三次。'], 旅途天气: ['晴朗，微风。'] });

export const DecksPage: React.FC = () => {
  const { t } = useTranslation();
  const touring = useTourActive();
  const toast = useToast();
  const dlg = useDialogs(t);
  const fileInput = useRef<HTMLInputElement>(null);
  const copying = useRef(false);
  const [files, setFiles] = useTourState<DeckFile[]>([], tourSamples.decks);
  const [loading, setLoading] = useTourState(true, false);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useTourState('library', 'library');
  const [search, setSearch] = useTourState('', '');
  const [selected, setSelected] = useTourState('', deckFileKey(tourSamples.decks[0]));
  const [group, setGroup] = useTourState('', '森林奇遇');
  const [content, setContent] = useTourState<FileContent | null>(null, { filename: tourSamples.decks[0].filename, content: sampleContent });
  const [readError, setReadError] = useTourState('', '');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<DeckFile | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [entryPage, setEntryPage] = useState(1);
  const query = search.trim().toLocaleLowerCase();
  const matching = files.filter((file) => [file.title, file.filename, file.author, ...file.entries, ...(file.hidden_entries ?? [])].some((value) => value?.toLocaleLowerCase().includes(query)));
  const current = matching.find((file) => deckFileKey(file) === selected) ?? matching[0];
  const filename = current?.filename;
  const source = current?.source ?? (current?.readonly ? 'builtin' : undefined);
  const currentKey = current ? deckFileKey(current) : undefined;
  const currentContent = content && deckFileKey(content) === currentKey ? content.content : undefined;
  const readOnly = !!current && (isReadonlyDeck(current) || (!!content && deckFileKey(content) === currentKey && isReadonlyDeck(content)));
  const document = React.useMemo(() => {
    try { return currentContent === undefined ? null : parseDeckDocument(currentContent); }
    catch { return null; }
  }, [currentContent]);
  const groups = document ? Object.keys(document).filter((key) => !DECK_METADATA.has(key) && Array.isArray(document[key])) : current?.entries ?? [];
  const activeGroup = groups.includes(group) ? group : groups[0];
  const entries = activeGroup && Array.isArray(document?.[activeGroup]) ? document[activeGroup] as unknown[] : [];
  const pages = Math.max(1, Math.ceil(entries.length / 30));
  const page = Math.min(entryPage, pages);
  const stats = [
    { icon: FileJson, label: 'ui_refresh.files', count: files.length },
    { icon: Layers3, label: 'ui_refresh.groups', count: files.reduce((sum, file) => sum + file.entries.length, 0) },
    { icon: BookOpen, label: 'ui_refresh.hidden', count: files.reduce((sum, file) => sum + (file.hidden_entries?.filter((key) => !DECK_METADATA.has(key)).length ?? 0), 0) },
  ];

  const notifyError = useCallback((error: unknown, title: string) => toast({ title, description: error instanceof Error ? error.message : undefined, variant: 'destructive' }), [toast]);
  const fetchDecks = useCallback(async () => {
    setLoadError(false);
    try { setFiles((await deckRequest<DeckFile[]>('')).filter((file) => file.filename)); }
    catch (error) { setLoadError(true); notifyError(error, t('common.load_fail')); }
    finally { setLoading(false); }
  }, [notifyError, t, setFiles, setLoading]);
  useEffect(() => { if (!touring) void fetchDecks(); }, [fetchDecks, touring]);
  useEffect(() => {
    if (!filename || touring) return;
    const controller = new AbortController();
    setContent(null); setReadError(''); setEntryPage(1);
    void deckRequest<{ content: string; readonly?: boolean }>(`/file?name=${encodeURIComponent(filename)}${source ? `&source=${source}` : ''}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setContent({ filename, source, content: data.content, readonly: data.readonly }); })
      .catch((error) => { if (!controller.signal.aborted) setReadError(error instanceof Error ? error.message : String(error)); });
    return () => controller.abort();
  }, [filename, source, revision, setContent, setReadError, touring]);

  const reload = async () => {
    setLoading(true);
    try { const data = await deckRequest<{ total_decks: number }>('/reload', { method: 'POST' }); toast({ title: t('decks.reloaded', { n: data.total_decks }) }); setRevision((n) => n + 1); }
    catch (error) { notifyError(error, t('common.load_fail')); }
    await fetchDecks();
  };
  const prepareImport = async (fileList: FileList | null) => {
    setPending(null);
    if (!fileList?.length) return;
    const file = fileList[0];
    if (fileList.length !== 1 || !/\.(jsonc?|ya?ml|toml|deck)$/i.test(file.name)) { toast({ title: t('resource_transfer.deckTypes'), variant: 'destructive' }); return; }
    if (file.size > 128 * 1024 * 1024) { toast({ title: t('resource_transfer.archiveLimit'), variant: 'destructive' }); return; }
    setBusy(true);
    try {
      if (file.name.toLowerCase().endsWith('.deck')) {
        const info = await sendDeckPackage(file, { inspect: true });
        setPending({ filename: file.name, content: '', packageFile: file, packageFiles: info.files, images: info.images, warnings: info.warnings }); setTab('transfer'); return;
      }
      const value = await file.text();
      if (!convertedByServer(file.name, value)) parseDeckDocument(value, true);
      setPending({ filename: file.name, content: value }); setTab('transfer');
    } catch (error) { toast({ title: t('ui_refresh.invalid_json'), description: (error as Error).message === 'invalid_deck' ? t('ui_refresh.invalid_deck') : (error as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  };
  const importFile = async () => {
    if (!pending || busy) return;
    const names = pending.packageFiles ?? [pending.filename.replace(/\.(jsonc|ya?ml|toml)$/i, '.json')];
    let overwrite = files.some((file) => !isReadonlyDeck(file) && names.includes(file.filename));
    if (overwrite && !(await dlg.confirm({ title: t('ui_refresh.overwrite'), description: t('ui_refresh.overwrite_hint', { name: names.join(', ') }), destructive: true }))) return;
    setBusy(true);
    try {
      if (pending.packageFile) {
        try { await sendDeckPackage(pending.packageFile, { overwrite }); }
        catch (error) {
          if (overwrite || !(error instanceof ApiError) || error.code !== 409 || !await dlg.confirm({ title: t('image_resources.overwriteTitle'), description: error.responseMessage, destructive: true })) throw error;
          overwrite = true; await sendDeckPackage(pending.packageFile, { overwrite });
        }
      } else await deckRequest('/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: pending.filename, content: pending.content }) });
      try {
        await deckRequest('/reload', { method: 'POST' });
        toast({ title: t('decks.uploaded', { name: pending.filename }) });
      } catch { toast({ title: t('ui_refresh.reload_failed'), variant: 'destructive' }); }
      setSelected(deckFileKey({ filename: names[0] })); setSearch(''); setPending(null); setRevision((n) => n + 1); setTab('library'); await fetchDecks();
    } catch (error) { notifyError(error, t('common.upload_fail')); }
    finally { setBusy(false); }
  };
  const download = async () => {
    if (!current || currentContent === undefined || busy) return;
    setBusy(true);
    try {
      const href = `/api/decks/export?${new URLSearchParams({ name: current.filename, ...(source ? { source } : {}) })}`;
      if (downloadHttpFile(href, current.filename)) return;
      const result = await fetchDeckPackage(current.filename, source);
      await saveDownload(result.blob, result.name);
    } catch (error) { notifyError(error, t('common.operation_fail')); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!current || readOnly || busy || !(await dlg.confirm({ title: t('common.confirm_delete'), description: t('decks.confirm_delete', { title: current.title, filename: current.filename, count: current.entries.length }), destructive: true, confirmText: t('common.delete') }))) return;
    setBusy(true);
    try { await deckRequest(`/file/${encodeURIComponent(current.filename)}`, { method: 'DELETE' }); toast({ title: t('common.delete_success') }); await fetchDecks(); }
    catch (error) { notifyError(error, t('common.delete_fail')); }
    finally { setBusy(false); }
  };

  const copyGroup = async () => {
    if (!current || busy || copying.current || touring || !canCopyDeckGroup({ ...current, readonly: readOnly }, activeGroup, document)) return;
    // Capture the source before opening the dialog; changing selection must not
    // change which built-in group is copied. The backend rejects existing targets.
    const sourceFilename = current.filename;
    const entry = activeGroup;
    copying.current = true;
    setBusy(true);
    try {
      const targetFilename = await dlg.prompt({
        title: t('decks.copy_title', { name: entry }),
        description: t('decks.copy_description'),
        defaultValue: deckCopyFilename(entry),
        confirmText: t('decks.copy_entry'),
      });
      if (targetFilename === null) return;
      const data = await deckRequest<{ filename: string; entry: string }>('/copy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: sourceFilename, entry, targetFilename: targetFilename.trim() }),
      });
      toast({ title: t('decks.copy_success', { name: data.filename }) });
      setSelected(deckFileKey({ filename: data.filename, source: 'user' }));
      setSearch(''); setGroup(entry); setEntryPage(1); setRevision((n) => n + 1);
      await fetchDecks();
    } catch (error) { notifyError(error, t('common.copy_fail')); }
    finally { copying.current = false; setBusy(false); }
  };

  return <div className="mx-auto max-w-7xl space-y-6 pb-6">
    <PageHeader icon={FolderKanban} title={t('decks.title')} description={t('ui_refresh.library_hint')} help={t('page_help.decks')} actions={<div data-tour="decks-actions" className="flex gap-2">
      <Button variant="outline" onClick={() => void reload()} disabled={loading || busy}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{t('common.refresh')}</Button>
      <Button onClick={() => setTab('transfer')}><Upload className="mr-2 h-4 w-4" />{t('decks.upload')}</Button>
    </div>} />
    <div className="grid grid-cols-3 gap-3">
      {stats.map(({ icon: Icon, label, count }) => <Card key={label} className="flex items-center gap-3 p-3 shadow-none sm:p-4"><span className="hidden rounded-lg bg-primary/5 p-2.5 text-primary sm:block"><Icon className="h-5 w-5" /></span><div><p className="text-xs text-muted-foreground">{t(label)}</p><p className="mt-1 text-2xl font-semibold tracking-tight">{count}</p></div></Card>)}
    </div>
    <Tabs value={tab} onValueChange={setTab} className="space-y-4">
      <TabsList variant="page" aria-label={t('decks.title')}><TabsTrigger value="library"><FolderKanban className="h-4 w-4" />{t('ui_refresh.library')}</TabsTrigger><TabsTrigger value="transfer"><Upload className="h-4 w-4" />{t('ui_refresh.transfer')}</TabsTrigger></TabsList>
      <TabsContent value="library" className="space-y-4" data-tour="decks-list">
        <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label={t('ui_refresh.search')} placeholder={t('ui_refresh.search')} value={search} onChange={(event) => { setSearch(event.target.value); setEntryPage(1); }} className="bg-card pl-10 pr-10" />{search && <Button variant="ghost" size="icon" className="absolute right-0 top-0" aria-label={t('ui_refresh.clear')} onClick={() => setSearch('')}><X className="h-4 w-4" /></Button>}</div>
        {loading ? <div role="status"><LoadingState className="py-24" /></div> : loadError ? <Card className="space-y-3 p-10 text-center"><p>{t('common.load_fail')}</p><Button variant="outline" onClick={() => void fetchDecks()}>{t('common.retry')}</Button></Card> : !matching.length ? <Card className="flex flex-col items-center gap-3 px-6 py-20 text-center"><FileJson className="h-10 w-10 text-muted-foreground/40" /><h2 className="font-medium">{t(files.length ? 'ui_refresh.no_match' : 'decks.no_decks')}</h2><p className="text-sm text-muted-foreground">{t('decks.no_decks_hint')}</p><Button variant="outline" onClick={() => files.length ? setSearch('') : setTab('transfer')}>{t(files.length ? 'ui_refresh.clear' : 'ui_refresh.choose_file')}</Button></Card> : <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="overflow-hidden shadow-none">
            <div className="flex justify-between border-b px-4 py-3 text-xs font-medium text-muted-foreground"><span>{t('ui_refresh.all')}</span><span>{matching.length}</span></div>
            <div className="max-h-[260px] overflow-y-auto p-2 lg:max-h-[65vh]" aria-label={t('ui_refresh.files')}>
              {matching.map((file) => <button key={deckFileKey(file)} type="button" aria-pressed={currentKey === deckFileKey(file)} onClick={() => { setSelected(deckFileKey(file)); setGroup(''); setEntryPage(1); }} className={`mb-1 flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${currentKey === deckFileKey(file) ? 'border-primary/20 bg-primary/[0.07]' : 'border-transparent hover:bg-muted/60'}`}>
                <FileJson className={`mt-0.5 h-4 w-4 shrink-0 ${currentKey === deckFileKey(file) ? 'text-primary' : 'text-muted-foreground'}`} /><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{file.title}</p>{isReadonlyDeck(file) && <Badge variant="secondary" className="mt-1">{t('decks.builtin_readonly')}</Badge>}<p className="mt-1 truncate text-xs text-muted-foreground">{file.author || file.filename}</p><p className="mt-2 text-[11px] text-muted-foreground">{t('decks.entries_count', { count: file.entries.length })}{file.version ? ` · v${file.version}` : ''}</p></div>{currentKey === deckFileKey(file) && <ArrowUpRight className="h-4 w-4 shrink-0 text-primary" />}
              </button>)}
            </div>
          </Card>
          {current && <Card className="min-w-0 overflow-hidden shadow-sm">
            <div className="space-y-4 border-b p-5 sm:p-6">
              <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><FileJson className="h-6 w-6" /></div><div className="min-w-0 flex-1"><p className="mb-1 break-all font-mono text-[11px] text-muted-foreground">{current.filename}</p><h2 className="break-words text-xl font-semibold tracking-tight">{current.title}</h2></div></div>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{current.description || t('decks.no_brief')}</p>
              <div className="flex flex-wrap items-center gap-2">{[current.author, current.version && `v${current.version}`, current.date].filter(Boolean).map((value, i) => <Badge key={i} variant="secondary" className="font-normal">{value}</Badge>)}</div>
              {readOnly && <p className="text-sm text-muted-foreground">{t('decks.builtin_readonly_hint')}</p>}
              <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => { if (!readOnly) setEditing(current); }} disabled={readOnly || currentContent === undefined || busy}><Pencil className="mr-2 h-4 w-4" />{t('common.edit')}</Button><Button size="sm" variant="outline" onClick={() => void download()} disabled={currentContent === undefined || busy}><Download className="mr-2 h-4 w-4" />{t('resource_transfer.deckExport')}</Button><Button size="sm" variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => void remove()} disabled={readOnly || currentContent === undefined || busy}><Trash2 className="mr-2 h-4 w-4" />{t('common.delete')}</Button></div>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap gap-2">{groups.map((name) => <button key={name} className={`max-w-full break-words rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeGroup === name ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'} ${name.startsWith('_') ? 'border-dashed' : ''}`} onClick={() => { setGroup(name); setEntryPage(1); }} aria-pressed={activeGroup === name}>{name}</button>)}</div>
              {readError ? <div role="alert" className="rounded-lg border border-destructive/20 p-4 text-sm"><p>{t('ui_refresh.read_error')}</p><p className="mt-2 break-words text-xs text-muted-foreground">{readError}</p><Button size="sm" variant="outline" className="mt-3" onClick={() => setRevision((n) => n + 1)}>{t('common.retry')}</Button></div> : currentContent === undefined ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-muted-foreground" /> : !document ? <p className="text-sm text-destructive">{t('ui_refresh.invalid_json')}</p> : <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="min-w-0 break-words text-sm font-medium">{activeGroup || t('decks.no_entries')} <span className="ml-2 text-xs font-normal text-muted-foreground">{t('ui_refresh.entries', { count: entries.length })}</span></h3>
                  {canCopyDeckGroup({ ...current, readonly: readOnly }, activeGroup, document) && <Button size="sm" variant="outline" disabled={busy || touring} onClick={() => void copyGroup()}><CopyPlus className="mr-2 h-4 w-4" />{t('decks.copy_entry')}</Button>}
                </div>
                <ol className="divide-y rounded-lg border bg-muted/15">{entries.slice((page - 1) * 30, page * 30).map((entry, i) => <li key={i} className="flex gap-3 px-4 py-3"><span className="w-5 shrink-0 pt-0.5 font-mono text-[11px] text-muted-foreground">{(page - 1) * 30 + i + 1}</span><p className="min-w-0 whitespace-pre-wrap break-words text-sm leading-relaxed">{typeof entry === 'string' ? entry : JSON.stringify(entry)}</p></li>)}{!entries.length && <li className="p-8 text-center text-sm text-muted-foreground">{t('ui_refresh.empty_group')}</li>}</ol>
                <PaginationBar total={entries.length} page={page} pageSize={30} onPageChange={setEntryPage} fixedSize compact />
              </>}
            </div>
          </Card>}
        </div>}
      </TabsContent>
      <TabsContent value="transfer" className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="space-y-5 p-5 sm:p-8">
          <h2 className="flex items-center gap-1.5 text-lg font-semibold">{t('ui_refresh.import_title')}<FeatureHelp title={t('ui_refresh.import_title')} description={<p>{t('ui_refresh.import_note')}</p>} /></h2>
          <div className={`flex flex-col items-center gap-4 rounded-xl border-2 border-dashed px-5 py-12 text-center transition-colors ${dragging ? 'border-primary bg-primary/10' : 'border-border bg-muted/20'}`}
            onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) void prepareImport(event.dataTransfer.files); }}>
            <span className="rounded-2xl border bg-card p-4 text-primary shadow-sm"><Upload className="h-7 w-7" /></span><p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{t('resource_transfer.deckHint')}</p><Button variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>{t('ui_refresh.choose_file')}</Button>
            <input ref={fileInput} type="file" accept=".json,.jsonc,.yaml,.yml,.toml,.deck,application/json,application/zip" className="hidden" onChange={(event) => void prepareImport(event.target.files)} />
          </div>
          {pending && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4"><FileJson className="h-5 w-5 text-primary" /><div className="min-w-0 flex-1"><p className="break-all text-sm font-medium">{pending.filename}</p><p className="text-xs text-muted-foreground">{t('ui_refresh.import_ready')} · {pending.packageFile ? t('resource_transfer.deckSummary', { decks: pending.packageFiles?.length || 0, images: pending.images || 0 }) : `${(new Blob([pending.content]).size / 1024).toFixed(1)} KB`}</p>{pending.warnings?.map((warning,index) => <p key={index} className="mt-1 text-xs text-amber-600">{warning}</p>)}</div><Button onClick={() => void importFile()} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('ui_refresh.import_confirm')}</Button><Button size="icon" variant="ghost" aria-label={t('common.cancel')} disabled={busy} onClick={() => setPending(null)}><X className="h-4 w-4" /></Button></div>}
        </Card>
        <Card className="space-y-3 p-6 shadow-none"><Download className="h-5 w-5 text-primary" /><h3 className="flex items-center gap-1.5 font-medium">{t('ui_refresh.export_title')}<FeatureHelp title={t('ui_refresh.export_title')} description={<p>{t('resource_transfer.deckExportHint')}</p>} /></h3><Button variant="outline" size="sm" onClick={() => setTab('library')}>{t('ui_refresh.library')}<ArrowUpRight className="ml-2 h-4 w-4" /></Button></Card>
      </TabsContent>
    </Tabs>
    {editing && !isReadonlyDeck(editing) && content && !isReadonlyDeck(content) && deckFileKey(content) === deckFileKey(editing) && <DeckEditor filename={editing.filename} title={editing.title} initialContent={content.content} initialGroup={activeGroup} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setRevision((n) => n + 1); void fetchDecks(); }} />}
    {dlg.node}
  </div>;
};
export default DecksPage;
