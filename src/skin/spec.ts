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

/**
 * 未填写时沿用另一个颜色，排在后面的可以引用前面的。primaryText 是强调文字与图标的颜色；
 * load 三项是占用率的进度条与折线，依次为低于 70%、低于 90%、90% 以上；chart 三项是其余折线。
 */
export const COLOR_FALLBACKS = {
  primaryText: 'primary', loadLow: 'success', loadMedium: 'warning', loadHigh: 'destructive',
  chart1: 'primaryText', chart2: 'info', chart3: 'warning',
} as const;
export type SkinColorKey = keyof (typeof DEFAULT_COLORS)['light'] | keyof typeof COLOR_FALLBACKS;
export const SKIN_COLOR_KEYS: readonly SkinColorKey[] = [...Object.keys(DEFAULT_COLORS.light), ...Object.keys(COLOR_FALLBACKS)] as SkinColorKey[];
export type SkinPalette = Record<SkinColorKey, string>;

export type SkinState = 'hover' | 'selected' | 'pressed' | 'focus' | 'disabled' | 'scrolled';
/** 由低到高：同时处于多个状态时，以排在后面的为准。 */
export const SKIN_STATES: readonly SkinState[] = ['hover', 'selected', 'pressed', 'focus', 'disabled', 'scrolled'];

/** 零件可以更改的内容。 */
export type SkinProperty = 'fill' | 'text' | 'border' | 'shape' | 'image' | 'texture' | 'marks' | 'shadow' | 'font' | 'pad'
  | 'place' | 'thickness' | 'spinner' | 'label' | 'effects' | 'motion' | 'blur';
/** 有独立外框的元件。 */
const BOX = ['fill', 'text', 'border', 'shape', 'image', 'texture', 'marks', 'shadow', 'font'] as const;
/** 占满一条边或一整行的区域，外形由布局决定；border 只改分隔线颜色。 */
const FLAT = ['fill', 'text', 'border', 'texture', 'marks', 'font'] as const;
/** 页首：页面标题与说明所在的区域，不含右侧按钮。 */
const HEADER = ['fill', 'border', 'shape', 'image', 'texture', 'marks', 'pad'] as const;
/** 标题可以加内距，给色条留出位置。 */
const TITLE = ['fill', 'text', 'shape', 'texture', 'marks', 'font', 'pad'] as const;
const BUTTON = ['hover', 'pressed', 'focus', 'disabled'] as const;
/** 可以带有动效的元件。 */
const ACTIVE = [...BOX, 'motion'] as const;
/** 登录页的背景。启用后不再显示面板默认的光晕。 */
const LOGIN = ['fill', 'texture', 'marks', 'place', 'effects'] as const;

interface PartSpec { allows: readonly SkinProperty[]; states: readonly SkinState[] }

/**
 * 零件清单。`button` 与 `badge` 是分组：`button.primary` 未填写的内容取自 `button`。
 */
export const SKIN_PARTS = {
  page: { allows: [...FLAT, 'effects'], states: [] },
  sidebar: { allows: FLAT, states: [] },
  // scrolled：页面向下滚动后。App 的页面没有顶栏，只使用平时的样子。
  topbar: { allows: [...FLAT, 'blur'], states: ['scrolled'] },
  'nav.item': { allows: ACTIVE, states: ['hover', 'selected', 'pressed', 'focus'] },
  'page.header': { allows: HEADER, states: [] },
  'page.title': { allows: TITLE, states: [] },
  'section.title': { allows: TITLE, states: [] },
  card: { allows: BOX, states: [] },
  row: { allows: FLAT, states: ['hover', 'pressed'] },
  'button.primary': { allows: ACTIVE, states: BUTTON },
  'button.secondary': { allows: ACTIVE, states: BUTTON },
  'button.outline': { allows: ACTIVE, states: BUTTON },
  'button.ghost': { allows: ACTIVE, states: BUTTON },
  'button.destructive': { allows: ACTIVE, states: BUTTON },
  input: { allows: BOX, states: ['hover', 'focus', 'disabled'] },
  switch: { allows: BOX, states: ['selected', 'focus', 'disabled'] },
  'switch.thumb': { allows: BOX, states: ['selected', 'disabled'] },
  checkbox: { allows: BOX, states: ['hover', 'selected', 'focus', 'disabled'] },
  tabs: { allows: BOX, states: [] },
  'tabs.item': { allows: ACTIVE, states: ['hover', 'selected', 'focus', 'disabled'] },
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
  progress: { allows: [...BOX, 'thickness'], states: [] },
  'progress.bar': { allows: ACTIVE, states: [] },
  scrollbar: { allows: ['fill', 'shape', 'thickness'], states: ['hover'] },
  loading: { allows: ['text', 'spinner', 'label'], states: [] },
  login: { allows: LOGIN, states: [] },
  'login.card': { allows: BOX, states: [] },
  'table.header': { allows: FLAT, states: [] },
  'table.row': { allows: FLAT, states: ['hover', 'selected'] },
} as const satisfies Record<string, PartSpec>;

export type SkinPart = keyof typeof SKIN_PARTS;
export const SKIN_PART_NAMES = Object.keys(SKIN_PARTS) as SkinPart[];
/** 分组：只用来被同名零件继承，自身不对应界面元素。 */
export const SKIN_GROUPS: readonly string[] = ['button', 'badge'];
/** 未填写的内容取自另一个零件。 */
export const SKIN_INHERITS: Partial<Record<SkinPart, SkinPart>> = { 'login.card': 'card' };

export type Side = 'left' | 'right' | 'top' | 'bottom';
export type Corner = 'tl' | 'tr' | 'br' | 'bl';

export interface SkinGradient { from: string; to: string; angle: number }
export interface SkinBorder { color: string; width: number }
export interface SkinShape { style: 'round' | 'cut' | 'pill'; corners: [number, number, number, number] }
export interface SkinImage { src: string; slice: [number, number, number, number]; scale: number }
export type SkinPattern = 'dots' | 'grid' | 'lattice' | 'stripes' | 'cross' | 'checker' | 'contour' | 'halftone';
/** 各种底纹的 [最小, 最大, 默认] 大小。 */
export const TEXTURE_SIZES: Record<SkinPattern, readonly [number, number, number]> = {
  dots: [3, 64, 12], grid: [3, 240, 12], lattice: [40, 320, 160], stripes: [3, 64, 12], cross: [8, 240, 32], checker: [3, 64, 12],
  contour: [200, 1200, 640], halftone: [4, 24, 8],
};
/** 半调网点由边缘向内逐行缩小的行数。 */
export const HALFTONE_ROWS = 14;
export type SkinTexture =
  | { kind: Exclude<SkinPattern, 'halftone'>; color: string; size: number }
  | { kind: 'halftone'; color: string; size: number; side: 'top' | 'bottom' }
  /** cover 铺满整个零件，只显示一张；tile 平铺。 */
  | { kind: 'image'; src: string; scale: number; fit: 'tile' | 'cover' };
export const FACES = ['bold', 'mono', 'line'] as const;
export interface SkinTextMark {
  kind: 'text'; text: string; at: Corner; size: number; color: string;
  /** bold 为粗体，mono 为等宽字体，line 为细线字母。 */
  face: (typeof FACES)[number];
  /** 描边粗细；0 为实心，细线字母则使用默认粗细。 */
  outline: number;
  /** 字母宽度的倍率。 */
  stretch: number;
  spacing: number; italic: boolean; rotate: 0 | 90 | -90;
  /** 与所在角的距离。 */
  x: number; y: number;
}
/** 页码与页面名称的组合：大号页码截去下方约三分之一，名称紧接在切口下方，右侧是“// 01 / 38”与小字。 */
export interface SkinIndexMark {
  kind: 'index'; at: Corner; size: number;
  /** 页码的颜色；其余文字使用 ink。 */
  color: string; ink: string;
  label: string; x: number; y: number;
}
export type SkinMark =
  | { kind: 'bar'; side: Side; align: 'start' | 'center' | 'end'; size: number; length: number; pattern: 'solid' | 'stripes' | 'checker'; color: string }
  | { kind: 'corner'; at: Corner; size: number; color: string }
  | { kind: 'bracket'; at: Corner; size: number; width: number; inset: number; color: string }
  /** 从所在角向内逐渐变淡的点阵，rows 为排数。 */
  | { kind: 'dots'; at: Corner; size: number; rows: number; color: string }
  | SkinTextMark | SkinIndexMark;
export const MAX_MARKS = 8;
/** 装饰文字里代表当前页面英文名称的写法。 */
export const PAGE_NAME = '{page}';
/** 可以使用页面名称与页码的零件。 */
export const NAMED_PARTS: readonly string[] = ['page.header', 'login'];
/** 登录页的名称，页码固定为 00。 */
export const LOGIN_NAME = 'LOGIN';
/** 页面的英文名称，按导航顺序排列；页码就是所在的位置。最后几个只有 App 使用。 */
export const SKIN_PAGES: readonly string[] = [
  'OVERVIEW', 'STATISTICS', 'PLAYGROUND', 'CONNECTIONS', 'REPLIES', 'TEMPLATES', 'COMMANDS', 'HELP', 'MODULES', 'RULES', 'DECKS', 'FILES',
  'GROUPS', 'PLAYERS', 'RECORDS', 'PERMISSIONS', 'MODELS', 'AI CHAT', 'NPC', 'POLISH', 'TRANSLATE', 'KNOWLEDGE', 'SCHEDULES', 'SETTINGS',
  'WEBUI', 'SKIN', 'NOTICES', 'CLOUD', 'MCP', 'PERFORMANCE', 'FEEDBACK', 'BACKUP', 'ROADMAP', 'ABOUT', 'EXTENSIONS', 'DATA', 'CONTROL', 'LOGS',
];
/** 元件的动效：wipe 悬停时底色从左侧展开，glow 悬停时发光，pulse 持续的呼吸光。 */
export const MOTIONS = ['wipe', 'glow', 'pulse'] as const;
/** 进度条的动效：tip 前端留出一小段，缓慢明暗变化。 */
export const BAR_MOTIONS = ['tip'] as const;
/** 零件可以使用的动效。 */
export const motionsOf = (part: string): readonly string[] => (part === 'progress.bar' ? BAR_MOTIONS : MOTIONS);
export interface SkinMotion { kind: (typeof MOTIONS)[number] | (typeof BAR_MOTIONS)[number]; color: string }
/** 停止特效时，网页根元素带有这个标记。 */
export const MOTION_OFF = 'data-skin-still';
export const DRIFTS = ['left', 'right', 'up', 'down', 'tl', 'tr', 'bl', 'br'] as const;
export const PARTICLES = ['rise', 'fall', 'float', 'link'] as const;
/** 粒子骰子的形状；all 依次变换。 */
export const DICE = ['all', 'd20', 'd12', 'd10', 'd8', 'd6', 'd4'] as const;
/** 页面与登录页的动态背景。 */
export type SkinEffect =
  /** 底纹向一个方向匀速移动，speed 为每秒像素数。图片与渐变网点不移动。 */
  | { kind: 'drift'; to: (typeof DRIFTS)[number]; speed: number }
  /** count 为每百万平方像素的粒子数。 */
  | { kind: 'particles'; style: (typeof PARTICLES)[number]; shape: 'dot' | 'square'; color: string; size: number; count: number; speed: number }
  /** 横向缓慢移动的一行大字；size 为字高，y 为垂直位置的百分比，超出 0–100 时会被裁掉一部分。停止特效后保持不动。 */
  | { kind: 'marquee'; text: string; color: string; size: number; stretch: number; y: number; to: 'left' | 'right'; speed: number }
  /** 由粒子聚成、缓慢旋转的骰子；size 为直径，x 与 y 为中心位置的百分比，seconds 为旋转一圈所需的时间。停止特效后保持不动。 */
  | { kind: 'figure'; shape: (typeof DICE)[number]; color: string; size: number; x: number; y: number; seconds: number };
export const EFFECT_KINDS = ['drift', 'particles', 'marquee', 'figure'] as const;
/** 载入动画：圆环、方块、旋转的方框、细线上移动的标记。 */
export const SPINNERS = ['ring', 'blocks', 'diamond', 'line', 'bar', 'pill', 'bracket'] as const;
export type Spinner = (typeof SPINNERS)[number];
/** 载入动画下方的文字，用字母轮廓绘制。 */
export type SkinLabel = Pick<SkinTextMark, 'text' | 'face' | 'size' | 'outline' | 'stretch' | 'spacing' | 'italic'>;
export const PLACES = ['left', 'center', 'right'] as const;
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
  /** 登录卡片在宽屏上的位置。 */
  place?: (typeof PLACES)[number];
  /** 进度条的粗细。 */
  thickness?: number;
  /** 载入动画的样式，与整页载入时显示的文字。 */
  spinner?: Spinner;
  label?: SkinLabel;
  /** 动态背景，每种最多一个。 */
  effects?: SkinEffect[] | null;
  motion?: SkinMotion | null;
  /** 顶栏下方内容的模糊程度，底色半透明时可见。 */
  blur?: number;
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
