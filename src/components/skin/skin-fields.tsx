import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Columns2, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { type Field, isJson, type Json, readColor, writeColor } from '@/skin/edit';
import { SKIN_COLOR_KEYS, type SkinMode, type SkinPalette } from '@/skin/spec';

export interface FieldContext {
  modes: readonly SkinMode[];
  /** 当前预览的明暗模式；色块以它的配色显示。 */
  mode: SkinMode;
  colors: Record<SkinMode, SkinPalette>;
  images: Record<string, string>;
  /** 皮肤自带的图形与字体的名称。 */
  shapes: readonly string[];
  fonts: readonly string[];
}

export function Choice({ label, value, options, onChange, className }: {
  label: string; value: string; options: { value: string; label: ReactNode; disabled?: boolean }[]; onChange: (value: string) => void; className?: string;
}) {
  return <Select value={value} onValueChange={onChange}>
    <SelectTrigger aria-label={label} className={className ?? 'h-9'}><SelectValue /></SelectTrigger>
    <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value} disabled={option.disabled}>{option.label}</SelectItem>)}</SelectContent>
  </Select>;
}

/** 输入过程中保留原文，只有合法数字才会生效；离开输入框时改回实际使用的值。 */
export function NumberInput({ label, value, min, max, step = 1, fallback, onChange, className }: {
  label: string; value: unknown; min: number; max: number; step?: number; fallback: number; onChange: (value: number) => void; className?: string;
}) {
  const current = typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  const [text, setText] = useState<string | null>(null);
  return <Input type="number" inputMode="decimal" aria-label={label} className={className ?? 'h-9'} min={min} max={max} step={step} value={text ?? String(current)}
    onChange={(event) => {
      setText(event.target.value);
      const next = event.target.valueAsNumber;
      if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
    }} onBlur={() => setText(null)} />;
}

/** 原生取色器加上色值；色值可以写成 #RRGGBB 或 #RRGGBBAA。 */
export function HexInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(null), [value]);
  return <span className="flex min-w-0 items-center gap-2">
    <input type="color" aria-label={label} className="h-9 w-10 shrink-0 cursor-pointer rounded-md border bg-card p-1" value={value.slice(0, 7).toLowerCase()}
      onChange={(event) => onChange(`${event.target.value.toUpperCase()}${value.slice(7)}`)} />
    <Input aria-label={`${label} · ${t('skin_editor.color_value')}`} className="h-9 min-w-0 font-mono text-xs" spellCheck={false} value={text ?? value} onChange={(event) => {
      setText(event.target.value);
      const next = event.target.value.trim().replace(/^#?/, '#').toUpperCase();
      if (/^#(?:[0-9A-F]{6}|[0-9A-F]{8})$/.test(next)) onChange(next);
    }} onBlur={() => setText(null)} />
  </span>;
}

function OneColor({ label, value, context, mode, onChange }: {
  label: string; value: unknown; context: FieldContext; mode: SkinMode; onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const color = readColor(value), palette = context.colors[mode];
  const set = (patch: Partial<typeof color>) => onChange(writeColor({ ...color, ...patch }));
  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem] gap-2">
    <Choice label={label} value={color.token ?? 'custom'} onChange={(next) => set(next === 'custom' ? { token: null, hex: color.token ? palette[color.token as keyof SkinPalette].slice(0, 7) : color.hex } : { token: next })}
      options={[{ value: 'custom', label: t('skin_editor.custom_color') }, ...SKIN_COLOR_KEYS.map((key) => ({ value: key as string,
        label: <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-sm border" style={{ background: palette[key] }} /><span className="truncate">{t(`skin_editor.color_${key}`)}</span></span> }))]} />
    <NumberInput label={`${label} · ${t('skin_editor.opacity')}`} value={color.opacity} min={0} max={100} fallback={100} onChange={(opacity) => set({ opacity: Math.round(opacity) })} />
    {!color.token && <div className="col-span-2"><HexInput label={label} value={color.hex} onChange={(next) => set(next.length === 9 ? readColor(next) : { hex: next })} /></div>}
  </div>;
}

/** 颜色栏位；皮肤同时提供两种明暗时，可以分别设置。 */
export function ColorInput({ label, value, context, onChange, compact }: { label: string; value: unknown; context: FieldContext; compact?: boolean; onChange: (value: unknown) => void }) {
  const { t } = useTranslation();
  const split = isJson(value), both = context.modes.length === 2;
  return <div className="min-w-0 space-y-1.5">
    {(!compact || both || split) && <div className="flex items-center justify-between gap-2"><Label>{compact ? t(`skin_editor.${split ? 'merge' : 'split'}`) : label}</Label>
      {(both || split) && <Button type="button" variant="ghost" size="icon" className="h-6 w-6" title={t(`skin_editor.${split ? 'merge' : 'split'}`)} aria-label={`${label} · ${t(`skin_editor.${split ? 'merge' : 'split'}`)}`} aria-pressed={split}
        onClick={() => onChange(split ? value[context.mode] ?? value.light ?? value.dark : { light: value, dark: value })}>
        {split ? <Square className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
      </Button>}
    </div>}
    {!split ? <OneColor label={label} value={value} context={context} mode={context.mode} onChange={onChange} />
      : (['light', 'dark'] as const).map((mode) => <div key={mode} className="flex min-w-0 items-start gap-2">
        <span className="w-10 shrink-0 pt-2 text-xs text-muted-foreground">{t(`skin_editor.${mode}`)}</span>
        <div className="min-w-0 flex-1"><OneColor label={`${label} · ${t(`skin_editor.${mode}`)}`} value={value[mode]} context={context} mode={mode} onChange={(next) => onChange({ ...value, [mode]: next })} /></div>
      </div>)}
  </div>;
}

export function ImageChoice({ label, value, images, optional, onChange }: { label: string; value: unknown; images: Record<string, string>; optional?: boolean; onChange: (value: string | undefined) => void }) {
  const { t } = useTranslation();
  // 空字符串在选单里代表没有选择，因此“无”使用另外的值。
  const none = 'none', chosen = typeof value === 'string' && images[value];
  return <Choice label={label} value={chosen ? value : optional ? none : ''} onChange={(next) => { if (next) onChange(next === none ? undefined : next); }}
    options={[...(optional ? [{ value: none, label: t('common.none') }] : []), ...Object.keys(images).map((path) => ({ value: path, label: path.slice('images/'.length) }))]} />;
}

/** 每行一句。输入过程中保留原文，空行不会写入。 */
function LinesInput({ label, value, onChange }: { label: string; value: unknown; onChange: (value: string[] | undefined) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <Textarea aria-label={label} rows={3} spellCheck={false} className="font-mono text-sm" value={text ?? (Array.isArray(value) ? value.join('\n') : '')} onChange={(event) => {
    setText(event.target.value);
    const next = event.target.value.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 8);
    onChange(next.length ? next : undefined);
  }} onBlur={() => setText(null)} />;
}

/** 自带图形的多选；全部不选时使用默认的图形。 */
function ShapesInput({ label, value, shapes, onChange }: { label: string; value: unknown; shapes: readonly string[]; onChange: (value: string[] | undefined) => void }) {
  const { t } = useTranslation(), chosen = Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [];
  if (!shapes.length) return <p className="text-xs text-muted-foreground">{t('skin_editor.no_shapes')}</p>;
  return <div role="group" aria-label={label} className="flex flex-wrap gap-2">{shapes.map((name) => { const on = chosen.includes(`@${name}`);
    return <Button key={name} type="button" size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} className="h-8 max-w-full" onClick={() => {
      const next = on ? chosen.filter((item) => item !== `@${name}`) : [...chosen, `@${name}`];
      onChange(next.length ? next : undefined); }}><span className="truncate">{name}</span></Button>; })}</div>;
}

/** 依照栏位说明逐项显示输入框。 */
export function Fields({ fields, value, context, onChange }: {
  fields: Field[]; value: Json; context: FieldContext; onChange: (key: string, value: unknown) => void;
}) {
  const { t } = useTranslation();
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2">
    {fields.map((field) => {
      const { key } = field, label = t(`skin_editor.field_${('label' in field && field.label) || key}`), current = value[key] ?? ('fallback' in field ? field.fallback : undefined);
      if (field.kind === 'color') return <div key={key} className="min-w-0 sm:col-span-2"><ColorInput label={label} value={current} context={context} onChange={(next) => onChange(key, next)} /></div>;
      if (field.kind === 'flag') return <div key={key} className="flex h-9 items-center justify-between gap-2 self-end"><Label>{label}</Label>
        <Switch aria-label={label} checked={current === true} onCheckedChange={(next) => onChange(key, next === (field.fallback ?? false) ? undefined : next)} /></div>;
      return <div key={key} className={`min-w-0 space-y-1.5 ${field.kind === 'text' || field.kind === 'lines' || field.kind === 'image' || field.kind === 'shapes' ? 'sm:col-span-2' : ''}`}>
        {field.kind === 'text' && key === 'text' ? <HelpLabel title={label} description={t('skin_editor.field_text_help')} /> : field.kind === 'lines' ? <HelpLabel title={label} description={t('skin_editor.field_lines_help')} />
          : field.kind === 'shapes' ? <HelpLabel title={label} description={t('skin_editor.field_shapes_help')} /> : <Label>{label}</Label>}
        {field.kind === 'number' && <NumberInput label={label} value={current} min={field.min} max={field.max} step={field.step} fallback={field.fallback} onChange={(next) => onChange(key, next)} />}
        {field.kind === 'choice' && <Choice label={label} value={String(current ?? field.fallback)} onChange={(next) => onChange(key, key === 'rotate' ? Number(next) : next)}
          options={[...field.options.map((option) => ({ value: option, label: key === 'rotate' ? `${option}°` : t(`skin_editor.opt_${option}`) })), ...(field.custom ? context[field.custom] : []).map((name) => ({ value: `@${name}`, label: name }))]} />}
        {field.kind === 'shapes' && <ShapesInput label={label} value={current} shapes={context.shapes} onChange={(next) => onChange(key, next)} />}
        {field.kind === 'image' && <ImageChoice label={label} value={current} images={context.images} optional={field.optional} onChange={(next) => onChange(key, next)} />}
        {field.kind === 'lines' && <LinesInput label={label} value={current} onChange={(next) => onChange(key, next)} />}
        {field.kind === 'text' && <Input aria-label={label} className="h-9 font-mono text-sm" maxLength={48} value={typeof current === 'string' ? current : ''} onChange={(event) => onChange(key, event.target.value)} />}
      </div>;
    })}
  </div>;
}
