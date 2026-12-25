import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { CollapsibleEditorItem, ItemActions } from '@/components/adapter/qq-editor-shared';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { BORDER_FIELDS, type EditablePart, EFFECT_FIELDS, frameFields, GRADIENT_FIELDS, isJson, type Json, LABEL_FIELDS, MARK_FIELDS, markKinds, motionFields, partSpec, PLATE_FIELDS, SHADOW_FIELDS, SHAPE, SIGN_FIELDS, spinnerFields, textureFields } from '@/skin/edit';
import { effectsOf, FRAMES, MAX_MARKS, motionsOf, NAV_FACES, NAV_SIZES, PLACES, SIGN_LABEL, type SkinMotion, type SkinProperty, type SkinState, SPINNERS, TEXTURE_SIZES } from '@/skin/spec';
import { Choice, ColorInput, type FieldContext, Fields, ImageChoice, NumberInput } from './skin-fields';

const KEEP = 'keep', NONE = 'none';
/** 改用自订文字时，从默认的“NEW!”开始。 */
const SIGN_LABEL_INITIAL = { text: SIGN_LABEL.text, italic: SIGN_LABEL.italic };
/** 有补充说明的动效。 */
const NOTED_MOTIONS = ['wipe', 'tip', 'march', 'hop', 'pop', 'drive', 'halo'];

interface PropertyProps { part: EditablePart; property: SkinProperty; value: unknown; state: SkinState | null; context: FieldContext; onChange: (value: unknown) => void }

/** 一项可以更改的内容：先选择使用方式，再填写细节。 */
function Property({ part, property, value, state, context, onChange }: PropertyProps) {
  const { t } = useTranslation();
  const navigation = part === 'brand' || part === 'breadcrumb';
  const title = property === 'accent' && part === 'breadcrumb' ? 'separator' : property;
  const label = t(`skin_editor.prop_${title}`), body: Json = isJson(value) ? value : {};
  const patch = (key: string, next: unknown) => { const copy = { ...body, [key]: next }; if (next === undefined) delete copy[key]; onChange(copy); };
  const keep = { value: KEEP, label: t(`skin_editor.${state ? 'keep_normal' : 'keep'}`) }, none = { value: NONE, label: t('common.none') };
  const option = (name: string) => ({ value: name, label: t(`skin_editor.opt_${name}`) }), custom = { value: 'custom', label: t('common.custom') };
  const hasImages = Object.keys(context.images).length > 0, firstImage = Object.keys(context.images)[0];
  const hasShapes = context.shapes.length > 0, firstShape = `@${context.shapes[0]}`, noShapes = !hasShapes && <p className="text-xs text-muted-foreground">{t('skin_editor.no_shapes')}</p>;
  const status = value === undefined ? KEEP : value === null ? NONE : 'custom';

  const layout = (choices: { value: string; label: ReactNode; disabled?: boolean }[], current: string, start: (next: string) => unknown, detail?: ReactNode) =>
    <section className="space-y-3 border-t py-3 first:border-t-0">
      <div className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
        <Label>{label}</Label>
        <Choice label={label} value={current} options={choices} onChange={(next) => { if (next !== current) onChange(next === KEEP ? undefined : next === NONE ? null : start(next)); }} />
      </div>
      {detail}
    </section>;

  const list = Array.isArray(value) ? (value as unknown[]) : [];
  /** 逐项编辑的清单；[kinds] 是可以添加的种类。 */
  const items = (types: typeof MARK_FIELDS, kinds: string[], add: string, note: (kind: string) => ReactNode = () => null) => {
    const kindOf = (item: unknown) => (isJson(item) && String(item.kind) in types ? String(item.kind) : Object.keys(types)[0]);
    return <div className="space-y-2">
      {list.map((item, i) => <CollapsibleEditorItem key={i} title={`${i + 1}. ${t(`skin_editor.opt_${kindOf(item)}`)}`} defaultOpen={list.length === 1}
        actions={<ItemActions index={i} count={list.length} onMove={(delta) => { const next = [...list]; [next[i], next[i + delta]] = [next[i + delta], next[i]]; onChange(next); }}
          onRemove={() => onChange(list.length === 1 ? undefined : list.filter((_, at) => at !== i))} />}>
        {note(kindOf(item))}
        <Fields fields={types[kindOf(item)].fields} value={isJson(item) ? item : {}} context={context}
          onChange={(key, next) => onChange(list.map((old, at) => { if (at !== i || !isJson(old)) return old; const copy = { ...old, [key]: next }; if (next === undefined) delete copy[key]; return copy; }))} />
      </CollapsibleEditorItem>)}
      {kinds.length > 0 && <DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm"><Plus className="mr-1.5 h-4 w-4" />{t(`skin_editor.${add}`)}</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="start">{kinds.map((kind) => <DropdownMenuItem key={kind} onSelect={() => onChange([...list, { ...types[kind].initial, ...(kind === 'shape' ? { shape: firstShape } : {}) }])}>{t(`skin_editor.opt_${kind}`)}</DropdownMenuItem>)}</DropdownMenuContent>
      </DropdownMenu>}
    </div>;
  };
  const choice = (options: readonly string[]) => layout([keep, ...options.map(option)], status === KEEP ? KEEP : String(value), (next) => next);

  switch (property) {
    case 'place': return choice(PLACES);
    case 'spinner': return layout([keep, ...SPINNERS.map((name) => (name === 'rise' ? { ...option('letters'), value: name } : option(name))), { ...option('shape'), disabled: !hasShapes }], status === KEEP ? KEEP : isJson(value) ? 'shape' : String(value), (next) => (next === 'shape' ? { kind: next, shape: firstShape } : next),
      isJson(value) ? <Fields fields={spinnerFields(String(body.move))} value={body} context={context} onChange={patch} /> : noShapes);
    case 'symbol': return layout([keep, { ...custom, disabled: !hasShapes }], status === KEEP ? KEEP : 'custom', () => firstShape,
      status === KEEP ? noShapes : <Fields fields={[SHAPE]} value={{ shape: value }} context={context} onChange={(_, next) => onChange(next)} />);
    case 'thickness': return layout([keep, custom], status === KEEP ? KEEP : 'custom', () => 4,
      status !== KEEP && <NumberInput label={label} value={value} min={1} max={16} fallback={4} onChange={onChange} />);
    case 'blur': return layout([keep, custom], status === KEEP ? KEEP : 'custom', () => 12,
      status !== KEEP && <NumberInput label={label} value={value} min={0} max={32} fallback={12} onChange={onChange} />);
    case 'label': return layout([keep, custom], status === KEEP ? KEEP : 'custom', () => (part === 'sign.new' ? SIGN_LABEL_INITIAL : { text: 'LOADING' }),
      status !== KEEP && <Fields fields={part === 'sign.new' ? SIGN_FIELDS : LABEL_FIELDS} value={typeof value === 'string' ? { text: value } : body} context={context} onChange={(key, next) => {
        const copy: Json = { ...(typeof value === 'string' ? { text: value } : body), [key]: next }; if (next === undefined) delete copy[key]; onChange(copy); }} />);
    case 'motion': return layout([keep, ...motionsOf(part).map(option)], status === 'custom' ? String(body.kind) : KEEP,
      (next) => ({ kind: next }),
      status === 'custom' && <>
        <Fields fields={motionFields(part, body.kind as SkinMotion['kind'])} value={body} context={context} onChange={patch} />
        {NOTED_MOTIONS.includes(String(body.kind)) && <p className="text-xs text-muted-foreground">{t(`skin_editor.${body.kind}_note`)}</p>}</>);
    case 'frame': return layout([keep, ...FRAMES.map(option)], status === 'custom' ? String(body.kind) : KEEP,
      (next) => ({ ...body, kind: next, ...(body.src === undefined && firstImage ? { src: firstImage } : {}) }),
      status === 'custom' && <><Fields fields={frameFields(String(body.kind))} value={body} context={context} onChange={patch} />
        <p className="text-xs text-muted-foreground">{t('skin_editor.frame_note')}</p></>);
    case 'effects': {
      const used = new Set(list.map((item) => isJson(item) && item.kind));
      return layout([keep, custom], status === 'custom' ? 'custom' : KEEP, () => [EFFECT_FIELDS.particles.initial],
        status === 'custom' && items(EFFECT_FIELDS, effectsOf(part).filter((kind) => !used.has(kind)), 'add_effect',
          (kind) => (kind === 'drift' || kind === 'sweep') && <p className="mb-3 text-xs text-muted-foreground">{t(`skin_editor.${kind}_note`)}</p>));
    }
    case 'fill': {
      const gradient = isJson(value) && 'from' in value;
      return layout([keep, none, option('solid'), option('gradient')], status === 'custom' ? (gradient ? 'gradient' : 'solid') : status,
        (next) => (next === 'gradient' ? { from: '$primary', to: '$card', angle: 180 } : gradient ? body.from : '$card'),
        status === 'custom' && (gradient ? <Fields fields={GRADIENT_FIELDS} value={body} context={context} onChange={patch} />
          : <ColorInput label={t('skin_editor.field_color')} value={value} context={context} onChange={onChange} />));
    }
    case 'iconSize': {
      const [min, max, fallback] = NAV_SIZES.icon;
      return layout([keep, custom], status === KEEP ? KEEP : 'custom', () => fallback,
        status !== KEEP && <NumberInput label={label} value={value} min={min} max={max} fallback={fallback} onChange={onChange} />);
    }
    case 'iconColor':
    case 'accent':
    case 'text': return layout([keep, custom], status === KEEP ? KEEP : 'custom', () => '$foreground',
      status !== KEEP && <ColorInput compact={navigation} label={navigation ? `${label} · ${t('skin_editor.field_color')}` : t('skin_editor.field_color')} value={value} context={context} onChange={onChange} />);
    case 'border': return layout([keep, none, custom], status, () => ({ color: '$border', width: 1 }),
      status === 'custom' && <Fields fields={BORDER_FIELDS} value={{ color: '$border', ...body }} context={context} onChange={patch} />);
    case 'shadow': return layout([keep, none, custom], status, () => ({ color: '#00000040', x: 0, y: 4, blur: 12 }),
      status === 'custom' && <Fields fields={SHADOW_FIELDS} value={body} context={context} onChange={patch} />);
    case 'shape': {
      const style = status === KEEP ? KEEP : String(body.style ?? 'round');
      const sizes = Array.isArray(body.size) && body.size.length === 4 ? (body.size as unknown[]) : [0, 1, 2, 3].map(() => body.size ?? 0);
      const edges = Array.isArray(body.slice) && body.slice.length === 4 ? (body.slice as unknown[]) : [12, 12, 12, 12];
      if (style === 'custom') return layout([keep, option('round'), option('cut'), option('pill'), { value: style, label: t('skin_editor.opt_shape') }], style, (next) => (next === 'pill' ? { style: next } : { style: next, size: 8 }), <>
        <Fields fields={PLATE_FIELDS} value={body} context={context} onChange={patch} />
        <div className="grid grid-cols-4 gap-2">{edges.map((edge, i) => <div key={i} className="space-y-1.5"><Label className="text-xs">{t(`skin_editor.opt_${['top', 'right', 'bottom', 'left'][i]}`)}</Label>
          <NumberInput label={`${label} · ${t(`skin_editor.field_slice_${i}`)}`} value={edge} min={0} max={200} fallback={12} onChange={(next) => patch('slice', edges.map((item, at) => (at === i ? next : item)))} /></div>)}</div>
        <p className="text-xs text-muted-foreground">{t('skin_editor.plate_note')}</p></>);
      return layout([keep, option('round'), option('cut'), option('pill'), { value: 'custom', label: t('skin_editor.opt_shape'), disabled: !hasShapes }], style,
        (next) => (next === 'custom' ? { style: next, shape: firstShape } : next === 'pill' ? { style: next } : { style: next, size: body.size ?? 8 }),
        (style === 'round' || style === 'cut') && <div className="grid grid-cols-4 gap-2">{(['tl', 'tr', 'br', 'bl'] as const).map((corner, i) => <div key={corner} className="space-y-1.5">
          <Label className="text-xs">{t(`skin_editor.opt_${corner}`)}</Label>
          <NumberInput label={`${label} · ${t(`skin_editor.opt_${corner}`)}`} value={sizes[i]} min={0} max={32} fallback={0} onChange={(next) => {
            const all = sizes.map((size, at) => (at === i ? next : Number(size) || 0));
            patch('size', all.every((size) => size === all[0]) ? all[0] : all);
          }} /></div>)}</div>);
    }
    case 'texture': {
      const kind = String(body.kind ?? '');
      return layout([keep, none, ...Object.keys(TEXTURE_SIZES).map(option), { ...option('image'), disabled: !hasImages }, { ...option('shape'), disabled: !hasShapes }], status === 'custom' ? kind : status,
        (next) => (next === 'image' ? { kind: next, src: firstImage, scale: 1 } : next === 'shape' ? { kind: next, shape: firstShape, color: body.color ?? '$foreground/10' } : { kind: next, color: body.color ?? '$foreground/10' }),
        status === 'custom' && <Fields fields={textureFields(kind)} value={body} context={context} onChange={patch} />);
    }
    case 'image': {
      const slice = Array.isArray(body.slice) ? (body.slice as unknown[]) : [0, 0, 0, 0];
      return layout([keep, none, { ...custom, disabled: !hasImages }], status, () => ({ src: firstImage, slice: [16, 16, 16, 16], scale: 1 }), <>
        {status !== 'custom' && !hasImages && <p className="text-xs text-muted-foreground">{t('skin_editor.no_images')}</p>}
        {status === 'custom' && <>
          <ImageChoice label={label} value={body.src} images={context.images} onChange={(next) => patch('src', next)} />
          <div className="grid gap-3 sm:grid-cols-2">{slice.map((edge, i) => <div key={i} className="space-y-1.5"><Label>{t(`skin_editor.field_slice_${i}`)}</Label>
            <NumberInput label={`${label} · ${t(`skin_editor.field_slice_${i}`)}`} value={edge} min={0} max={512} fallback={0} onChange={(next) => patch('slice', slice.map((item, at) => (at === i ? next : item)))} /></div>)}
            <div className="space-y-1.5"><Label>{t('skin_editor.field_scale')}</Label><NumberInput label={`${label} · ${t('skin_editor.field_scale')}`} value={body.scale} min={1} max={4} step={0.5} fallback={1} onChange={(next) => patch('scale', next)} /></div>
          </div>
        </>}
      </>);
    }
    case 'marks': return layout([keep, none, custom], status, () => [MARK_FIELDS.bar.initial],
      status === 'custom' && items(MARK_FIELDS, list.length < MAX_MARKS ? markKinds(part, hasShapes) : [], 'add_mark'));
    case 'pad': {
      const sides = Array.isArray(value) && value.length === 4 ? (value as unknown[]) : [0, 1, 2, 3].map(() => (typeof value === 'number' ? value : 0));
      return layout([keep, custom], status === KEEP ? KEEP : 'custom', () => [0, 0, 0, 12],
        status !== KEEP && <div className="grid grid-cols-4 gap-2">{(['top', 'right', 'bottom', 'left'] as const).map((side, i) => <div key={side} className="space-y-1.5"><Label className="text-xs">{t(`skin_editor.opt_${side}`)}</Label>
          <NumberInput label={`${label} · ${t(`skin_editor.opt_${side}`)}`} value={sides[i]} min={0} max={24} fallback={0} onChange={(next) => onChange(sides.map((item, at) => (at === i ? next : item)))} /></div>)}</div>);
    }
    case 'font': {
      const set = (key: string, next: unknown) => { const copy = { ...body, [key]: next }; if (next === undefined) delete copy[key]; onChange(Object.keys(copy).length ? copy : undefined); };
      const sizes = navigation ? NAV_SIZES[part] : undefined;
      const flag = (key: 'upper' | 'italic') => <div className="space-y-1.5"><Label>{t(`skin_editor.field_${key}`)}</Label>
        <Choice label={`${label} · ${t(`skin_editor.field_${key}`)}`} value={body[key] === undefined ? KEEP : body[key] ? 'on' : 'off'} options={[keep, { value: 'on', label: t('common.on') }, { value: 'off', label: t('common.off') }]}
          onChange={(next) => set(key, next === KEEP ? undefined : next === 'on')} /></div>;
      return <section className="space-y-3 border-t py-3 first:border-t-0"><Label>{label}</Label>
        <div className="grid gap-3 sm:grid-cols-2">
          {sizes && <>
            <div className="space-y-1.5"><Label>{t('skin_editor.field_face')}</Label>
              <Choice label={t('skin_editor.field_face')} value={String(body.face ?? KEEP)}
                options={[keep, ...NAV_FACES.map(option), ...context.fonts.map((name) => ({ value: `@${name}`, label: `@${name}` }))]}
                onChange={(next) => set('face', next === KEEP ? undefined : next)} /></div>
            <div className="space-y-1.5"><Label>{t('skin_editor.font_size')}</Label>
              <div className="flex gap-2"><Choice className="h-9 min-w-0 flex-1" label={t('skin_editor.font_size')} value={body.size === undefined ? KEEP : 'custom'} options={[keep, custom]}
                onChange={(next) => set('size', next === KEEP ? undefined : sizes[2])} />
                {body.size !== undefined && <NumberInput className="h-9 w-[4.5rem] shrink-0" label={t('skin_editor.font_size')} value={body.size} min={sizes[0]} max={sizes[1]} fallback={sizes[2]} onChange={(next) => set('size', next)} />}
              </div></div>
          </>}
          <div className="space-y-1.5"><Label>{t('skin_editor.field_weight')}</Label><Choice label={`${label} · ${t('skin_editor.field_weight')}`} value={body.weight === undefined ? KEEP : String(body.weight)}
            options={[keep, ...[400, 500, 600, 700, 800].map((weight) => ({ value: String(weight), label: String(weight) }))]} onChange={(next) => set('weight', next === KEEP ? undefined : Number(next))} /></div>
          <div className="space-y-1.5"><Label>{t('skin_editor.field_spacing')}</Label><NumberInput label={`${label} · ${t('skin_editor.field_spacing')}`} value={body.spacing} min={0} max={0.2} step={0.01} fallback={0} onChange={(next) => set('spacing', next || undefined)} /></div>
          {flag('upper')}{flag('italic')}
        </div>
      </section>;
    }
  }
}

export function SkinPartEditor({ part, state, value, context, onChange }: {
  part: EditablePart; state: SkinState | null; value: Json; context: FieldContext; onChange: (property: SkinProperty, value: unknown) => void;
}) {
  return <div>{partSpec(part).allows.filter((property) => !state || property !== 'motion').map((property) => <Property key={`${part}-${state}-${property}`} part={part} property={property} value={value[property]} state={state} context={context} onChange={(next) => onChange(property, next)} />)}</div>;
}
