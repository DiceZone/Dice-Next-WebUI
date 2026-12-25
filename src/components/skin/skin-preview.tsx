import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, ChevronLeft, ChevronRight, Info, LayoutGrid, MessageCircle, Monitor, Power, Search, Settings, Sun, Trash2, Users, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { LoadingState } from '@/components/ui/state';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SKIN_STYLE_ID } from '@/skin/active';
import type { PageNameMark, SkinEffects } from '@/skin/compile';
import { DialogPanel } from '@/components/skin/dialog-panel';
import { LoginButton, LoginCard } from '@/components/skin/login-card';
import { SkinBackdrop } from '@/components/skin/skin-backdrop';
import { SkinSign } from '@/components/skin/skin-sign';
import { SweepLayer } from '@/components/skin/skin-sweep';
import { WarningIcon } from '@/components/ui/warning-icon';
import { markScrolled } from '@/skin/scrolled';
import * as draw from '@/skin/draw';
import type { EditablePart } from '@/skin/edit';
import { syncSkinPulses, useStill } from '@/skin/motion';
import { BrandIcon, BrandWordmark, Breadcrumb } from '@/components/layout/brand-wordmark';
import { PreviewExtras, type SkinExtras, useSkinExtra } from '@/skin/extras';
import { pageNameStyle } from '@/skin/page-name';
import { trackPointer } from '@/skin/pointer';
import { SKIN_PARTS, type SkinMode, type SkinPart } from '@/skin/spec';
import { COVER, HOLD, REVEAL } from '@/skin/sweep';

export const PREVIEW_WIDTHS = { desktop: 1080, phone: 390 } as const;

/** 预览放在独立的框架里：编辑中的皮肤不会影响编辑器本身，手机宽度也会如实套用。 */
export function SkinPreview({ css, names, effects, extras, scene, mode, device, customQuit, play, onPick }: {
  customQuit: boolean; css: string; names: readonly PageNameMark[]; effects: SkinEffects; extras: SkinExtras; scene: 'panel' | 'login'; mode: SkinMode; device: keyof typeof PREVIEW_WIDTHS;
  /** 每次增加时播放一次切换页面的过场。 */
  play: number; onPick: (part: EditablePart) => void;
}) {
  const { t, i18n } = useTranslation();
  const holder = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [room, setRoom] = useState(0);
  const still = useStill((state) => state.still);
  useEffect(() => root ? syncSkinPulses(root.ownerDocument) : undefined, [root]);
  useEffect(() => root ? trackPointer(root.ownerDocument) : undefined, [root]);
  const width = PREVIEW_WIDTHS[device], scale = room ? Math.min(1, room / width) : 1;

  useEffect(() => {
    const node = holder.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setRoom(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const load = () => {
    const page = frame.current?.contentDocument;
    if (!page) return;
    const copy = (node: Node) => {
      if (!(node instanceof HTMLStyleElement || (node instanceof HTMLLinkElement && node.rel === 'stylesheet')) || node.id === SKIN_STYLE_ID) return;
      const clone = page.importNode(node, true);
      if (clone instanceof HTMLLinkElement || node instanceof HTMLLinkElement) (clone as HTMLLinkElement).href = (node as HTMLLinkElement).href;
      page.head.appendChild(clone);
    };
    document.head.childNodes.forEach(copy);
    const style = page.createElement('style');
    style.id = SKIN_STYLE_ID;
    page.body.className = 'bg-background text-foreground antialiased';
    page.body.appendChild(style);
    const target = page.createElement('div');
    page.body.appendChild(target);
    setRoot(target);
  };
  useEffect(() => {
    const page = root?.ownerDocument;
    if (!page) return;
    page.documentElement.lang = i18n.resolvedLanguage || i18n.language;
    page.documentElement.classList.toggle('dark', mode === 'dark');
    page.documentElement.toggleAttribute('data-skin-still', still);
    const style = page.getElementById(SKIN_STYLE_ID);
    if (style && style.textContent !== css) style.textContent = css;
  }, [root, css, mode, still, i18n.resolvedLanguage, i18n.language]);

  const pick = (event: MouseEvent) => {
    const target = event.target as Element;
    const part = target.closest('[data-skin],[data-part]');
    const name = part?.getAttribute('data-part') ?? part?.getAttribute('data-skin');
    if (name && name in SKIN_PARTS) onPick(name as SkinPart);
  };
  return <div ref={holder} data-testid="skin-preview" className="h-[70dvh] min-h-80 w-full overflow-hidden rounded-lg border">
    <iframe ref={frame} title={t('common.preview')} srcDoc="<!doctype html><html><head></head><body></body></html>" onLoad={load}
      style={{ width, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: '0 0', marginInline: scale === 1 ? 'auto' : undefined, display: 'block', border: 0 }} />
    {root && createPortal(<PreviewExtras.Provider value={extras}><div onClickCapture={pick}>{scene === 'login' ? <LoginSample effects={effects.login ?? []} /> : <Sample names={names} effects={effects} phone={device === 'phone'} play={play} customQuit={customQuit} />}</div></PreviewExtras.Provider>, root)}
  </div>;
}

/** 登录页的样子，不能实际登录。 */
function LoginSample({ effects }: { effects: NonNullable<SkinEffects['login']> }) {
  const { t } = useTranslation();
  return <div data-skin="login" className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-4 text-foreground">
    <div aria-hidden className="login-orb login-orb-a" /><div aria-hidden className="login-orb login-orb-b" />
    <SkinBackdrop part="login" effects={effects} />
    <LoginCard heading={t('auth.login_dn')} subtitle={t('header.panel_title')}>
      <p className="mb-1.5 text-sm font-medium">{t('auth.password')}</p>
      <input data-skin="input" readOnly aria-label={t('auth.password')} placeholder={t('auth.prompt')} className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40" />
      <label className="mb-4 flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked readOnly />{t('auth.trust_device')}</label>
      <LoginButton type="button">{t('auth.login')}</LoginButton>
    </LoginCard>
    <p className="relative mt-6 text-xs text-muted-foreground">Dice!Next © 2025-2026 DiceZone</p>
  </div>;
}

/** 依照实际的时间播放一次过场。 */
function SampleSweep({ play }: { play: number }) {
  const seconds = useSkinExtra((extras) => extras.sweep), ink = useSkinExtra((extras) => extras.sweepInk), face = useSkinExtra((extras) => extras.sweepFace);
  const [stage, setStage] = useState<'in' | 'out' | null>(null), length = useRef(seconds);
  length.current = seconds;
  useEffect(() => {
    const total = length.current;
    if (!play || !total) return;
    setStage('in');
    const timers = [window.setTimeout(() => setStage('out'), total * (COVER + HOLD) * 1000), window.setTimeout(() => setStage(null), total * (COVER + HOLD + REVEAL) * 1000)];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [play]);
  return stage && <SweepLayer sweep={{ id: play, name: 'OVERVIEW', stage }} ink={ink} face={face} />;
}

function Sample({ names, effects, phone, play, customQuit }: { names: readonly PageNameMark[]; effects: SkinEffects; phone: boolean; play: number; customQuit: boolean }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(true), [checked, setChecked] = useState(true), [nav, setNav] = useState(0), [tab, setTab] = useState(0);
  const header = useMemo(() => pageNameStyle(names, 'OVERVIEW', draw), [names]);
  const items = [[LayoutGrid, 'nav.dashboard'], [Monitor, 'nav.adapters'], [Users, 'nav.groups'], [MessageCircle, 'nav.ai_chat'], [Settings, 'nav.settings']] as const;
  const text = t('skin_editor.sample_text');
  // 弹出的元件会放到面板页面上，预览里改用相同外观的静态元件。
  return <div className="v2-shell flex h-dvh overflow-hidden bg-background">
    {!phone && <aside data-skin="sidebar" className="v2-sidebar flex h-full w-[200px] shrink-0 flex-col overflow-hidden border-r bg-card">
      <div className="flex h-16 shrink-0 items-center gap-2 px-4"><BrandIcon /><BrandWordmark /></div>
      <nav className="space-y-0.5 px-3">{items.map(([Icon, key], i) => <button key={key} type="button" data-skin="nav.item" aria-current={nav === i ? 'page' : undefined} onClick={() => setNav(i)}
        className="v2-nav-item flex w-full items-center gap-3 px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <Icon className="h-[18px] w-[18px] shrink-0" /><span className="truncate">{t(key)}</span></button>)}
        <button type="button" data-part="nav.destructive" data-skin={customQuit ? 'nav.destructive' : 'nav.item'}
          data-skin-own={customQuit ? undefined : 'text'} aria-current={nav === items.length ? 'page' : undefined} onClick={() => setNav(items.length)}
          className="v2-nav-item flex w-full items-center gap-3 px-3 py-2 text-[13px] text-destructive transition-colors hover:bg-accent aria-[current=page]:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <Power className="h-[18px] w-[18px] shrink-0" /><span className="truncate">{t('skin_editor.sample_quit')}</span>
        </button>
      </nav>
    </aside>}
    <div data-skin-stage className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <SampleSweep play={play} />
      <header data-skin="topbar" className="v2-topbar z-20 flex shrink-0 items-center gap-3 border-b bg-card px-4 sm:px-6">
        {phone ? <BrandIcon header /> : <Breadcrumb items={[t('nav.system'), t('nav.webui')]} className="inline-flex max-w-[45%] shrink-0" />}
        <button type="button" data-skin="input" className="flex h-9 min-w-0 flex-1 max-w-md items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-muted-foreground"><Search className="h-4 w-4" />{t('common.search')}</button>
        <span className="relative ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-[color:var(--skin-bar-text,var(--muted-foreground))]">v3.2.0<SkinSign kind="new" className="-top-2.5"><Badge variant="warning">NEW</Badge></SkinSign></span>
        <Button variant="ghost" size="icon" aria-label={t('skin_editor.light')} className="h-9 w-9"><Sun className="h-4 w-4" /></Button>
      </header>
      <div className="relative isolate flex min-h-0 flex-1 flex-col"><SkinBackdrop part="page" effects={effects.page ?? []} />
      <main data-skin="page" onScroll={markScrolled} className="v2-main flex-1 space-y-5 overflow-y-auto overflow-x-hidden p-4 pt-[calc(1rem+var(--topbar-under))] sm:p-6 sm:pt-[calc(1.5rem+var(--topbar-under))]">
        <div data-skin="page.header" style={header} className="min-w-0">
          <h1 data-skin="page.title" className="flex w-fit items-center gap-3 text-2xl font-semibold leading-snug tracking-tight sm:text-[28px]">{t('nav.dashboard')}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{text}</p>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card><CardHeader><CardTitle className="text-base">{t('skin_editor.part_card')}</CardTitle><CardDescription>{text}</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2"><Button size="sm">{t('common.save')}</Button><Button size="sm" variant="secondary">{t('common.edit')}</Button><Button size="sm" variant="outline">{t('common.cancel')}</Button>
                <Button size="sm" variant="ghost">{t('common.more')}</Button><Button size="sm" variant="destructive"><Trash2 className="mr-1.5 h-4 w-4" />{t('common.delete')}</Button><Button size="sm" disabled>{t('common.disabled')}</Button></div>
              <div className="flex flex-wrap gap-2"><Badge variant="outline">{t('common.default')}</Badge><Badge>{t('common.enabled')}</Badge><Badge variant="success">{t('skin_editor.color_success')}</Badge>
                <Badge variant="warning">{t('skin_editor.color_warning')}</Badge><Badge variant="danger">{t('skin_editor.color_destructive')}</Badge>
                <Badge variant="info">{t('skin_editor.color_info')}</Badge></div>
              <div className="flex items-center gap-3 text-sm"><WarningIcon className="h-4 w-4 text-warning" /><span className="min-w-0 flex-1 truncate">{text}</span>
                <Button step variant="outline" size="icon" className="h-8 w-8" aria-label={t('common.previous_page')}><ChevronLeft className="h-4 w-4" /></Button><Button step variant="outline" size="icon" className="h-8 w-8" aria-label={t('common.next_page')}><ChevronRight className="h-4 w-4" /></Button></div>
              <Progress value={62} />
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">{t('nav.settings')}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Input aria-label={text} placeholder={text} />
              <Input aria-label={t('common.disabled')} disabled value={t('common.disabled')} readOnly />
              <div className="flex flex-wrap items-center gap-5"><Switch aria-label={text} checked={on} onCheckedChange={setOn} /><Switch aria-label={t('common.off')} checked={false} />
                <Switch aria-label={t('common.disabled')} checked disabled /><Checkbox aria-label={text} checked={checked} onCheckedChange={(next) => setChecked(next === true)} /><Checkbox aria-label={t('common.off')} checked={false} onCheckedChange={() => {}} /></div>
              <div data-skin="tabs" data-tabs-fit="" className="inline-flex max-w-full items-center gap-1 rounded-lg bg-muted/70 p-1 text-muted-foreground">{['all', 'enabled', 'disabled'].map((key, i) => <button key={key} type="button" data-skin="tabs.item" data-state={tab === i ? 'active' : 'inactive'} onClick={() => setTab(i)}
                className="inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">{t(`common.${key}`)}</button>)}</div>
            </CardContent></Card>
        </div>
        <Card><CardContent className="p-0"><Table>
          <TableHeader><TableRow><TableHead data-part="table.header">{t('common.name')}</TableHead><TableHead data-part="table.header">{t('common.status')}</TableHead><TableHead data-part="table.header">{t('common.time')}</TableHead></TableRow></TableHeader>
          <TableBody>{[0, 1, 2].map((row) => <TableRow key={row} data-part="table.row" data-state={row === 1 ? 'selected' : undefined}><TableCell>{text} {row + 1}</TableCell><TableCell>{t(`common.${row === 2 ? 'disabled' : 'enabled'}`)}</TableCell><TableCell className="tabular-nums">12:0{row}</TableCell></TableRow>)}</TableBody>
        </Table></CardContent></Card>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div data-skin="dialog" data-dialog-sample className="relative isolate grid gap-4 rounded-lg border bg-card p-6 shadow-lg">
            <SkinBackdrop part="dialog" effects={effects.dialog ?? []} /><DialogPanel />
            <div data-dialog-header className="flex flex-col gap-2"><p data-dialog-title className="text-lg font-semibold leading-none tracking-tight">{t('common.discard_title')}</p>
            <p data-dialog-description className="text-sm text-muted-foreground">{t('common.discard_hint')}</p></div><X aria-hidden="true" className="absolute right-4 top-4 h-4 w-4 opacity-70" />
            <div data-dialog-footer className="flex justify-end gap-2"><Button variant="outline">{t('common.cancel')}</Button><Button variant="destructive">{t('common.discard_changes')}</Button></div></div>
          <div className="flex flex-wrap items-start gap-4">
            <div data-skin="menu" className="min-w-40 rounded-md border bg-popover p-1 text-popover-foreground shadow-md">{['edit', 'copy', 'export', 'delete'].map((key, i) => <div key={key} data-skin="menu.item" aria-checked={i === 1 ? true : undefined} role={i === 1 ? 'menuitemradio' : 'menuitem'} data-disabled={i === 3 ? '' : undefined}
              className="relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50">{i === 1 ? <Check className="h-4 w-4" /> : <span className="w-4" />}{t(`common.${key}`)}</div>)}</div>
            <div data-skin="tabs" aria-orientation="vertical" className="flex w-36 flex-col items-stretch gap-1 rounded-lg bg-muted/70 p-1 text-muted-foreground">{['all', 'enabled', 'disabled'].map((key, i) => <button key={key} type="button" data-skin="tabs.item" data-state={tab === i ? 'active' : 'inactive'} onClick={() => setTab(i)}
              className="inline-flex items-center justify-start whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">{t(`common.${key}`)}</button>)}</div>
            <div className="min-w-0 flex-1 space-y-4">
              <div data-skin="tooltip" className="w-fit rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-md">{text}</div>
              <div data-part="toast"><div data-sonner-toast="" data-styled="true" style={{ position: 'relative', opacity: 1, transform: 'none', width: 'auto', animation: 'none' }} className="flex items-center gap-2 rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-lg"><Info className="h-4 w-4 shrink-0" />{t('common.save_success')}</div></div>
            </div>
          </div>
        </div>
        <Card><CardContent className="p-0"><LoadingState className="py-10" /></CardContent></Card>
      </main></div>
    </div>
  </div>;
}
