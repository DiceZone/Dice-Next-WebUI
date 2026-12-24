import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Shapes, Trash2, Type } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import type { useDialogs } from '@/hooks/use-dialogs';
import { useToast } from '@/hooks/use-toast';
import { isAssetName, readAssets, type SkinFigure, type SkinGlyphs, usedAssets } from '@/skin/assets';
import { stamp } from '@/skin/draw';
import { isJson, setIn } from '@/skin/edit';
import { PACK_LIMITS, PackError, readImage, type SkinSource } from '@/skin/pack';

const FONT_FILE = 48 << 20, SHAPE_FILE = 4 << 20;
/** 以文件名作为名称，去掉不能使用的字符。 */
const nameOf = (file: File, fallback: string): string => {
  const name = [...file.name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^[-_]+/, '')].slice(0, 32).join('').replace(/-+$/, '');
  return isAssetName(name) ? name : fallback;
};
const kilobytes = (size: number): string => `${Math.max(1, Math.round(size / 1024))} KB`;
/** 样本里显示另外收录的字，最多四个。 */
const sample = (glyphs: SkinGlyphs): string => {
  const own = Object.keys(glyphs).filter((char) => char.codePointAt(0)! > 126).slice(0, 4).join('');
  return `ABC 123${own && ` ${own}`}`;
};

function Item({ preview, name, size, used, onDelete }: { preview: ReactNode; name: string; size: string; used: boolean; onDelete: () => void }) {
  const { t } = useTranslation();
  return <div className="flex min-w-0 items-center gap-3 rounded-lg border p-2">
    {preview}
    <div className="min-w-0 flex-1"><p className="truncate font-mono text-xs">{name}</p><p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">{size}
      <Badge variant={used ? 'success' : 'neutral'}>{t(`skin_editor.image_${used ? 'used' : 'unused'}`)}</Badge></p></div>
    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label={`${t('common.delete')} ${name}`} onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>
  </div>;
}

export function FigurePreview({ figure, className }: { figure: SkinFigure; className?: string }) {
  return <svg aria-hidden="true" viewBox={`0 0 ${figure.width} 1000`} className={className}><path d={figure.path} {...(figure.line
    ? { fill: 'none', stroke: 'currentColor', strokeWidth: figure.line, strokeLinecap: 'round', strokeLinejoin: 'round' } as const : { fill: 'currentColor' })} /></svg>;
}

/** 皮肤自带的图片、图形与字体。图形与字体在导入时转换成轮廓，写进 skin.json。 */
export function SkinAssetsEditor({ source, used, change, dialogs }: {
  source: SkinSource; used: ReadonlySet<string>; change: (next: (source: SkinSource) => SkinSource, tag: string) => void; dialogs: ReturnType<typeof useDialogs>;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const images = useRef<HTMLInputElement>(null), shapes = useRef<HTMLInputElement>(null), fonts = useRef<HTMLInputElement>(null);
  const [extra, setExtra] = useState(''), [busy, setBusy] = useState(false);
  const own = readAssets(source.manifest, () => {}), names = usedAssets(source.manifest);
  const fail = (description: string) => toast({ variant: 'destructive', title: t('common.upload_fail'), description });

  const addImages = async (files: File[]) => {
    const added: Record<string, string> = {};
    let total = Object.values(source.images).reduce((sum, url) => sum + url.length * 0.75, 0);
    try {
      for (const file of files) {
        const name = `images/${file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+/, '').replace(/\.jpe?g$/, '.jpg').slice(-80) || 'image.png'}`;
        if (!/\.(?:png|webp|jpg)$/.test(name) || file.size > PACK_LIMITS.image) throw new PackError('image', file.name);
        added[name] = await readImage(new Uint8Array(await file.arrayBuffer()), file.name);
        total += file.size;
      }
    } catch (error) { fail(error instanceof PackError ? t(`skin_editor.pack_${error.problem}`, { detail: error.detail }) : String(error)); return; }
    if (total > PACK_LIMITS.images || Object.keys({ ...source.images, ...added }).length > PACK_LIMITS.count) { toast({ variant: 'destructive', title: t('skin_editor.image_limit') }); return; }
    change((current) => ({ ...current, images: { ...current.images, ...added } }), `images.${Object.keys(added).join()}`);
  };

  /** 写进 skin.json；数量或总大小超出上限时不写入。 */
  const store = (table: 'shapes' | 'fonts', added: Record<string, unknown>) => {
    const put = (current: SkinSource): SkinSource => ({ ...current, manifest: { ...current.manifest, [table]: { ...(isJson(current.manifest[table]) ? current.manifest[table] : {}), ...added } } });
    const kept = readAssets(put(source).manifest, () => {})[table];
    if (Object.keys(added).some((name) => !kept.has(name))) { toast({ variant: 'destructive', title: t(`skin_editor.${table}_limit`) }); return false; }
    change(put, `${table}.${Object.keys(added).join()}`);
    return true;
  };
  const addShapes = async (files: File[]) => {
    const { importShape, ShapeError } = await import('@/skin/import-shape'), added: Record<string, SkinFigure> = {};
    for (const file of files) {
      try {
        if (file.size > SHAPE_FILE) throw new ShapeError('complex');
        added[nameOf(file, 'shape')] = importShape(await file.text());
      } catch (error) { fail(t(`skin_editor.shape_${error instanceof ShapeError ? error.problem : 'svg'}`, { name: file.name })); return; }
    }
    store('shapes', added);
  };
  const addFonts = async ([file]: File[]) => {
    const { importFont, FontError } = await import('@/skin/import-font');
    try {
      if (file.size > FONT_FILE) throw new FontError('font');
      const { glyphs, missing } = await importFont(new Uint8Array(await file.arrayBuffer()), extra);
      if (store('fonts', { [nameOf(file, 'font')]: glyphs }) && missing.length) toast({ title: t('skin_editor.font_missing', { chars: missing.join(' ') }) });
    } catch (error) { fail(t(`skin_editor.font_${error instanceof FontError ? error.problem : 'font'}`, { name: file.name })); }
  };

  const upload = (input: typeof images, accept: string, multiple: boolean, icon: ReactNode, label: string, add: (files: File[]) => Promise<void>) => <>
    <input ref={input} type="file" multiple={multiple} accept={accept} aria-label={label} className="hidden" onChange={async (event) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (!files.length) return;
      setBusy(true);
      try { await add(files); } finally { setBusy(false); }
    }} />
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>{icon}{label}</Button>
  </>;
  const remove = async (kind: 'image' | 'shape' | 'font', name: string, inUse: boolean, drop: (current: SkinSource) => SkinSource) => {
    if (inUse && !await dialogs.confirm({ title: t(`skin_editor.${kind}_delete`, { name }), description: t(`skin_editor.${kind}_delete_desc`), confirmText: t('common.delete'), destructive: true })) return;
    change(drop, `${kind}.${name}`);
  };
  const section = (title: string, help: string, body: ReactNode) => <section className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0"><HelpLabel title={title} description={help} className="font-medium" />{body}</section>;

  return <>
    {section(t('skin_editor.images'), t('skin_editor.image_note'), <>
      {upload(images, 'image/png,image/webp,image/jpeg', true, <ImagePlus className="mr-1.5 h-4 w-4" />, t('skin_editor.add_images'), addImages)}
      {Object.entries(source.images).map(([path, url]) => { const name = path.slice('images/'.length);
        return <Item key={path} name={name} size={kilobytes(url.length * 0.75)} used={used.has(path)} preview={<img src={url} alt="" className="h-12 w-12 shrink-0 rounded border object-contain" />}
          onDelete={() => void remove('image', name, used.has(path), (current) => ({ ...current, images: Object.fromEntries(Object.entries(current.images).filter(([key]) => key !== path)) }))} />; })}
    </>)}
    {section(t('skin_editor.shapes'), t('skin_editor.shape_note'), <>
      {upload(shapes, '.svg,image/svg+xml', true, <Shapes className="mr-1.5 h-4 w-4" />, t('skin_editor.add_shapes'), addShapes)}
      {[...own.shapes].map(([name, figure]) => <Item key={name} name={name} size={kilobytes(figure.path.length)} used={names.shapes.has(name)}
        preview={<FigurePreview figure={figure} className="h-12 w-12 shrink-0 rounded border p-1" />}
        onDelete={() => void remove('shape', name, names.shapes.has(name), (current) => ({ ...current, manifest: setIn(current.manifest, ['shapes', name], undefined) }))} />)}
    </>)}
    {section(t('skin_editor.fonts'), t('skin_editor.font_note'), <>
      <div className="space-y-1.5"><HelpLabel title={t('skin_editor.font_extra')} htmlFor="skin-font-extra" description={t('skin_editor.font_extra_help')} />
        <Input id="skin-font-extra" maxLength={400} value={extra} onChange={(event) => setExtra(event.target.value)} /></div>
      {upload(fonts, '.ttf,.otf,.ttc,.woff', false, <Type className="mr-1.5 h-4 w-4" />, t('skin_editor.add_font'), addFonts)}
      {[...own.fonts].map(([name, glyphs]) => { const { width, path } = stamp(sample(glyphs), glyphs);
        return <div key={name} className="space-y-1"><Item name={name} size={`${kilobytes(Object.values(glyphs).reduce((sum, [, outline]) => sum + outline.length, 0))} · ${t('skin_editor.font_count', { count: Object.keys(glyphs).length })}`}
          used={names.fonts.has(name)} preview={<svg aria-hidden="true" viewBox={`0 -12 ${width} 124`} className="h-12 w-28 shrink-0 rounded border p-1.5"><path d={path} fill="currentColor" /></svg>}
          onDelete={() => void remove('font', name, names.fonts.has(name), (current) => ({ ...current, manifest: setIn(current.manifest, ['fonts', name], undefined) }))} /></div>; })}
    </>)}
  </>;
}
