import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Download, ImagePlus, Moon, Play, Redo2, RotateCcw, Save, Sun, SwatchBook, Trash2, Undo2 } from 'lucide-react';
import { HexInput, type FieldContext } from '@/components/skin/skin-fields';
import { SkinPartEditor } from '@/components/skin/skin-part-editor';
import { PREVIEW_WIDTHS, SkinPreview } from '@/components/skin/skin-preview';
import { EditorSelect } from '@/components/adapter/qq-editor-shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { WarningIcon } from '@/components/ui/warning-icon';
import { Card, CardContent } from '@/components/ui/card';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { ResponsiveActions } from '@/components/ui/responsive-actions';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useDialogs } from '@/hooks/use-dialogs';
import { useFormLeaveGuard } from '@/hooks/use-form-leave-guard';
import { useToast } from '@/hooks/use-toast';
import { saveDownload } from '@/lib/app-bridge';
import { compileById, useActiveSkin } from '@/skin/active';
import { skinExtras } from '@/skin/compile';
import { useMotionToggle } from '@/skin/motion';
import {
  blankSource, EDITABLE_PARTS, type EditablePart, freeId, getIn, isGroup, isJson, issueKey, issueTarget, joinSentences, type Json, partKey, partSpec, setIn, showState,
} from '@/skin/edit';
import { compileSource, listSkins, loadSkin, removeSkin, saveSkin, USER_PREFIX } from '@/skin/library';
import { buildPack, checkSource, PACK_LIMITS, PackError, packName, readImage, type SkinSource, usedImages } from '@/skin/pack';
import { COLOR_FALLBACKS, DEFAULT_COLORS, SKIN_COLOR_KEYS, SKIN_MODES, type Skin, type SkinIssue, type SkinMode, type SkinState } from '@/skin/spec';

const LANGUAGES = [['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文'], ['en', 'English'], ['ja', '日本語']] as const;
type EditorTab = 'info' | 'colors' | 'parts' | 'images' | 'code';

/** 可以撤销的草稿；短时间内连续更改同一项只记一步。 */
function useDraft() {
  const [history, setHistory] = useState<{ list: SkinSource[]; at: number }>({ list: [], at: -1 });
  const last = useRef({ tag: '', time: 0 });
  const change = useCallback((next: (source: SkinSource) => SkinSource, tag: string) => {
    const now = Date.now(), join = last.current.tag === tag && now - last.current.time < 800;
    last.current = { tag, time: now };
    setHistory(({ list, at }) => {
      const past = list.slice(join && at > 0 ? 0 : Math.max(0, at - 99), join && at > 0 ? at : at + 1);
      return { list: [...past, next(list[at])], at: past.length };
    });
  }, []);
  const reset = useCallback((source: SkinSource) => { last.current = { tag: '', time: 0 }; setHistory({ list: [source], at: 0 }); }, []);
  const move = (delta: -1 | 1) => { last.current = { tag: '', time: 0 }; setHistory((state) => ({ ...state, at: state.at + delta })); };
  return { source: history.list[history.at] as SkinSource | undefined, change, reset, undo: history.at > 0 ? () => move(-1) : undefined,
    redo: history.at < history.list.length - 1 ? () => move(1) : undefined };
}

const NO_EXTRAS = {};

export function SkinEditorPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const dialogs = useDialogs(t);
  const [params] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] || ''));
  const { source, change, reset, undo, redo } = useDraft();
  const [saved, setSaved] = useState('');
  /** 已保存时的标识；null 表示尚未保存过。 */
  const [original, setOriginal] = useState<string | null>(null);
  const [missing, setMissing] = useState(false), [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<EditorTab>('colors'), [pane, setPane] = useState<'edit' | 'preview'>('edit');
  const [part, showPart] = useState<EditablePart>('button.primary'), [scene, setScene] = useState<'panel' | 'login'>('panel'), [play, setPlay] = useState(0), [state, setState] = useState<SkinState | null>(null);
  const [wantedMode, setMode] = useState<SkinMode>(() => (typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' : 'light'));
  const [device, setDevice] = useState<keyof typeof PREVIEW_WIDTHS>(() => (window.innerWidth < 640 ? 'phone' : 'desktop'));
  const imageInput = useRef<HTMLInputElement>(null);
  /** 选择登录页的元件时，预览随之切换。 */
  const setPart = (next: EditablePart) => { showPart(next); if (next !== 'loading') setScene(next.startsWith('login') ? 'login' : 'panel'); };
  const setActive = useActiveSkin((store) => store.set), activeId = useActiveSkin((store) => store.skin?.id);

  useEffect(() => {
    let stopped = false;
    void (async () => {
      const id = params.get('id'), base = params.get('base');
      if (id) {
        const found = await loadSkin(id).catch(() => undefined);
        if (stopped) return;
        if (!found) { setMissing(true); return; }
        const opened = { manifest: found.manifest, images: found.images, css: found.css };
        reset(opened); setSaved(JSON.stringify(opened)); setOriginal(id);
        return;
      }
      const taken = (await listSkins().catch(() => [])).map((skin) => skin.id);
      const origin = base ? await (await import('@/skin/builtin')).builtinSource(base) : null;
      if (stopped) return;
      const draft = origin ?? blankSource(t('skin_editor.new_name'));
      const names = isJson(draft.manifest.name) ? Object.fromEntries(Object.entries(draft.manifest.name).map(([language, name]) => [language, origin ? i18n.getFixedT(language)('skin_editor.copy_name', { name }) : name])) : draft.manifest.name;
      const started = { ...draft, manifest: { ...draft.manifest, name: names, id: freeId(origin ? `my-${String(draft.manifest.id)}` : 'my-skin', taken), ...(origin ? { author: '', version: '1.0.0' } : {}) } };
      reset(started); setSaved(JSON.stringify(started));
    })();
    return () => { stopped = true; };
  }, [params, reset, i18n, t]);

  const checked = useMemo(() => (source ? checkSource(source) : { skin: null, issues: [] }), [source]);
  // 必填内容暂时缺少时，预览继续显示上一次可用的结果。
  const lastSkin = useRef<Skin | null>(null);
  if (checked.skin) lastSkin.current = checked.skin;
  const skin = checked.skin ?? lastSkin.current;
  const mode: SkinMode = skin && !skin.modes.includes(wantedMode) ? skin.modes[0] : wantedMode;
  const shownState = tab === 'parts' ? state : null;
  const compiled = useMemo(() => {
    if (!skin || !source) return null;
    const shown = showState(skin, part, shownState), result = compileSource(shown, source);
    return { css: `${result.images}\n${result.css}`, removed: result.removed, ...skinExtras(shown), motion: result.motion };
  }, [skin, source, part, shownState]);
  const motion = useMotionToggle(!!compiled?.motion);
  const dirty = !!source && JSON.stringify(source) !== saved;
  const guard = useFormLeaveGuard(dirty, saving);

  const manifest = source?.manifest ?? {};
  const patch = (path: (string | number)[], value: unknown) => change((current) => ({ ...current, manifest: setIn(current.manifest, path, value) }), path.join('.'));
  const describe = (issues: SkinIssue[]) => joinSentences(issues.map(({ code, detail }) => t(`skin_editor.${issueKey(code)}`, { detail })));
  const partPath = (prop?: string) => ['parts', part, ...(state ? ['states', state] : []), ...(prop ? [prop] : [])];

  const save = async () => {
    if (!source || !checked.skin) {
      toast({ variant: 'destructive', title: t('common.save_fail'), description: describe(checked.issues.filter(({ level }) => level === 'error')) });
      return;
    }
    const { id } = checked.skin;
    setSaving(true);
    try {
      const other = id === original ? undefined : await loadSkin(id);
      if (other && !await dialogs.confirm({ title: t('skin_editor.replace_title'), description: t('skin_editor.replace_desc', { id, name: Object.values(checkSource(other).skin?.name ?? { id })[0] }),
        confirmText: t('common.replace'), destructive: true })) return;
      await saveSkin(id, source);
      if (original && original !== id) await removeSkin(original);
      setSaved(JSON.stringify(source)); setOriginal(id);
      window.history.replaceState(window.history.state, '', `#/skin-editor?id=${encodeURIComponent(id)}`);
      setActive(await compileById(USER_PREFIX + id));
      toast({ title: t('common.save_success') });
    } catch { toast({ variant: 'destructive', title: t('common.save_fail'), description: t('skin_editor.storage_fail') }); }
    finally { setSaving(false); }
  };
  const exportPack = () => { if (source && checked.skin) void saveDownload(buildPack(source), packName(checked.skin)); };

  const addImages = async (files: FileList | null) => {
    if (!files?.length || !source) return;
    const added: Record<string, string> = {};
    let total = Object.values(source.images).reduce((sum, url) => sum + url.length * 0.75, 0);
    try {
      for (const file of Array.from(files)) {
        const name = `images/${file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+/, '').replace(/\.jpe?g$/, '.jpg').slice(-80) || 'image.png'}`;
        if (!/\.(?:png|webp|jpg)$/.test(name) || file.size > PACK_LIMITS.image) throw new PackError('image', file.name);
        added[name] = await readImage(new Uint8Array(await file.arrayBuffer()), file.name);
        total += file.size;
      }
      if (total > PACK_LIMITS.images || Object.keys({ ...source.images, ...added }).length > PACK_LIMITS.count) { toast({ variant: 'destructive', title: t('skin_editor.image_limit') }); return; }
      change((current) => ({ ...current, images: { ...current.images, ...added } }), `images.${Object.keys(added).join()}`);
    } catch (error) {
      toast({ variant: 'destructive', title: t('common.upload_fail'), description: error instanceof PackError ? t(`skin_editor.pack_${error.problem}`, { detail: error.detail }) : String(error) });
    } finally { if (imageInput.current) imageInput.current.value = ''; }
  };

  const goTo = (issue: SkinIssue) => {
    const target = issueTarget(issue);
    if (!target) { setTab('code'); return; }
    setTab(target.tab); setPane('edit');
    if (target.tab === 'colors') setMode(target.mode);
    if (target.tab === 'parts') { setPart(target.part); setState(target.state); }
  };
  const back = <Button type="button" variant="outline" onClick={() => { window.location.hash = '#/webui-settings?focus=webui-skin'; }}><ArrowLeft className="mr-2 h-4 w-4" />{t('common.back')}</Button>;
  const header = <PageHeader icon={SwatchBook} title={t('skin_editor.title')} description={t('skin_editor.desc')} help={t('page_help.skin_editor')} actions={
    <div className="flex flex-wrap items-center gap-2" data-tour="skin-editor-actions">{back}
      {source && <><Button type="button" variant="outline" size="icon" disabled={!undo} aria-label={t('skin_editor.undo')} title={t('skin_editor.undo')} onClick={undo}><Undo2 className="h-4 w-4" /></Button>
        <Button type="button" variant="outline" size="icon" disabled={!redo} aria-label={t('skin_editor.redo')} title={t('skin_editor.redo')} onClick={redo}><Redo2 className="h-4 w-4" /></Button>
        <ResponsiveActions actions={[{ id: 'export', label: t('common.export'), icon: Download, onAction: exportPack, disabled: !checked.skin }]} />
        <Button type="button" disabled={saving || (!dirty && original !== null && activeId === USER_PREFIX + original)} onClick={() => void save()}><Save className="mr-2 h-4 w-4" />{t('skin_editor.save_use')}</Button></>}
    </div>} />;
  if (missing) return <div className="space-y-6">{header}<Card><CardContent className="p-6 text-sm text-muted-foreground">{t('skin_editor.missing')}</CardContent></Card></div>;
  if (!source || !skin) return <div className="space-y-6">{header}</div>;

  const context: FieldContext = { modes: skin.modes, mode, colors: skin.colors, images: source.images };
  const partValue = getIn(manifest, partPath());
  const colors = isJson(manifest.colors) ? manifest.colors : {};
  const spec = partSpec(part);
  const translate = (key: 'name' | 'description', language: string, value: string) =>
    patch([key], Object.fromEntries(LANGUAGES.map(([name]) => [name, name === language ? value : localized(key)[name]]).filter(([, text]) => text)));
  const localized = (key: 'name' | 'description') => (typeof manifest[key] === 'string' ? { 'zh-Hans': manifest[key] } : isJson(manifest[key]) ? manifest[key] : {}) as Record<string, string>;
  const used = new Set(usedImages(skin));
  const modeSwitch = skin.modes.length === 2 && <Tabs value={mode} onValueChange={(value) => setMode(value as SkinMode)}><TabsList>
    <TabsTrigger value="light"><Sun className="mr-1.5 h-4 w-4" />{t('skin_editor.light')}</TabsTrigger><TabsTrigger value="dark"><Moon className="mr-1.5 h-4 w-4" />{t('skin_editor.dark')}</TabsTrigger></TabsList></Tabs>;

  return <div className="space-y-6">{header}{dialogs.node}{guard.node}
    <Tabs value={pane} onValueChange={(value) => setPane(value as typeof pane)} className="lg:hidden"><TabsList><TabsTrigger value="edit">{t('common.edit')}</TabsTrigger><TabsTrigger value="preview">{t('common.preview')}</TabsTrigger></TabsList></Tabs>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
      <div className={`min-w-0 space-y-4 ${pane === 'edit' ? '' : 'hidden lg:block'}`} data-tour="skin-editor-fields">
        <Tabs value={tab} onValueChange={(value) => setTab(value as EditorTab)}>
          <TabsList responsive={false}>{(['colors', 'parts', 'images', 'info', 'code'] as const).map((name) => <TabsTrigger key={name} value={name}>{t(`skin_editor.tab_${name}`)}</TabsTrigger>)}</TabsList>
          <Card className="mt-4"><CardContent className="p-4">
            <TabsContent value="info" className="mt-0 space-y-4">
              <HelpLabel title={t('common.name')} description={t('skin_editor.name_help')} className="font-medium" />
              {LANGUAGES.map(([language, name]) => <div key={language} className="space-y-1.5"><Label htmlFor={`skin-name-${language}`}>{t('skin_editor.name_in', { language: name })}</Label>
                <Input id={`skin-name-${language}`} maxLength={40} value={localized('name')[language] ?? ''} onChange={(event) => translate('name', language, event.target.value)} />
                <Textarea aria-label={t('skin_editor.description_in', { language: name })} placeholder={t('skin_editor.description_in', { language: name })} rows={2} maxLength={300} value={localized('description')[language] ?? ''}
                  onChange={(event) => translate('description', language, event.target.value)} /></div>)}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="skin-author">{t('skin_editor.author')}</Label><Input id="skin-author" maxLength={64} value={String(manifest.author ?? '')} onChange={(event) => patch(['author'], event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="skin-version">{t('skin_editor.version_label')}</Label><Input id="skin-version" maxLength={32} value={String(manifest.version ?? '')} onChange={(event) => patch(['version'], event.target.value)} /></div>
              </div>
              <div className="space-y-1.5"><HelpLabel title={t('skin_editor.id')} htmlFor="skin-id" description={t('skin_editor.id_help')} />
                <Input id="skin-id" className="font-mono" maxLength={48} spellCheck={false} value={String(manifest.id ?? '')} onChange={(event) => patch(['id'], event.target.value.toLowerCase())} /></div>
              <div className="space-y-2"><HelpLabel title={t('skin_editor.modes')} description={t('skin_editor.modes_help')} />
                {SKIN_MODES.map((name) => { const on = isJson(colors[name]), only = on && SKIN_MODES.every((other) => other === name || !isJson(colors[other]));
                  return <div key={name} className="flex items-center justify-between gap-3 text-sm"><span>{t(`skin_editor.${name}`)}</span>
                    <Switch aria-label={t(`skin_editor.${name}`)} checked={on} disabled={only} onCheckedChange={(next) => change((current) => {
                      const all = { ...(isJson(current.manifest.colors) ? current.manifest.colors : {}) }; if (next) all[name] = {}; else delete all[name];
                      return { ...current, manifest: { ...current.manifest, colors: all } }; }, 'modes')} /></div>; })}
              </div>
            </TabsContent>

            <TabsContent value="colors" className="mt-0 space-y-3">
              {modeSwitch}
              {SKIN_COLOR_KEYS.map((key) => {
                const value = getIn(colors, [mode, key]), low = checked.issues.find((issue) => issue.path === `colors.${mode}.${key}`);
                const fallback = key in COLOR_FALLBACKS ? skin.colors[mode][COLOR_FALLBACKS[key as keyof typeof COLOR_FALLBACKS]] : DEFAULT_COLORS[mode][key as keyof (typeof DEFAULT_COLORS)['light']];
                const shown = (typeof value === 'string' ? value : fallback).toUpperCase().replace(/^(#[0-9A-F]{6})FF$/, '$1');
                // 直接写入：空的配色表示“提供这种模式”，不能随着最后一个颜色一起清掉。
                const write = (next: string | undefined) => change((current) => {
                  const all = isJson(current.manifest.colors) ? current.manifest.colors : {}, own = { ...(isJson(all[mode]) ? all[mode] : {}) };
                  if (next === undefined) delete own[key]; else own[key] = next;
                  return { ...current, manifest: { ...current.manifest, colors: { ...all, [mode]: own } } };
                }, `colors.${mode}.${key}`);
                return <div key={key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_9rem_2rem] items-center gap-2">
                  <span className="min-w-0 text-sm">{t(`skin_editor.color_${key}`)}{low && <span className="block text-xs text-warning">{t(`skin_editor.${issueKey(low.code)}`, { detail: low.detail })}</span>}</span>
                  <HexInput label={t(`skin_editor.color_${key}`)} value={shown} onChange={write} />
                  {value !== undefined ? <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`${t(`skin_editor.color_${key}`)} · ${t('skin_editor.reset_value')}`} title={t('skin_editor.reset_value')} onClick={() => write(undefined)}><RotateCcw className="h-3.5 w-3.5" /></Button> : <span />}
                </div>;
              })}
            </TabsContent>

            <TabsContent value="parts" className="mt-0 space-y-3">
              {modeSwitch && <div className="lg:hidden">{modeSwitch}</div>}
              <EditorSelect label={t('skin_editor.part')} value={part} options={EDITABLE_PARTS.map((name) => ({ value: name, label: `${t(`skin_editor.${partKey(name)}`)}${getIn(manifest, ['parts', name]) ? ' •' : ''}` }))}
                onChange={(next) => { setPart(next as EditablePart); setState(null); }} />
              {spec.states.length > 0 && <EditorSelect label={t('common.status')} value={state ?? 'normal'} options={['normal', ...spec.states].map((name) => ({ value: name, label: t(`skin_editor.state_${name}`) }))}
                onChange={(next) => setState(next === 'normal' ? null : next as SkinState)} />}
              {isGroup(part) && <p className="text-xs text-muted-foreground">{t('skin_editor.group_note')}</p>}
              {part === 'login.card' && <p className="text-xs text-muted-foreground">{t('skin_editor.inherit_note')}</p>}
              {part === 'row' && <p className="text-xs text-muted-foreground">{t('skin_editor.app_only')}</p>}
              <SkinPartEditor part={part} state={state} value={(isJson(partValue) ? partValue : {}) as Json} context={context} onChange={(property, value) => patch(partPath(property), value)} />
              {getIn(manifest, ['parts', part]) !== undefined && <Button type="button" variant="outline" size="sm" onClick={() => { patch(['parts', part], undefined); setState(null); }}><RotateCcw className="mr-1.5 h-4 w-4" />{t('skin_editor.reset_part')}</Button>}
            </TabsContent>

            <TabsContent value="images" className="mt-0 space-y-3">
              <input ref={imageInput} type="file" multiple accept="image/png,image/webp,image/jpeg" className="hidden" onChange={(event) => void addImages(event.target.files)} />
              <Button type="button" variant="outline" size="sm" onClick={() => imageInput.current?.click()}><ImagePlus className="mr-1.5 h-4 w-4" />{t('common.upload')}</Button>
              <p className="text-xs text-muted-foreground">{t('skin_editor.image_note')}</p>
              {Object.entries(source.images).map(([path, url]) => { const name = path.slice('images/'.length); return <div key={path} className="flex min-w-0 items-center gap-3 rounded-lg border p-2">
                <img src={url} alt="" className="h-12 w-12 shrink-0 rounded border object-contain" />
                <div className="min-w-0 flex-1"><p className="truncate font-mono text-xs">{name}</p><p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">{Math.max(1, Math.round((url.length * 0.75) / 1024))} KB
                  <Badge variant={used.has(path) ? 'success' : 'neutral'}>{t(`skin_editor.image_${used.has(path) ? 'used' : 'unused'}`)}</Badge></p></div>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label={`${t('common.delete')} ${name}`} onClick={async () => {
                  if (used.has(path) && !await dialogs.confirm({ title: t('skin_editor.image_delete', { name }), description: t('skin_editor.image_delete_desc'), confirmText: t('common.delete'), destructive: true })) return;
                  change((current) => ({ ...current, images: Object.fromEntries(Object.entries(current.images).filter(([key]) => key !== path)) }), `images.${path}`);
                }}><Trash2 className="h-4 w-4" /></Button></div>; })}
            </TabsContent>

            <TabsContent value="code" className="mt-0 space-y-4">
              <ManifestCode value={manifest} onChange={(next) => change((current) => ({ ...current, manifest: next }), 'code')} />
              <div className="space-y-1.5"><HelpLabel title={t('skin_editor.css_label')} htmlFor="skin-css" description={t('skin_editor.css_help')} />
                <Textarea id="skin-css" rows={8} maxLength={PACK_LIMITS.css} spellCheck={false} className="font-mono text-xs" value={source.css} onChange={(event) => { const css = event.target.value; change((current) => ({ ...current, css }), 'css'); }} /></div>
              {!!compiled?.removed.length && <div className="space-y-1 text-xs text-warning"><p>{t('skin_editor.css_removed')}</p><ul className="space-y-1 break-all font-mono">{compiled.removed.slice(0, 20).map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
            </TabsContent>
          </CardContent></Card>
        </Tabs>
        {checked.issues.length > 0 && <details className="rounded-lg border bg-card p-3" data-testid="skin-issues">
          <summary className="cursor-pointer text-sm"><WarningIcon className="mr-1.5 inline h-4 w-4 text-warning" />{t('skin_editor.issues', { count: checked.issues.length })}</summary>
          <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto">{checked.issues.map((issue, i) => <li key={i} className="flex items-start justify-between gap-2 text-xs"><span className="min-w-0"><span className="block break-all font-mono text-muted-foreground">{issue.path}</span>{t(`skin_editor.${issueKey(issue.code)}`, { detail: issue.detail })}</span>
            <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs" onClick={() => goTo(issue)}>{t('skin_editor.show_issue')}</Button></li>)}</ul>
        </details>}
      </div>

      <div className={`min-w-0 space-y-3 lg:sticky lg:top-0 ${pane === 'preview' ? '' : 'hidden lg:block'}`} data-tour="skin-editor-preview">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs value={device} onValueChange={(value) => setDevice(value as typeof device)}><TabsList><TabsTrigger value="desktop">{t('skin_editor.desktop')}</TabsTrigger><TabsTrigger value="phone">{t('skin_editor.phone')}</TabsTrigger></TabsList></Tabs>
          <Tabs value={scene} onValueChange={(value) => setScene(value as typeof scene)}><TabsList><TabsTrigger value="panel">{t('skin_editor.scene_panel')}</TabsTrigger><TabsTrigger value="login">{t('skin_editor.scene_login')}</TabsTrigger></TabsList></Tabs>
          {motion && <Button type="button" variant="outline" size="sm" onClick={motion.toggle}><motion.icon className="mr-1.5 h-4 w-4" />{motion.label}</Button>}
          {!!compiled?.sweep && scene === 'panel' && !(motion?.still ?? true) && <Button type="button" variant="outline" size="sm" onClick={() => setPlay((count) => count + 1)}><Play className="mr-1.5 h-4 w-4" />{t('skin_editor.play_sweep')}</Button>}
          {modeSwitch}
        </div>
        <SkinPreview css={compiled?.css ?? ''} names={compiled?.names ?? []} effects={compiled?.effects ?? {}} extras={compiled ?? NO_EXTRAS} scene={scene} mode={mode} device={device} play={play} onPick={(next) => { setTab('parts'); if (next !== part) { setPart(next); setState(null); } }} />
        <p className="text-xs text-muted-foreground">{shownState && ['hover', 'pressed', 'focus', 'scrolled'].includes(shownState) ? t('skin_editor.preview_state', { state: t(`skin_editor.state_${shownState}`) }) : t('skin_editor.preview_hint')}</p>
      </div>
    </div>
  </div>;
}

function ManifestCode({ value, onChange }: { value: Json; onChange: (value: Json) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState<string | null>(null), [wrong, setWrong] = useState(false);
  return <div className="space-y-1.5"><Label htmlFor="skin-json">skin.json</Label>
    <Textarea id="skin-json" rows={18} spellCheck={false} aria-invalid={wrong} className="font-mono text-xs" value={text ?? JSON.stringify(value, null, 2)}
      onChange={(event) => {
        setText(event.target.value);
        try { const next: unknown = JSON.parse(event.target.value); setWrong(!isJson(next)); if (isJson(next)) onChange(next); } catch { setWrong(true); }
      }} onBlur={() => { if (!wrong) setText(null); }} />
    {wrong && <p role="alert" className="text-xs text-destructive">{t('skin_editor.json_error')}</p>}
  </div>;
}

export default SkinEditorPage;
