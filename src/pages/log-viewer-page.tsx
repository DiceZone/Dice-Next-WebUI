import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Download, Eraser, FileUp, Pause, Play, RefreshCw, ScrollText, SlidersHorizontal, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LogCharacters } from '@/components/log-viewer/log-characters';
import { LogOptions, useRenderOptions } from '@/components/log-viewer/log-options';
import { ChatView, type MessageDraft, PreviewView } from '@/components/log-viewer/log-views';
import { useImageKeys, useLogDocument } from '@/components/log-viewer/use-log-document';
import type { VirtualRowsHandle } from '@/components/log-viewer/virtual-rows';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { ResponsiveActions } from '@/components/ui/responsive-actions';
import { LoadingState } from '@/components/ui/state';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useDialogs } from '@/hooks/use-dialogs';
import { useToast } from '@/hooks/use-toast';
import { saveDownload } from '@/lib/app-bridge';
import { useCoreOffset } from '@/lib/core-time';
import { characterKey, EMPTY_DOCUMENT, visibleRows, withItems } from '@/lib/log-render/model';
import { portableText, textFileName } from '@/lib/log-render/text';

type View = 'preview' | 'chat' | 'edit';
const MAX_FILE = 30 * 1024 * 1024;

/** 日志预览：地址里的 id 是一份日志，session 是跨群团务的团号；都没有时可以导入文件。 */
export function LogViewerPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const dialogs = useDialogs(t);
  const [endpoint] = useState(() => {
    const query = new URLSearchParams(window.location.hash.split('?')[1] || '');
    const id = query.get('id'), session = query.get('session');
    return id ? `/logs/${encodeURIComponent(id)}/items` : session ? `/game-sessions/${encodeURIComponent(session)}/items` : '';
  });
  const offsetMinutes = useCoreOffset();
  const log = useLogDocument(endpoint, offsetMinutes);
  const { doc, meta, status, live, paused, arrivals, update, editText, normalize } = log;
  const [options, setOption] = useRenderOptions();
  const [view, setView] = useState<View>('preview');
  const [follow, setFollow] = useState(true);
  const [draft, setDraft] = useState<MessageDraft | null>(null);
  const [panel, setPanel] = useState<'characters' | 'options' | null>(null);
  const list = useRef<VirtualRowsHandle>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const imageKeys = useImageKeys(doc.items);

  const rows = useMemo(() => visibleRows(doc, options), [doc, options]);
  const colors = useMemo(() => new Map(doc.characters.map((who) => [characterKey(who), who.color])), [doc.characters]);
  const colorOf = useCallback((who: string) => colors.get(who) ?? '#4b5563', [colors]);

  const toEnd = useCallback(() => {
    list.current?.scrollToEnd();
    if (editor.current) editor.current.scrollTop = editor.current.scrollHeight;
  }, []);
  useEffect(() => { if (arrivals && live && follow) toEnd(); }, [arrivals, live, follow, toEnd]);

  const name = meta?.name || t('log_viewer.title');
  const importFile = async (file: File) => {
    if (file.size > MAX_FILE) return toast({ title: t('log_viewer.file_too_large'), variant: 'destructive' });
    if (!log.importText(await file.text(), file.name.replace(/\.[^.]+$/, ''))) return toast({ title: t('log_viewer.file_unknown'), variant: 'destructive' });
    setDraft(null);
  };
  const clear = async () => {
    if (!await dialogs.confirm({ title: t('log_viewer.clear_title'), description: t('log_viewer.clear_desc'), confirmText: t('log_viewer.clear'), destructive: true })) return;
    setDraft(null);
    update(() => EMPTY_DOCUMENT);
  };
  const reload = async () => {
    if (!await dialogs.confirm({ title: t('log_viewer.reload_title'), description: t('log_viewer.reload_desc'), confirmText: t('log_viewer.reload') })) return;
    setDraft(null);
    void log.load();
  };
  const saveMessage = ({ id, text }: MessageDraft) => {
    update((current) => ({ ...current, items: current.items.map((item) => (item.id === id ? { ...item, message: text } : item)) }));
    setDraft(null);
  };
  const deleteMessage = (id: number) => update((current) => {
    const items = current.items.filter((item) => item.id !== id);
    return withItems(current, items, new Map());
  });
  const changeView = (next: string) => { if (view === 'edit') normalize(); setView(next as View); };

  const state = !endpoint || !meta ? '' : !meta.active ? t('log_viewer.ended') : paused ? t('log_viewer.paused') : t('log_viewer.live');
  const viewProps = { rows, options, offsetMinutes, colorOf, imageKeys };
  return <div className="space-y-6">
    <LogCharacters log={log} dialogs={dialogs} open={panel === 'characters'} onOpenChange={(open) => setPanel(open ? 'characters' : null)} />
    <LogOptions options={options} onChange={setOption} open={panel === 'options'} onOpenChange={(open) => setPanel(open ? 'options' : null)} />
    {dialogs.node}
    <PageHeader icon={ScrollText} title={name} helpTitle={t('log_viewer.title')} help={t('page_help.log_viewer')}
      description={[meta?.groupName, state, t('log_viewer.count', { count: doc.items.length })].filter(Boolean).join(' · ')}
      actions={<div className="flex flex-wrap items-center gap-2" data-tour="log-viewer-actions">
        <Button type="button" variant="outline" onClick={() => { window.location.hash = '#/logs'; }}><ArrowLeft className="mr-2 h-4 w-4" />{t('common.back')}</Button>
        {live && <Button type="button" variant="outline" onClick={() => log.setPaused(!paused)}>
          {paused ? <Play className="mr-2 h-4 w-4" /> : <Pause className="mr-2 h-4 w-4" />}{t(paused ? 'log_viewer.resume' : 'log_viewer.pause')}</Button>}
        <ResponsiveActions actions={[
          { id: 'import', label: t('log_viewer.import'), icon: FileUp, onAction: () => picker.current?.click() },
          { id: 'export', label: t('log_viewer.export_text'), icon: Download, disabled: !doc.items.length,
            onAction: () => void saveDownload(new Blob([portableText(log.text)], { type: 'text/plain;charset=utf-8' }), textFileName(name)) },
          ...(endpoint ? [{ id: 'reload', label: t('log_viewer.reload'), icon: RefreshCw, onAction: () => void reload() }] : []),
        ]} />
        <input ref={picker} type="file" accept=".txt,.json,.log,text/plain,application/json" hidden data-testid="log-import-file" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void importFile(file);
        }} />
      </div>} />
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={view} onValueChange={changeView}><TabsList variant="page" responsive={false} data-tour="log-viewer-tabs">
          <TabsTrigger value="preview">{t('common.preview')}</TabsTrigger>
          <TabsTrigger value="chat">{t('log_viewer.view_chat')}</TabsTrigger>
          <TabsTrigger value="edit">{t('common.edit')}</TabsTrigger>
        </TabsList></Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" data-tour="log-viewer-characters" onClick={() => setPanel('characters')}><Users className="h-4 w-4" />{t('log_viewer.characters')}</Button>
          <Button type="button" size="sm" variant="outline" data-tour="log-viewer-options" onClick={() => setPanel('options')}><SlidersHorizontal className="h-4 w-4" />{t('log_viewer.options')}</Button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {live && <div className="flex items-center gap-2"><Label htmlFor="log-follow" className="font-normal">{t('log_viewer.follow')}</Label>
            <Switch id="log-follow" checked={follow} onCheckedChange={setFollow} /></div>}
          {view === 'edit' && <Button type="button" size="sm" variant="outline" disabled={!log.text} onClick={() => void clear()}><Eraser className="h-4 w-4" />{t('log_viewer.clear')}</Button>}
          <Button type="button" size="sm" variant="outline" disabled={!doc.items.length} onClick={toEnd}><ArrowDown className="h-4 w-4" />{t('log_viewer.to_end')}</Button>
        </div>
      </div>
      <Card className="h-[70dvh] min-h-80 resize-y overflow-hidden" data-tour="log-viewer-content">
        {status === 'loading' ? <LoadingState />
          : status === 'error' ? <div className="space-y-3 p-6 text-sm"><p>{t('log_viewer.load_fail')}</p><Button type="button" size="sm" variant="outline" onClick={() => void log.load()}>{t('common.retry')}</Button></div>
            : view === 'edit' ? <Textarea ref={editor} value={log.text} spellCheck={false} aria-label={t('log_viewer.editor')} placeholder={t('log_viewer.editor_ph')}
              className="h-full resize-none rounded-none border-0 bg-transparent p-4 font-mono leading-relaxed focus-visible:ring-inset focus-visible:ring-offset-0"
              onChange={(event) => { setDraft(null); editText(event.target.value); }} />
              : !rows.length ? <p className="p-6 text-sm text-muted-foreground">{t(doc.items.length ? 'log_viewer.all_hidden' : 'log_viewer.empty')}</p>
                : view === 'chat' ? <ChatView ref={list} {...viewProps} draft={draft} onDraft={setDraft} onSave={saveMessage} onDelete={deleteMessage} />
                  : <PreviewView ref={list} {...viewProps} />}
      </Card>
      <p className="text-xs text-muted-foreground">{t('log_viewer.local_note')}</p>
    </div>
  </div>;
}
