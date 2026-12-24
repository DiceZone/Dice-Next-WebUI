import type { SkinSource } from './pack';
import {
  DICE, DRIFTS, DRIVE_SPEED, FACES, grows, HOP_NEXT, MOTION_GROW, MOTION_SECONDS, motionColor, NAMED_PARTS, PARTICLES, SKIN_COLOR_KEYS, SKIN_FORMAT, SKIN_PART_NAMES, SKIN_PARTS, SPIN_MOVES, SPIN_SECONDS, SPOTS, SWEEP_EDGES, TEXTURE_SIZES, type Skin, type SkinIssue, type SkinMode, type SkinMotion, type SkinPart, type SkinProperty, type SkinState,
} from './spec';

/** 皮肤编辑器读写 skin.json 原文的方法。原文里不认识的内容一律保留。 */

export type Json = Record<string, unknown>;
export const isJson = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

export type EditablePart = SkinPart | 'button' | 'badge';
const GROUPS: Record<'button' | 'badge', { allows: readonly SkinProperty[]; states: readonly SkinState[] }> = {
  button: SKIN_PARTS['button.primary'], badge: SKIN_PARTS['badge.neutral'],
};
/** 分组排在同类元件之前。 */
export const EDITABLE_PARTS: EditablePart[] = SKIN_PART_NAMES.flatMap((part): EditablePart[] =>
  (part === 'button.primary' ? ['button', part] : part === 'badge.neutral' ? ['badge', part] : [part]));
export const partSpec = (part: EditablePart): { allows: readonly SkinProperty[]; states: readonly SkinState[] } =>
  (part === 'button' || part === 'badge' ? GROUPS[part] : SKIN_PARTS[part]);
export const isGroup = (part: EditablePart): boolean => part in GROUPS;
/** 翻译键不能含有点号。 */
export const partKey = (part: string): string => `part_${part.replace('.', '_')}`;

export function getIn(value: unknown, path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((at, key) => (at && typeof at === 'object' ? (at as Json)[key] : undefined), value);
}
/** 返回改动后的副本；value 为 undefined 时删除该项，并清掉因此变空的上级。 */
export function setIn<T>(target: T, [key, ...rest]: readonly (string | number)[], value: unknown): T {
  const copy = (Array.isArray(target) ? [...target] : isJson(target) ? { ...target } : {}) as Json;
  const next = rest.length ? setIn(copy[key], rest, value) : value;
  const emptied = value === undefined && isJson(next) && !Object.keys(next).length;
  if (next === undefined || emptied) delete copy[key]; else copy[key] = next;
  return copy as T;
}

export type Field =
  | { key: string; kind: 'text' }
  /** 没有填写时使用的颜色与开关状态，栏位会照此显示。 */
  | { key: string; kind: 'color'; fallback?: string; label?: string }
  | { key: string; kind: 'flag'; fallback?: boolean }
  /** 每行一句。 */
  | { key: string; kind: 'lines' }
  | { key: string; kind: 'number'; min: number; max: number; step?: number; fallback: number; label?: string }
  /** custom 时另外列出皮肤自带的图形或字体，值写成“@名称”。 */
  | { key: string; kind: 'choice'; options: readonly string[]; fallback: string; label?: string; custom?: 'shapes' | 'fonts' }
  /** 自带图形的多选。 */
  | { key: string; kind: 'shapes' }
  | { key: string; kind: 'image'; optional?: boolean };
const number = (key: string, min: number, max: number, fallback: number, step = 1): Field => ({ key, kind: 'number', min, max, fallback, step });
/** 以百分比表示的位置。 */
const percent = (key: 'x' | 'y', min: number, max: number, fallback: number): Field => ({ key, kind: 'number', min, max, fallback, label: `${key}_percent` });
const choice = (key: string, options: readonly string[], fallback: string): Field => ({ key, kind: 'choice', options, fallback });
/** 字形：附带的几种，或皮肤自带的字体。 */
const face = (options: readonly string[], fallback: string): Field => ({ key: 'face', kind: 'choice', options, fallback, custom: 'fonts' });
/** 皮肤自带的图形。 */
export const SHAPE: Field = { key: 'shape', kind: 'choice', options: [], fallback: '', label: 'figure', custom: 'shapes' };
const color = (key = 'color', fallback?: string): Field => ({ key, kind: 'color', fallback });
const flag = (key: string, fallback = false): Field => ({ key, kind: 'flag', fallback });
/** 移动的方向。 */
const toward = (options: readonly string[]): Field => ({ key: 'to', kind: 'choice', options, fallback: 'left', label: 'direction' });
const SIDES = ['left', 'right'] as const;
const CORNERS = ['tl', 'tr', 'br', 'bl'] as const;

export const MARK_FIELDS: Record<string, { fields: Field[]; initial: Json }> = {
  bar: { fields: [choice('side', ['left', 'right', 'top', 'bottom'], 'left'), choice('align', ['start', 'center', 'end'], 'center'),
    number('size', 1, 16, 3), number('length', 5, 100, 100), choice('pattern', ['solid', 'stripes', 'checker'], 'solid'), color()],
  initial: { kind: 'bar', side: 'left', align: 'center', size: 3, length: 60, color: '$primary' } },
  corner: { fields: [choice('at', CORNERS, 'br'), number('size', 2, 32, 8), color()], initial: { kind: 'corner', at: 'br', size: 8, color: '$primary' } },
  bracket: { fields: [choice('at', CORNERS, 'tl'), number('size', 4, 48, 12), number('width', 1, 6, 2), number('inset', 0, 24, 0), color()],
    initial: { kind: 'bracket', at: 'tl', size: 12, width: 2, color: '$primary' } },
  dots: { fields: [choice('at', CORNERS, 'tr'), number('size', 4, 24, 8), number('rows', 6, 60, 28), color()], initial: { kind: 'dots', at: 'tr', color: '$foreground/25' } },
  shape: { fields: [SHAPE, { key: 'at', kind: 'choice', options: SPOTS, fallback: 'br', label: 'spot' }, number('size', 4, 800, 32), number('rotate', -180, 180, 0), number('x', -400, 400, 0), number('y', -400, 400, 0), number('outline', 0, 12, 0, 0.5), color()],
    initial: { kind: 'shape', at: 'br', size: 32, color: '$primary' } },
  text: { fields: [{ key: 'text', kind: 'text' }, face(FACES, 'bold'), choice('at', CORNERS, 'br'), number('size', 6, 160, 24), number('outline', 0, 4, 0, 0.5), number('stretch', 0.5, 1.6, 1, 0.05),
    number('spacing', 0, 1, 0, 0.01), choice('rotate', ['0', '90', '-90'], '0'), number('x', -64, 64, 0), number('y', -64, 64, 0), flag('italic'), color()],
  initial: { kind: 'text', text: 'DICE!NEXT', at: 'br', size: 24, color: '$foreground/12' } },
  index: { fields: [choice('at', CORNERS, 'tr'), number('size', 24, 200, 72), number('x', -64, 64, 0), number('y', -64, 64, 0), { key: 'label', kind: 'text' }, face(['bold'], 'bold'), color(), color('ink')],
    initial: { kind: 'index', at: 'tr', size: 72, color: '$primary', ink: '$foreground', label: 'DICE!NEXT' } },
};
/** 只有页首与登录页有页面名称与页码；没有自带图形时不能添加图形。 */
export const markKinds = (part: EditablePart, shapes: boolean): string[] => Object.keys(MARK_FIELDS).filter((kind) => (kind === 'index' ? NAMED_PARTS.includes(part) : kind !== 'shape' || shapes));
export const EFFECT_FIELDS: Record<string, { fields: Field[]; initial: Json }> = {
  bands: { fields: [{ key: 'text', kind: 'text' }, { key: 'lines', kind: 'lines' }, face(['bold'], 'bold'), number('size', 48, 640, 120), number('speed', 2, 60, 14), number('angle', -45, 45, 14), toward(SIDES), flag('figures', true), { key: 'shapes', kind: 'shapes' }, color()],
    initial: { kind: 'bands', text: 'DICE!NEXT', color: '$foreground/8' } },
  sweep: { fields: [number('seconds', 0.4, 2, 0.8, 0.1), toward(SIDES), choice('edge', SWEEP_EDGES, 'arrow'), number('stripes', 0, 40, 0), number('angle', 0, 180, 40),
    color(), color('next', '$primary'), color('last', '$background'), flag('name', true), face(['bold'], 'bold'), color('band', '#000000'), { key: 'ink', kind: 'color', fallback: '#FFFFFF', label: 'name_ink' }],
  initial: { kind: 'sweep', color: '$primary', next: '$secondary', last: '$background', stripes: 8 } },
  drift: { fields: [toward(DRIFTS), number('speed', 2, 60, 8)], initial: { kind: 'drift', to: 'left', speed: 8 } },
  particles: { fields: [choice('style', PARTICLES, 'float'), { key: 'shape', kind: 'choice', options: ['dot', 'square'], fallback: 'dot', custom: 'shapes' }, number('size', 1, 40, 2, 0.5), number('count', 5, 150, 40), number('speed', 2, 120, 16), color()],
    initial: { kind: 'particles', style: 'float', color: '$primary/40' } },
  marquee: { fields: [{ key: 'text', kind: 'text' }, face(['bold'], 'bold'), number('size', 60, 640, 220), number('stretch', 0.5, 1.6, 1, 0.05), percent('y', -50, 150, 100), toward(SIDES), number('speed', 2, 60, 14), color()],
    initial: { kind: 'marquee', text: 'DICE!NEXT', color: '$foreground/5' } },
  figure: { fields: [choice('shape', DICE, 'all'), number('size', 120, 900, 480), percent('x', 0, 100, 50), percent('y', 0, 100, 50), number('seconds', 8, 90, 24), color()],
    initial: { kind: 'figure', shape: 'all', color: '$foreground/60' } },
};
/** 元件动效可以更改的内容。 */
export function motionFields(part: EditablePart, kind: SkinMotion['kind']): Field[] {
  const speed = kind === 'drive', tab = kind === 'pop' && part === 'tabs.item';
  return [
    ...(kind === 'wipe' || kind === 'tip' || part === 'sign.alert' ? [] : [color('color', motionColor(kind))]),
    ...(part === 'sign.new' ? [color('next', HOP_NEXT)] : []),
    number('seconds', 0.2, 6, MOTION_SECONDS[kind], 0.05),
    ...((kind === 'pop' || kind === 'drive') && grows(part) ? [number('grow', 0, 15, MOTION_GROW[tab ? 'tab' : 'button'], 0.5)] : []),
    ...(speed ? [number('speed', 4, 120, DRIVE_SPEED.words), flag('words', true), face(['bold'], 'bold')] : []),
    ...(tab ? [flag('plate', true), flag('caps', true)] : []),
  ];
}
/** 登录卡片的外框与图案。 */
export const frameFields = (kind: string): Field[] => [{ key: 'width', kind: 'number', min: 480, max: 960, fallback: 704, step: 8, label: 'card_width' }, ...(kind === 'reel' ? [{ key: 'text', kind: 'text' } as Field, face(['bold'], 'bold'), color('color', '#262626'), flag('vents', true), flag('arrow', true)] : []),
  { key: 'src', kind: 'image', optional: true }, number('size', 120, 800, 420), number('x', -400, 400, -96), number('y', -400, 400, -104), number('rotate', -45, 45, 0)];
/** “有新版本”的文字；大小由所在位置决定。 */
export const SIGN_FIELDS: Field[] = [{ key: 'text', kind: 'text' }, face(['bold', 'mono'], 'bold'), number('stretch', 0.5, 1.6, 1, 0.05), number('spacing', 0, 1, 0, 0.01), flag('italic')];
/** 载入动画下方的文字。 */
export const LABEL_FIELDS: Field[] = [{ key: 'text', kind: 'text' }, face(FACES, 'line'), number('size', 6, 32, 9), number('stretch', 0.5, 1.6, 1, 0.05),
  number('spacing', 0, 1, 0.32, 0.01), number('outline', 0, 2, 0, 0.5), flag('italic')];
export const textureFields = (kind: string): Field[] => (kind === 'image'
  ? [{ key: 'src', kind: 'image' }, choice('fit', ['tile', 'cover'], 'tile'), number('scale', 1, 4, 1, 0.5)]
  : kind === 'shape' ? [SHAPE, number('size', 6, 400, 32), number('gap', 0, 400, 16), number('rotate', -180, 180, 0), flag('stagger', true), color()]
  : [number('size', ...(TEXTURE_SIZES[kind as keyof typeof TEXTURE_SIZES] ?? [3, 64, 12])), ...(kind === 'halftone' ? [choice('side', ['bottom', 'top'], 'bottom')] : []), color()]);
/** 自带图形作为载入动画。 */
export const spinnerFields = (move: string): Field[] => [SHAPE, choice('move', SPIN_MOVES, 'spin'), number('size', 12, 240, 48), number('seconds', 0.2, 6, SPIN_SECONDS[move as (typeof SPIN_MOVES)[number]] ?? SPIN_SECONDS.spin, 0.05)];
/** 自带图形作为元件外形；四边不拉伸的部分另外填写。 */
export const PLATE_FIELDS: Field[] = [SHAPE, { key: 'height', kind: 'number', min: 8, max: 400, fallback: 40, label: 'plate_height' }];
export const GRADIENT_FIELDS: Field[] = [color('from'), color('to'), number('angle', 0, 360, 180)];
export const BORDER_FIELDS: Field[] = [number('width', 0.5, 4, 1, 0.5), color()];
export const SHADOW_FIELDS: Field[] = [number('x', -16, 16, 0), number('y', -16, 16, 0), number('blur', 0, 48, 0), color()];

/* ── 颜色写法 ─────────────────────────────────────────────── */

export interface ColorValue { token: string | null; hex: string; opacity: number }
export function readColor(value: unknown): ColorValue {
  if (typeof value === 'string') {
    const token = /^\$([a-zA-Z]+)(?:\/(\d{1,3}))?$/.exec(value);
    if (token && (SKIN_COLOR_KEYS as readonly string[]).includes(token[1])) return { token: token[1], hex: '#000000', opacity: Math.min(100, Number(token[2] ?? 100)) };
    if (/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value))
      return { token: null, hex: value.slice(0, 7).toUpperCase(), opacity: value.length === 9 ? Math.round((Number.parseInt(value.slice(7), 16) / 255) * 100) : 100 };
  }
  return { token: null, hex: '#808080', opacity: 100 };
}
export const writeColor = ({ token, hex, opacity }: ColorValue): string => {
  if (token) return opacity === 100 ? `$${token}` : `$${token}/${opacity}`;
  return opacity === 100 ? hex.toUpperCase() : `${hex}${Math.round((opacity / 100) * 255).toString(16).padStart(2, '0')}`.toUpperCase();
};

/* ── 皮肤 ────────────────────────────────────────────────── */

export const blankSource = (name: string): SkinSource =>
  ({ manifest: { format: SKIN_FORMAT, id: 'my-skin', name: { 'zh-Hans': name }, version: '1.0.0', author: '', colors: { light: {}, dark: {} }, parts: {} }, images: {}, css: '' });

/** 在已有的标识后面加上序号，直到不重复。 */
export function freeId(id: string, taken: readonly string[]): string {
  const base = id.replace(/-\d+$/, '').slice(0, 40);
  for (let i = 1; ; i++) { const next = i === 1 ? base : `${base}-${i}`; if (!taken.includes(next)) return next; }
}

/** 让某个元件平时就显示指定状态的外观，方便在预览里查看悬停、按下等效果。 */
export function showState(skin: Skin, part: EditablePart, state: SkinState | null): Skin {
  if (state !== 'hover' && state !== 'pressed' && state !== 'focus' && state !== 'scrolled') return skin;
  const parts = { ...skin.parts };
  for (const name of SKIN_PART_NAMES) {
    const entry = parts[name];
    if (!entry || (name !== part && !(isGroup(part) && name.startsWith(`${part}.`)))) continue;
    const show = (mode: SkinMode) => ({ normal: entry[mode].states[state] ?? entry[mode].normal, states: {} });
    parts[name] = { light: show('light'), dark: show('dark') };
  }
  return { ...skin, parts };
}

export type IssueTarget = { tab: 'info' } | { tab: 'images' } | { tab: 'colors'; mode: SkinMode } | { tab: 'parts'; part: EditablePart; state: SkinState | null };
/** 问题对应到编辑器里的位置；对应不到时返回 null。 */
export function issueTarget({ path }: SkinIssue): IssueTarget | null {
  if (path === 'id' || path === 'name' || path === 'format') return { tab: 'info' };
  if (path.startsWith('images/') || /^(?:shapes|fonts)(?:\.|$)/.test(path)) return { tab: 'images' };
  const colors = /^colors(?:\.(light|dark))?/.exec(path);
  if (colors) return { tab: 'colors', mode: (colors[1] as SkinMode | undefined) ?? 'light' };
  // 名称里含点号，取最长的一个。
  const part = path.startsWith('parts.') ? EDITABLE_PARTS.filter((name) => path === `parts.${name}` || path.startsWith(`parts.${name}.`)).sort((a, b) => b.length - a.length)[0] : undefined;
  if (!part) return null;
  const state = /\.states\.([a-z]+)/.exec(path)?.[1] as SkinState | undefined;
  return { tab: 'parts', part, state: state && partSpec(part).states.includes(state) ? state : null };
}
export const issueKey = (code: string): string => `issue_${code.startsWith('unknown_') ? 'unknown' : code === 'not_object' ? 'value' : code}`;
/** 连接多个完整句子：英文之间留空格，中文与日文之间不留。 */
export const joinSentences = (parts: string[]): string => parts.join(' ').replace(/。 /g, '。');
