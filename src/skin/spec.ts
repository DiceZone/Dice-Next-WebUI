/**
 * 皮肤规范（格式 1）。完整说明见 skins/SPEC.md。
 *
 * 皮肤只有数据，没有代码：WebUI 与 App 各自读取同一份 skin.json 并绘制。
 * 改动这里的零件、状态或默认值时，App 的 lib/skin 必须同步，
 * skins/vectors.json 会在两边的测试中核对解析结果是否一致。
 */

export const SKIN_FORMAT = 1;

export type SkinMode = 'light' | 'dark';
export const SKIN_MODES: readonly SkinMode[] = ['light', 'dark'];

/** 皮肤未给出的颜色使用面板默认值。 */
export const DEFAULT_COLORS = {
  light: {
    background: '#F6F7F9', foreground: '#252A37', card: '#FFFFFF', cardForeground: '#252A37',
    popover: '#FFFFFF', popoverForeground: '#252A37', primary: '#3A3DEE', primaryForeground: '#F8FAFC',
    secondary: '#F0F2F4', secondaryForeground: '#252A37', muted: '#F0F2F4', mutedForeground: '#6B7280',
    accent: '#EEEFF2', accentForeground: '#252A37', destructive: '#EF4444', destructiveForeground: '#F8FAFC',
    border: '#DFE2E7', input: '#D1D4DC', ring: '#3A3DEE',
    sidebar: '#FFFFFF', success: '#22C55E', warning: '#F59E0B', info: '#3B82F6',
  },
  dark: {
    background: '#13151B', foreground: '#EBECEF', card: '#1A1D23', cardForeground: '#EBECEF',
    popover: '#1E2229', popoverForeground: '#EBECEF', primary: '#5659F0', primaryForeground: '#0F172A',
    secondary: '#272B34', secondaryForeground: '#EBECEF', muted: '#272B34', mutedForeground: '#9DA3AF',
    accent: '#2C303A', accentForeground: '#EBECEF', destructive: '#7F1D1D', destructiveForeground: '#F8FAFC',
    border: '#31353F', input: '#3E4451', ring: '#5659F0',
    sidebar: '#1A1D23', success: '#22C55E', warning: '#F59E0B', info: '#3B82F6',
  },
} as const satisfies Record<SkinMode, Record<string, string>>;

/** primaryText 是强调文字与图标的颜色，未填写时等于 primary。 */
export type SkinColorKey = keyof (typeof DEFAULT_COLORS)['light'] | 'primaryText';
export const SKIN_COLOR_KEYS: readonly SkinColorKey[] = [
  ...(Object.keys(DEFAULT_COLORS.light) as SkinColorKey[]), 'primaryText',
];
export type SkinPalette = Record<SkinColorKey, string>;

export type SkinState = 'hover' | 'selected' | 'pressed' | 'focus' | 'disabled';
/** 由低到高：同时处于多个状态时，以排在后面的为准。 */
export const SKIN_STATES: readonly SkinState[] = ['hover', 'selected', 'pressed', 'focus', 'disabled'];

/** 零件可以更改的内容。 */
export type SkinProperty = 'fill' | 'text' | 'border' | 'shape' | 'image' | 'texture' | 'marks' | 'shadow' | 'font' | 'pad';
/** 有独立外框的元件。 */
const BOX = ['fill', 'text', 'border', 'shape', 'image', 'texture', 'marks', 'shadow', 'font'] as const;
/** 占满一条边或一整行的区域，外形由布局决定；border 只改分隔线颜色。 */
const FLAT = ['fill', 'text', 'border', 'texture', 'marks', 'font'] as const;
/** 页首：页面标题与说明所在的区域，不含右侧按钮。 */
const HEADER = ['fill', 'border', 'shape', 'image', 'texture', 'marks', 'pad'] as const;
/** 标题可以加内距，给色条留出位置。 */
const TITLE = ['fill', 'text', 'shape', 'texture', 'marks', 'font', 'pad'] as const;
const BUTTON = ['hover', 'pressed', 'focus', 'disabled'] as const;

interface PartSpec { allows: readonly SkinProperty[]; states: readonly SkinState[] }

/**
 * 零件清单。`button` 与 `badge` 是分组：`button.primary` 未填写的内容取自 `button`。
 */
export const SKIN_PARTS = {
  page: { allows: FLAT, states: [] },
  sidebar: { allows: FLAT, states: [] },
  topbar: { allows: FLAT, states: [] },
  'nav.item': { allows: BOX, states: ['hover', 'selected', 'pressed', 'focus'] },
  'page.header': { allows: HEADER, states: [] },
  'page.title': { allows: TITLE, states: [] },
  'section.title': { allows: TITLE, states: [] },
  card: { allows: BOX, states: [] },
  row: { allows: FLAT, states: ['hover', 'pressed'] },
  'button.primary': { allows: BOX, states: BUTTON },
  'button.secondary': { allows: BOX, states: BUTTON },
  'button.outline': { allows: BOX, states: BUTTON },
  'button.ghost': { allows: BOX, states: BUTTON },
  'button.destructive': { allows: BOX, states: BUTTON },
  input: { allows: BOX, states: ['hover', 'focus', 'disabled'] },
  switch: { allows: BOX, states: ['selected', 'focus', 'disabled'] },
  'switch.thumb': { allows: BOX, states: ['selected', 'disabled'] },
  checkbox: { allows: BOX, states: ['hover', 'selected', 'focus', 'disabled'] },
  tabs: { allows: BOX, states: [] },
  'tabs.item': { allows: BOX, states: ['hover', 'selected', 'focus', 'disabled'] },
  'badge.neutral': { allows: BOX, states: [] },
  'badge.primary': { allows: BOX, states: [] },
  'badge.success': { allows: BOX, states: [] },
  'badge.warning': { allows: BOX, states: [] },
  'badge.danger': { allows: BOX, states: [] },
  'badge.info': { allows: BOX, states: [] },
  dialog: { allows: BOX, states: [] },
  menu: { allows: BOX, states: [] },
  'menu.item': { allows: BOX, states: ['hover', 'selected', 'disabled'] },
  tooltip: { allows: BOX, states: [] },
  toast: { allows: BOX, states: [] },
  progress: { allows: BOX, states: [] },
  'progress.bar': { allows: BOX, states: [] },
  'table.header': { allows: FLAT, states: [] },
  'table.row': { allows: FLAT, states: ['hover', 'selected'] },
} as const satisfies Record<string, PartSpec>;

export type SkinPart = keyof typeof SKIN_PARTS;
export const SKIN_PART_NAMES = Object.keys(SKIN_PARTS) as SkinPart[];
/** 分组：只用来被同名零件继承，自身不对应界面元素。 */
export const SKIN_GROUPS: readonly string[] = ['button', 'badge'];

export type Side = 'left' | 'right' | 'top' | 'bottom';
export type Corner = 'tl' | 'tr' | 'br' | 'bl';

export interface SkinGradient { from: string; to: string; angle: number }
export interface SkinBorder { color: string; width: number }
export interface SkinShape { style: 'round' | 'cut' | 'pill'; corners: [number, number, number, number] }
export interface SkinImage { src: string; slice: [number, number, number, number]; scale: number }
export type SkinPattern = 'dots' | 'grid' | 'stripes' | 'cross' | 'checker' | 'contour' | 'halftone';
/** 各种底纹的 [最小, 最大, 默认] 大小。 */
export const TEXTURE_SIZES: Record<SkinPattern, readonly [number, number, number]> = {
  dots: [3, 64, 12], grid: [3, 64, 12], stripes: [3, 64, 12], cross: [8, 96, 32], checker: [3, 64, 12],
  contour: [200, 1200, 640], halftone: [4, 24, 8],
};
/** 半调网点由边缘向内逐行缩小的行数。 */
export const HALFTONE_ROWS = 14;
export type SkinTexture =
  | { kind: Exclude<SkinPattern, 'halftone'>; color: string; size: number }
  | { kind: 'halftone'; color: string; size: number; side: 'top' | 'bottom' }
  | { kind: 'image'; src: string; scale: number };
export interface SkinTextMark {
  kind: 'text'; text: string; at: Corner; size: number; color: string;
  /** 描边粗细；0 为实心。 */
  outline: number;
  /** 字母宽度的倍率。 */
  stretch: number;
  spacing: number; italic: boolean; rotate: 0 | 90 | -90;
  /** 与所在角的距离。 */
  x: number; y: number;
}
export type SkinMark =
  | { kind: 'bar'; side: Side; align: 'start' | 'center' | 'end'; size: number; length: number; pattern: 'solid' | 'stripes' | 'checker'; color: string }
  | { kind: 'corner'; at: Corner; size: number; color: string }
  | { kind: 'bracket'; at: Corner; size: number; width: number; inset: number; color: string }
  | SkinTextMark;
export const MAX_MARKS = 8;
/** 装饰文字里代表当前页面英文名称的写法，只能用在 page.header。 */
export const PAGE_NAME = '{page}';
/** 装饰文字可以使用的字符；其余字符会被去掉。 */
export const TEXT_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#%&()+-./:<>?[]_|'*= ";
export interface SkinShadow { color: string; x: number; y: number; blur: number }
export interface SkinFont { weight?: number; spacing?: number; upper?: boolean; italic?: boolean }

/** 一个零件在某个明暗模式、某个状态下的完整外观；颜色都已换算为 #RRGGBBAA。 */
export interface SkinBox {
  fill?: string | SkinGradient | null;
  text?: string;
  border?: SkinBorder | null;
  shape?: SkinShape;
  image?: SkinImage | null;
  texture?: SkinTexture | null;
  marks?: SkinMark[] | null;
  shadow?: SkinShadow | null;
  font?: SkinFont;
  pad?: [number, number, number, number];
}

export interface Skin {
  format: number;
  id: string;
  name: Record<string, string>;
  version: string;
  author: string;
  description: Record<string, string>;
  /** 只提供一种时，皮肤固定使用该明暗模式。 */
  modes: SkinMode[];
  colors: Record<SkinMode, SkinPalette>;
  parts: Partial<Record<SkinPart, Record<SkinMode, { normal: SkinBox; states: Partial<Record<SkinState, SkinBox>> }>>>;
}

export interface SkinIssue { level: 'error' | 'warning'; path: string; code: string; detail?: string }
