import { mix } from './color';
import {
  bracketLayer, contourLayer, crossLayer, dataUrl, dotsLayer, halftoneLayer, INDEX_SPAN, indexLayer, latticeLayer, type Layer, marqueeLayer, PAGE_NAME_SPAN, pageNameHeight, paint, round, textLayer,
} from './draw';
import {
  type Corner, type DRIFTS, LOGIN_NAME, MOTION_OFF, PAGE_NAME, SKIN_MODES, SKIN_PART_NAMES, SKIN_STATES, type Skin, type SkinBox, type SkinColorKey, type SkinEffect, type SkinImage, type SkinIndexMark, type SkinMark, type SkinMode,
  type SkinPart, type SkinShape, type SkinState, type SkinTextMark,
} from './spec';

/**
 * 把皮肤编译成一段样式表。
 *
 * 面板自身的样式都在 @layer 里，这段样式不在任何层，因此总是优先。
 * 没有启用皮肤时不生成任何样式，面板外观与引入皮肤系统之前完全相同。
 * assetUrl 返回可以直接写进样式的图片，例如 url("…") 或 var(--…)。
 */
export function compileSkin(skin: Skin, assetUrl: (path: string) => string = () => 'none'): string {
  const out: string[] = [], effects = skinEffects(skin);
  // 两种明暗结果相同的规则只写一次。
  const perMode = (build: (mode: SkinMode) => string[]) => {
    const [light, dark] = SKIN_MODES.map(build);
    for (let i = 0; i < Math.max(light.length, dark.length); i++) {
      const rule = light[i], other = dark[i];
      if (rule === other) { if (rule) out.push(rule.replace(/%MODE%/g, '')); continue; }
      if (rule) out.push(rule.replace(/%MODE%/g, ':where(html:not(.dark)) '));
      if (other) out.push(other.replace(/%MODE%/g, ':where(html.dark) '));
    }
  };
  for (const [mode, selector] of [['light', ':root'], ['dark', ':root.dark']] as const)
    out.push(`${selector}{${variables(skin, mode)}}`);
  out.push(`[data-skin="sidebar"]${PRIORITY}{background-color:var(--sidebar)}`);
  out.push(ICONS);
  for (const part of SKIN_PART_NAMES) {
    const entry = skin.parts[part];
    if (!entry) continue;
    if (part === 'scrollbar') { perMode((mode) => scrollbarRules(entry[mode])); continue; }
    if (part === 'progress.bar') perMode((mode) => (entry[mode].normal.motion ? tipRules(entry[mode].normal, skin.parts.progress?.[mode].normal.thickness) : []));
    else if (entry.light.normal.motion || entry.dark.normal.motion) perMode((mode) => motionRules(part, entry[mode].normal, entry[mode].states.hover));
    // 有动态背景时，标记由动态背景绘制，盖在图案之上。
    const backdrop = part in effects;
    perMode((mode) => rules(part, null, backdrop ? { ...entry[mode].normal, marks: undefined } : entry[mode].normal, assetUrl, mode));
    for (const state of SKIN_STATES) if (entry.light.states[state] || entry.dark.states[state])
      perMode((mode) => rules(part, state, entry[mode].states[state] ?? entry[mode].normal, assetUrl, mode));
  }
  for (const part of BACKDROPS) {
    const entry = skin.parts[part];
    if (!entry || !(part in effects)) continue;
    perMode((mode) => effectRules(part, entry[mode].normal, assetUrl));
    // 页面会滚动，动态背景放在它的下层，由下层绘制页面的底色。
    if (part === 'page') out.push(`[data-skin="page"]${PRIORITY}{background:transparent}`);
  }
  if (hasGlass(skin)) out.push(GLASS);
  // 没有说明文字的页首较矮，留出装饰文字的高度；窄屏上文字会缩小，高度由页首元件按页面名称的长短提供。
  perMode((mode) => {
    const heights = pageNameMarks(skin, [mode]).map(pageNameRoom);
    return heights.length ? [`%MODE%[data-skin="page.header"]${PRIORITY}{min-height:max(${heights.join(',')})}`] : [];
  });
  perMode((mode) => indexRoom(skin, mode));
  out.push(loginRules(skin));
  perMode((mode) => loadingRules(skin, mode));
  if (skin.parts.toast?.light.normal.shape?.style === 'cut') out.push(TOAST_CLOSE);
  out.push(focusRules(skin));
  if (hasMotion(skin)) out.push(`html[${MOTION_OFF}] [data-skin-backdrop]>*{animation-play-state:paused!important}html[${MOTION_OFF}] [data-effect="particles"]{display:none}`);
  return out.filter(Boolean).join('\n');
}

/** 页首里显示页面英文名称的装饰文字。文字随页面变化，由页首元件写入对应的变量。 */
export interface PageNameMark { variable: string; mark: SkinTextMark | SkinIndexMark }
const pageNameVariable = (mode: SkinMode, index: number): string => `--skin-page-${mode}-${index}`;
export function pageNameMarks(skin: Skin, modes: readonly SkinMode[] = SKIN_MODES): PageNameMark[] {
  return modes.flatMap((mode) => (skin.parts['page.header']?.[mode].normal.marks ?? []).flatMap((mark, i) =>
    (mark.kind === 'index' || (mark.kind === 'text' && mark.text === PAGE_NAME) ? [{ variable: pageNameVariable(mode, i), mark }] : [])));
}

/** 页面名称占用的高度，随文字缩小。 */
const pageNameRoom = ({ variable, mark }: PageNameMark): string => `var(${variable}-height,min(${pageNameHeight(mark)}px,10vw))`;

const BACKDROPS = ['page', 'login'] as const;
export type SkinEffects = Partial<Record<(typeof BACKDROPS)[number], SkinEffect[]>>;
/** 动态背景的种类与参数。两种明暗只有颜色不同，颜色写在样式里。 */
export function skinEffects(skin: Skin): SkinEffects {
  return Object.fromEntries(BACKDROPS.flatMap((part) => {
    const list = playable(skin.parts[part]?.[skin.modes[0]].normal);
    return list.length ? [[part, list]] : [];
  }));
}
/** 样式之外，元件需要知道的内容。 */
export const skinExtras = (skin: Skin) => ({ names: pageNameMarks(skin), effects: skinEffects(skin), motion: hasMotion(skin) });
/** 顶栏会模糊下方内容，或在页面滚动后有另外的样子时，页面内容从顶栏下方经过，顶部留出同样的高度。 */
const hasGlass = ({ parts: { topbar } }: Skin): boolean => !!topbar && SKIN_MODES.some((mode) => !!topbar[mode].states.scrolled || !!topbar[mode].normal.blur);
const GLASS = '[data-skin="topbar"]{transition:background-color .2s}[data-skin="topbar"]+*{--topbar-under:var(--topbar-height);margin-top:calc(-1*var(--topbar-height));isolation:isolate}';
/** 皮肤是否含有可以停止的特效。 */
const hasMotion = (skin: Skin): boolean => !!Object.keys(skinEffects(skin)).length || hasGlass(skin)
  || SKIN_PART_NAMES.some((part) => skin.parts[part]?.light.normal.motion || skin.parts[part]?.dark.normal.motion);

/** 页首右侧有页码组合时，标题与说明不与它重叠；窄屏上标题让出位置，说明从它的下方开始。 */
function indexRoom(skin: Skin, mode: SkinMode): string[] {
  const mark = pageNameMarks(skin, [mode]).find(({ mark: { kind, at } }) => kind === 'index' && at.endsWith('r'));
  if (!mark) return [];
  const target = `%MODE%[data-skin="page.header"]${PRIORITY}`, room = `padding-right:calc(min(var(${mark.variable}-width,0px),${INDEX_SPAN}%) + 12px)`;
  return [`@media (min-width:640px){${target}{${room}}}`, `@media (max-width:639px){${target}>:first-child{${room};min-height:${pageNameRoom(mark)}}}`];
}

/* ── 颜色变量 ─────────────────────────────────────────────── */

const VARIABLES: Partial<Record<SkinColorKey, string>> = {
  background: 'background', foreground: 'foreground', card: 'card', cardForeground: 'card-foreground', popover: 'popover',
  popoverForeground: 'popover-foreground', primary: 'primary', primaryForeground: 'primary-foreground', primaryText: 'primary-text',
  secondary: 'secondary', secondaryForeground: 'secondary-foreground', muted: 'muted', mutedForeground: 'muted-foreground',
  accent: 'accent', accentForeground: 'accent-foreground', destructive: 'destructive', destructiveForeground: 'destructive-foreground',
  border: 'border', input: 'input', ring: 'ring', sidebar: 'sidebar',
  loadLow: 'load-low', loadMedium: 'load-medium', loadHigh: 'load-high', chart1: 'chart-1', chart2: 'chart-2', chart3: 'chart-3',
};
/** 页面里直接写 amber、gray 等色名的地方，随皮肤的状态色、强调色与次要文字色一起变化。 */
const NAMED_SCALES: [SkinColorKey, string[]][] = [
  ['success', ['green', 'emerald', 'teal']], ['warning', ['amber', 'yellow', 'orange']],
  ['destructive', ['red', 'rose']], ['info', ['blue', 'sky', 'cyan', 'indigo']],
  ['primaryText', ['violet', 'purple']], ['mutedForeground', ['slate', 'gray', 'zinc', 'neutral']],
];
const SHADES: [number, '#FFFFFFFF' | '#000000FF', number][] = [
  [50, '#FFFFFFFF', 0.92], [100, '#FFFFFFFF', 0.84], [200, '#FFFFFFFF', 0.68], [300, '#FFFFFFFF', 0.46], [400, '#FFFFFFFF', 0.22], [500, '#FFFFFFFF', 0],
  [600, '#000000FF', 0.32], [700, '#000000FF', 0.46], [800, '#000000FF', 0.58], [900, '#000000FF', 0.68], [950, '#000000FF', 0.8],
];

function variables(skin: Skin, mode: SkinMode): string {
  const colors = skin.colors[mode];
  const list = Object.entries(VARIABLES).map(([key, name]) => `--${name}:${colors[key as SkinColorKey]}`);
  for (const [key, families] of NAMED_SCALES) for (const [shade, toward, ratio] of SHADES)
    for (const family of families) list.push(`--color-${family}-${shade}:${mix(colors[key], toward, ratio)}`);
  // 浏览器自带的复选框与单选框。
  list.push('accent-color:var(--primary)');
  // 手写的圆角方框跟随卡片外形；切角皮肤里它们保持直角。
  const card = skin.parts.card?.[mode].normal.shape;
  if (card) {
    const radius = card.style === 'cut' ? 0 : Math.min(16, Math.max(...card.corners));
    // 面板以 --radius + 4px 作为卡片圆角，较小的元件再依次递减。
    list.push(`--radius:${radius - 4}px`, `--radius-2xl:${radius}px`, `--radius-3xl:${radius}px`);
  }
  return list.join(';');
}

/* ── 零件 ────────────────────────────────────────────────── */

const SELECTORS: Partial<Record<SkinPart, string[]>> = {
  'table.header': ['.v2-shell table > thead'],
  // 页面已经给个别行指定底色时保留。
  'table.row': ['.v2-shell table > tbody > tr:not([class^="bg-"],[class*=" bg-"])'],
  toast: ['[data-sonner-toast][data-styled="true"]'],
};
/** 每个状态的优先级相同，由输出顺序决定谁生效（见 SKIN_STATES）。 */
const STATE_SELECTORS: Record<SkinState, string> = {
  hover: ':hover:where(:not(:disabled))',
  selected: ':is([data-state="active"],[data-state="checked"],[data-state="selected"],[aria-current="page"],[aria-checked="true"])',
  pressed: ':active:where(:not(:disabled))',
  focus: ':focus-visible',
  disabled: ':is(:disabled,[data-disabled],[aria-disabled="true"])',
  // 模糊会占用较多显示性能，停止特效后顶栏保持平时的样子。
  scrolled: `:where(html:not([${MOTION_OFF}]) [data-scrolled] *)`,
};
const STATE_OVERRIDES: Partial<Record<SkinPart, Partial<Record<SkinState, string>>>> = {
  'menu.item': { hover: ':is(:hover,:focus,[data-highlighted]):where(:not([data-disabled]))' },
  input: { focus: ':is(:focus-visible,[data-state="open"])' },
};

/** 面板自己的样式表里有几条不在层内的规则；加上不存在的 id 使皮肤始终优先。 */
const PRIORITY = ':not(#_)';

/** 页面在这个元件上另外指定了颜色时（见 skinPart），对应的一组声明不生效。 */
const OWNERS = { bg: ':not([data-skin-own~="bg"])', text: ':not([data-skin-own~="text"])', border: ':not([data-skin-own~="border"])', all: '' };
/** 成功、失败等提示保留各自的状态色，只套用外形。 */
const PLAIN_TOAST = ':not([data-type="success"],[data-type="error"],[data-type="warning"],[data-type="info"])';

const MOVING = `:where(html:not([${MOTION_OFF}]) *)`;
const HOVER = ':hover:where(:not(:disabled,[data-disabled]))';
/** 选中的元件保持选中的样子，悬停时不展开底色。 */
const UNSELECTED = `${HOVER}:where(:not(${STATE_SELECTORS.selected}))`;

/** 元件的动效。画在 ::before 或 ::after 上，不影响元件本身的排版。 */
function motionRules(part: SkinPart, box: SkinBox, hover: SkinBox | undefined): string[] {
  const { motion } = box;
  if (!motion) return [];
  const target = `[data-skin="${part}"]${PRIORITY}`, at = `%MODE%${target}`, moving = `${at}${MOVING}`;
  // 放在 base 层，元件自己的定位方式仍然有效。
  const out = [`@layer base{%MODE%[data-skin="${part}"]{position:relative;isolation:isolate}}`];
  const layer = 'content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none';
  if (motion.kind === 'wipe') {
    const fill = hover?.fill;
    if (!fill) return [];
    const paint = typeof fill === 'string' ? `${fill},${fill}` : `${fill.angle}deg,${fill.from},${fill.to}`;
    out.push(`${at}::before{${layer};z-index:-1;background:linear-gradient(${paint}) 0 0/0% 100% no-repeat;transition:background-size .28s cubic-bezier(.2,.7,.2,1)}`,
      // 底色由 ::before 展开，元件自己的底色在悬停期间不变；按下时恢复正常。
      `${moving}${UNSELECTED}{transition:background-color 0s 9999s,color .2s}`, `${moving}${UNSELECTED}::before{background-size:100% 100%}`,
      `${moving}:active{transition:none}`, `${moving}:active::before{opacity:0}`);
  } else {
    out.push(`${at}::before{${layer};z-index:-1;box-shadow:0 0 16px 1px ${motion.color};opacity:0;transition:opacity .25s}`,
      motion.kind === 'glow' ? `${moving}${HOVER}::before{opacity:1}` : `${moving}::before{animation:dn-skin-pulse 1.8s ease-in-out infinite alternate}`);
    if (motion.kind === 'pulse') out.push('@keyframes dn-skin-pulse{from{opacity:.15}to{opacity:1}}');
  }
  return out;
}

/** 进度条前端的动效：末尾留出一道空隙，最前面的一小段缓慢变暗再亮起。只更改透明度，不重新绘制。 */
const TIP = { width: 4, gap: 3 };
function tipRules(bar: SkinBox, thickness: number | null | undefined): string[] {
  const at = `%MODE%[data-skin="progress.bar"]${PRIORITY}`;
  // 胶囊形的进度条末端是一个圆点，空隙两侧都是圆头。
  const ball = bar.shape?.style === 'pill' && thickness ? thickness : 0, width = ball || TIP.width, rest = width + TIP.gap;
  const dot = `radial-gradient(closest-side,#000 calc(100% - .5px),#0000)`;
  const mask = ball ? `${dot} 100% 0/${ball}px 100% no-repeat,${dot} calc(100% - ${rest}px) 0/${ball}px 100% no-repeat,linear-gradient(#000,#000) 0 0/calc(100% - ${rest + ball / 2}px) 100% no-repeat`
    : `linear-gradient(90deg,#000 calc(100% - ${rest}px),#0000 0 calc(100% - ${width}px),#000 0)`;
  return ['@layer base{%MODE%[data-skin="progress.bar"]{position:relative}}',
    `${at}{mask:${mask}}`,
    `${at}${MOVING}::after{content:"";position:absolute;inset:0 0 0 auto;width:${width + 1}px;background:var(--card);opacity:0;animation:dn-skin-tip 1.6s ease-in-out infinite alternate}`,
    '@keyframes dn-skin-tip{0%,20%{opacity:0}100%{opacity:.8}}'];
}

/** 图块在移动方向上重复一次的距离；不能无缝移动的底纹为 0。 */
function driftPeriod(texture: SkinBox['texture']): number {
  if (!texture || texture.kind === 'image' || texture.kind === 'halftone') return 0;
  return texture.kind === 'stripes' ? round(texture.size * Math.SQRT2) : texture.kind === 'checker' ? texture.size * 2 : texture.size;
}
const drifts = (box: SkinBox): boolean => !!box.effects?.some(({ kind }) => kind === 'drift') && driftPeriod(box.texture) > 0;
/** 可以播放的动态背景；没有可以移动的底纹时，drift 不起作用。 */
const playable = (box: SkinBox | undefined): SkinEffect[] => box?.effects?.filter(({ kind }) => kind !== 'drift' || drifts(box)) ?? [];
const DIRECTIONS: Record<(typeof DRIFTS)[number], [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], tl: [-1, -1], tr: [1, -1], bl: [-1, 1], br: [1, 1] };

/** 动态背景。底纹与大字只移动图层，不重新绘制；粒子与骰子由 backdrop.ts 画在画布上。 */
function effectRules(part: (typeof BACKDROPS)[number], box: SkinBox, assetUrl: (path: string) => string): string[] {
  const host = `%MODE%[data-skin-backdrop="${part}"]${PRIORITY}`, at = `${host}>`;
  const marks = (box.marks ?? []).flatMap((mark) => markLayers(mark, null));
  const over = marks.length ? [`${host}::after{content:"";position:absolute;inset:0;${backgrounds(marks).join(';')}}`] : [];
  const move = (kind: string, inset: string, layers: Layer[], x: number, y: number, seconds: number) => [
    `${at}[data-effect="${kind}"]{position:absolute;inset:${inset};${backgrounds(layers).join(';')};will-change:transform;animation:dn-skin-${kind}-${part} ${round(seconds)}s linear infinite}`,
    `@keyframes dn-skin-${kind}-${part}{to{transform:translate(${x}px,${y}px)}}`];
  return [...over, ...(box.effects ?? []).flatMap((effect) => {
    if (effect.kind === 'marquee') {
      const [layer, period] = marqueeLayer(effect), right = effect.to === 'right';
      return move('marquee', right ? `0 0 0 ${-period}px` : `0 ${-period}px 0 0`, [layer], right ? period : -period, 0, period / effect.speed);
    }
    if (effect.kind !== 'drift') return [`${at}[data-effect="${effect.kind}"]{color:${effect.color}}`];
    const period = driftPeriod(box.texture);
    if (!period || !box.texture) return [];
    const [x, y] = DIRECTIONS[effect.to];
    const inset = [y > 0 ? -period : 0, x < 0 ? -period : 0, y < 0 ? -period : 0, x > 0 ? -period : 0].map((side) => `${side}px`).join(' ');
    return move('drift', inset, textureLayers(box.texture, assetUrl), x * period, y * period, period / effect.speed);
  })];
}

function rules(part: SkinPart, state: SkinState | null, box: SkinBox, assetUrl: (path: string) => string, mode: SkinMode): string[] {
  const suffix = state ? STATE_OVERRIDES[part]?.[state] ?? STATE_SELECTORS[state] : '';
  const surface = SELECTORS[part] ?? [`[data-skin="${part}"]`];
  const groups = declarations(part, box, assetUrl, mode);
  return (Object.keys(OWNERS) as (keyof typeof OWNERS)[]).map((group) => {
    const list = groups[group];
    if (!list.length) return '';
    // 表头单元格各自带有文字颜色与字重，直接设在单元格上。
    const targets = part === 'table.header' && (group === 'text' || group === 'all') ? surface.map((target) => `${target} th`)
      : part === 'page' && group === 'bg' && playable(box).length ? ['[data-skin-backdrop="page"]'] : surface;
    return `${targets.map((target) => `%MODE%${target}${PRIORITY}${part === 'toast' && group !== 'all' ? PLAIN_TOAST : OWNERS[group]}${suffix}`).join(',')}{${list.join(';')}}`;
  });
}

function backgrounds(layers: readonly Layer[]): string[] {
  const column = (i: number, none: string) => layers.map((layer) => layer[i]).join(',') || none;
  return [`background-image:${column(0, 'none')}`, `background-position:${column(1, '0 0')}`, `background-size:${column(2, 'auto')}`,
    `background-repeat:${column(3, 'repeat')}`, 'background-origin:border-box'];
}

function declarations(part: SkinPart, box: SkinBox, assetUrl: (path: string) => string, mode: SkinMode): Record<keyof typeof OWNERS, string[]> {
  const bg: string[] = [], text: string[] = [], border: string[] = [], all: string[] = [];
  const { fill, shape, marks, texture, image } = box;

  // 从上到下：角标与色条、底纹、渐变；纯色放在 background-color。
  const layers: Layer[] = (marks ?? []).flatMap((mark, i) => markLayers(mark, part === 'login' ? null : pageNameVariable(mode, i)));
  if (texture && !drifts(box)) layers.push(...textureLayers(texture, assetUrl));
  if (fill && typeof fill !== 'string') layers.push([`linear-gradient(${fill.angle}deg,${fill.from},${fill.to})`, '0 0', '100% 100%', 'no-repeat']);
  // 状态可能去掉平时的渐变、底纹或色条，因此没有图层时也要写明。
  if (layers.length || marks === null || texture === null || fill !== undefined) bg.push(...backgrounds(layers));
  if (fill !== undefined) bg.push(`background-color:${typeof fill === 'string' ? fill : 'transparent'}`);

  if (box.text) text.push(`color:${box.text}`);

  const corners = shape?.style === 'pill' ? null : shape?.corners ?? [0, 0, 0, 0];
  if (image) border.push(...imageBorder(image, assetUrl));
  else if (box.border && shape && corners) {
    const { color, width } = box.border;
    const edge = Math.ceil(Math.max(...corners, 2) + width);
    border.push('border-color:transparent', `border-image:${outline(corners, shape.style === 'cut', width, color, edge)} ${edge} / ${edge}px stretch`);
  } else if (box.border) border.push('border-image:none', `border-color:${box.border.color}`);
  else if (box.border === null) border.push('border-image:none', 'border-color:transparent');

  if (shape) {
    // 设置页的选项卡在宽屏上竖向排列，圆角过大时会变成椭圆。
    if (shape.style === 'pill') all.push(`border-radius:${part === 'tabs' ? '24px' : '9999px'}`, 'clip-path:none');
    else if (shape.style === 'round') all.push(`border-radius:${shape.corners.map((c) => `${c}px`).join(' ')}`, 'clip-path:none');
    else {
      all.push('border-radius:0', `clip-path:${polygon(shape.corners)}`);
      // 切角会裁掉外圈的焦点框，改在元件内侧绘制。
      if (FOCUSABLE.has(part)) all.push('--tw-ring-shadow:0 0 #0000', '--tw-ring-offset-shadow:0 0 #0000');
    }
  }
  // 切角会连同阴影一起裁掉，App 也不为切角绘制阴影。
  if (box.shadow !== undefined && shape?.style !== 'cut') {
    const value = box.shadow ? `${box.shadow.x}px ${box.shadow.y}px ${box.shadow.blur}px ${box.shadow.color}` : '0 0 #0000';
    all.push(`--tw-shadow:${value}`, 'box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)');
  }
  if (box.blur !== undefined) bg.push(`backdrop-filter:${box.blur ? `blur(${box.blur}px)` : 'none'}`);
  if (box.thickness) all.push(`height:${box.thickness}px`);
  if (box.pad) all.push(`padding:${box.pad.map((side) => `${side}px`).join(' ')}`);
  if (box.font?.weight) all.push(`font-weight:${box.font.weight}`);
  if (box.font?.spacing !== undefined) all.push(`letter-spacing:${box.font.spacing}em`);
  if (box.font?.upper !== undefined) all.push(`text-transform:${box.font.upper ? 'uppercase' : 'none'}`);
  if (box.font?.italic !== undefined) all.push(`font-style:${box.font.italic ? 'italic' : 'normal'}`);
  return { bg, text, border, all };
}

/** 主题图标是深浅两张图片；皮肤里改用文字颜色绘制，任何底色上都看得清。 */
const ICONS = `[data-skin-icon]${PRIORITY}{background:currentColor;mask:var(--skin-icon) center/contain no-repeat}[data-skin-icon]>img${PRIORITY}{display:none}`;

/** 关闭按钮原本有一半在提示框外，切角会把它裁掉，移到框内。 */
const TOAST_CLOSE = `[data-sonner-toast][data-styled="true"] [data-close-button]${PRIORITY}{left:auto;right:8px;top:8px;transform:none}`;

/** 登录页有自己的背景时不显示默认的光晕；宽屏上卡片可以靠左或靠右。 */
function loginRules(skin: Skin): string {
  const login = skin.parts.login?.light.normal ?? skin.parts.login?.dark.normal;
  if (!login) return '';
  const place = login.place === 'left' ? 'flex-start' : login.place === 'right' ? 'flex-end' : null;
  return `[data-skin="login"]>.login-orb${PRIORITY}{display:none}`
    // 窄而矮的窗口放不下页码组合，避免压住页脚。
    + '@media (max-width:959px) and (max-height:759px){[data-skin="login"]{--skin-login-index:0 0}}'
    + (place ? `@media (min-width:960px){[data-skin="login"]${PRIORITY}{align-items:${place};padding-inline:max(4rem,12vw)}}` : '');
}

/** 滚动条的滑块。它是浏览器绘制的，只能更改颜色、圆角与粗细；不支持这种写法的浏览器只更改颜色。 */
function scrollbarRules({ normal, states }: NonNullable<Skin['parts'][SkinPart]>[SkinMode]): string[] {
  const thumb = '%MODE%::-webkit-scrollbar-thumb', rule = (selector: string, list: string[]) => (list.length ? `${selector}{${list.join(';')}}` : '');
  const color = ({ fill }: SkinBox) => (fill === undefined ? '' : fill === null ? 'transparent' : typeof fill === 'string' ? fill : fill.from);
  const look = (box: SkinBox) => [...(color(box) ? [`background-color:${color(box)}`] : []),
    ...(box.shape ? [`border-radius:${box.shape.style === 'pill' ? 999 : box.shape.style === 'cut' ? 0 : box.shape.corners[0]}px`] : [])];
  return [rule('%MODE%::-webkit-scrollbar', normal.thickness ? [`width:${normal.thickness}px`, `height:${normal.thickness}px`] : []),
    rule(thumb, look(normal)), rule(`${thumb}:hover`, states.hover ? look(states.hover) : []),
    color(normal) ? `@supports not selector(::-webkit-scrollbar){%MODE%body{scrollbar-color:${color(normal)} transparent}}` : ''];
}

const SQUARE = 8, GAP = 4, SQUARES = 5;
/** 在直线上来回移动的标记：细线、平直的色带，或描边的胶囊。 */
const TRACKS = {
  line: { width: 168, height: 3, mark: 28 },
  bar: { width: 168, height: 6, mark: 34 },
  pill: { width: 150, height: 14, mark: 34 },
} as const;
const BRACKET = { arm: 10, line: 2, open: 7, mark: 12, pad: [18, 26] } as const;
/** 整页载入的动画与文字。元件平时不参与排版，启用后才成为一列。 */
function loadingRules(skin: Skin, mode: SkinMode): string[] {
  const loading = skin.parts.loading?.[mode].normal;
  if (!loading) return [];
  const at = `%MODE%[data-skin="loading"]${PRIORITY}`, step = SQUARE + GAP;
  const out = [`${at}{display:inline-flex;flex-direction:column;align-items:center;gap:16px}`];
  if (loading.spinner === 'blocks') out.push(`${at}>*{display:none}`,
    `${at}::before{content:"";width:${step * SQUARES - GAP}px;height:${SQUARE}px;background:linear-gradient(currentColor,currentColor) 0 0/${SQUARE}px 100% no-repeat,`
    + `color-mix(in srgb,currentColor 25%,transparent);mask:repeating-linear-gradient(90deg,#000 0 ${SQUARE}px,transparent ${SQUARE}px ${step}px);animation:dn-skin-blocks 1s steps(${SQUARES}) infinite}`,
    `@keyframes dn-skin-blocks{to{background-position:${step * SQUARES}px 0,0 0}}`);
  else if (loading.spinner === 'diamond') out.push(`${at}>*{display:none}`,
    `${at}::before{content:"";width:18px;height:18px;margin:4px;border:2px solid currentColor;transform:rotate(45deg);animation:dn-skin-diamond 1.6s cubic-bezier(.7,0,.3,1) infinite}`,
    '@keyframes dn-skin-diamond{to{transform:rotate(225deg)}}');
  else if (loading.spinner === 'line' || loading.spinner === 'bar' || loading.spinner === 'pill') {
    const kind = loading.spinner, { width, height, mark } = TRACKS[kind], ease = 'cubic-bezier(.65,0,.35,1) infinite alternate';
    const faint = `color-mix(in srgb,currentColor ${kind === 'bar' ? 14 : 30}%,transparent)`, fill = 'linear-gradient(var(--primary),var(--primary))';
    // 文字在线的左上方；胶囊左右对称，文字居中。
    out.push(kind === 'pill' ? `${at}{flex-direction:column-reverse;gap:14px;width:${width}px}` : `${at}{flex-direction:column-reverse;align-items:flex-start;gap:12px;width:${width}px}`, `${at}>*{display:none}`);
    // 字母图片四周留有描边的空隙，向左移动后与线的起点对齐。
    if (kind !== 'pill') out.push(`${at}::after{margin-left:-2px}`,
      `${at}::before{content:"";width:100%;height:${height}px;background:${fill} 0 0/${mark}px 100% no-repeat,linear-gradient(${faint},${faint}) 0 50%/100% ${kind === 'line' ? '1px' : '100%'} no-repeat;animation:dn-skin-line 1.7s ${ease}}`,
      '@keyframes dn-skin-line{to{background-position:100% 0,0 50%}}');
    else {
      // 描边 2 像素，标记与描边之间留 2 像素。
      const size = height - 8, cap = (x: string) => `radial-gradient(circle at ${x} 50%,var(--primary) ${size / 2 - 0.5}px,#0000 ${size / 2}px)`;
      out.push(`${at}::before{content:"";box-sizing:border-box;width:100%;height:${height}px;padding:2px;border:2px solid currentColor;border-radius:99px;`
        + `background:${cap(`${size / 2}px`)} 0 0/${mark}px 100% no-repeat content-box,${cap(`calc(100% - ${size / 2}px)`)} 0 0/${mark}px 100% no-repeat content-box,${fill} ${size / 2}px 0/${mark - size}px 100% no-repeat content-box;`
        + `background-origin:content-box;animation:dn-skin-pill 1.7s ${ease}}`,
        `@keyframes dn-skin-pill{to{background-position:100% 0,100% 0,calc(100% - ${size / 2}px) 0}}`);
    }
  } else if (loading.spinner === 'bracket') {
    // 左上与右下的角括号围住文字，缓慢地张开与收拢；右上是主色的短标记。
    const { arm, line, open, mark, pad: [y, x] } = BRACKET, ink = 'linear-gradient(currentColor,currentColor)', far = `calc(100% - ${open}px)`;
    const places = (near: string, end: string) => `${near} ${near},${near} ${near},${end} ${end},${end} ${end},${end} ${near}`;
    out.push(`${at}{position:relative;padding:${y}px ${x}px}`, `${at}>*{display:none}`,
      `${at}::before{content:"";position:absolute;inset:0;background:${[`${arm}px ${line}px`, `${line}px ${arm}px`, `${arm}px ${line}px`, `${line}px ${arm}px`].map((size) => `${ink} 0 0/${size} no-repeat`).join(',')},linear-gradient(var(--primary),var(--primary)) 0 0/${mark}px ${mark / 4}px no-repeat;`
        + `background-position:${places(`${open}px`, far)};animation:dn-skin-bracket 1.4s ease-in-out infinite alternate}`,
      `@keyframes dn-skin-bracket{to{background-position:${places('0px', '100%')}}}`);
  } else out.push(`${at}>*{color:inherit;border-top-color:currentColor}`);
  if (loading.label?.text) {
    const [image, , size] = textLayer({ ...loading.label, kind: 'text', at: 'tl', x: 0, y: 0, rotate: 0, color: '#000000FF' }, loading.label.text), [width, height] = size.split(' ');
    // 文字用字母轮廓绘制，不受系统字体影响；颜色与动画相同。
    out.push(`${at}::after{content:"";width:${width};height:${height};background:currentColor;mask:${image} 0 0/100% 100% no-repeat}`);
  }
  return [...out, `@media (prefers-reduced-motion:reduce){${at}::before{animation:none}}`];
}

const FOCUSABLE = new Set<SkinPart>(['nav.item', 'button.primary', 'button.secondary', 'button.outline', 'button.ghost', 'button.destructive',
  'input', 'switch', 'checkbox', 'tabs.item']);

/** 切角零件的焦点框：画在内侧，跟随文字颜色，任何底色上都看得见。 */
function focusRules(skin: Skin): string {
  const cut = [...FOCUSABLE].filter((part) => skin.parts[part]?.light.normal.shape?.style === 'cut');
  if (!cut.length) return '';
  return `${cut.map((part) => `[data-skin="${part}"]${PRIORITY}:focus-visible`).join(',')}{outline:2px solid currentColor;outline-offset:-4px}`;
}

/* ── 几何 ────────────────────────────────────────────────── */

function polygon([tl, tr, br, bl]: SkinShape['corners']): string {
  return `polygon(${[`${tl}px 0`, `calc(100% - ${tr}px) 0`, `100% ${tr}px`, `100% calc(100% - ${br}px)`, `calc(100% - ${br}px) 100%`,
    `${bl}px 100%`, `0 calc(100% - ${bl}px)`, `0 ${tl}px`].join(',')})`;
}

/** 九宫格描边：四角按原尺寸绘制，四边拉伸；只画线，不遮挡底色与底纹。 */
function outline(corners: SkinShape['corners'], cut: boolean, width: number, color: string, edge: number): string {
  const size = edge * 3, inset = width / 2, far = size - inset;
  // 直边内缩 inset 时，45 度斜边与直边的交点要多移动 inset × (√2 − 1)。
  const [tl, tr, br, bl] = corners.map((corner) => round(!corner ? 0 : cut ? corner + inset * (Math.SQRT2 - 1) - inset : Math.max(0, corner - inset)));
  const turn = (radius: number, x: number, y: number) => (!radius ? '' : cut ? `L${x} ${y}` : `A${radius} ${radius} 0 0 1 ${x} ${y}`);
  const path = `M${inset + tl} ${inset}L${far - tr} ${inset}${turn(tr, far, inset + tr)}L${far} ${far - br}${turn(br, far - br, far)}`
    + `L${inset + bl} ${far}${turn(bl, inset, far - bl)}L${inset} ${inset + tl}${turn(tl, inset + tl, inset)}Z`;
  return dataUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><path d='${path}' fill='none' ${paint('stroke', color)} stroke-width='${width}'/></svg>`);
}

function imageBorder(image: SkinImage, assetUrl: (path: string) => string): string[] {
  const width = image.slice.map((edge) => `${round(edge / image.scale)}px`).join(' ');
  return ['border-color:transparent', `border-image:${assetUrl(image.src)} ${image.slice.join(' ')} fill / ${width} stretch`];
}

const STRIPE = 4;
/** [pageName] 是保存页面名称图片的变量；登录页的名称固定，为 null。 */
function markLayers(mark: SkinMark, pageName: string | null): Layer[] {
  if (mark.kind === 'text' && mark.text !== PAGE_NAME) return [textLayer(mark, mark.text)];
  if (mark.kind === 'text' || mark.kind === 'index') {
    const draw = (name: string) => (mark.kind === 'text' ? textLayer(mark, name) : indexLayer(mark, name));
    const [image, position, size] = draw(LOGIN_NAME);
    if (!pageName) {
      const fit = `min(${size.split(' ')[0]},${PAGE_NAME_SPAN}%) auto`;
      return [[image, position, mark.kind === 'index' ? `var(--skin-login-index,${fit})` : fit, 'no-repeat']];
    }
    // 位置只取决于字高，可以事先算好；图片与宽度由页首元件提供。
    return [[`var(${pageName},none)`, position, `var(${pageName}-size,0 0)`, 'no-repeat']];
  }
  if (mark.kind === 'dots') return [dotsLayer(mark)];
  if (mark.kind === 'bracket') return [bracketLayer(mark)];
  if (mark.kind === 'corner') {
    const toward: Record<Corner, string> = { tl: 'to top left', tr: 'to top right', br: 'to bottom right', bl: 'to bottom left' };
    const at: Record<Corner, string> = { tl: '0 0', tr: '100% 0', br: '100% 100%', bl: '0 100%' };
    return [[`linear-gradient(${toward[mark.at]},transparent 50%,${mark.color} 50%)`, at[mark.at], `${mark.size}px ${mark.size}px`, 'no-repeat']];
  }
  const vertical = mark.side === 'left' || mark.side === 'right';
  const along = { start: '0', center: '50%', end: '100%' }[mark.align];
  const layer = (image: string, thickness: number, offset = 0): Layer => {
    const across = mark.side === 'left' || mark.side === 'top' ? `${offset}px` : offset ? `calc(100% - ${offset}px)` : '100%';
    return [image, vertical ? `${across} ${along}` : `${along} ${across}`, vertical ? `${thickness}px ${mark.length}%` : `${mark.length}% ${thickness}px`, 'no-repeat'];
  };
  if (mark.pattern === 'stripes') return [layer(`repeating-linear-gradient(135deg,${mark.color} 0 ${STRIPE}px,transparent ${STRIPE}px ${STRIPE * 2}px)`, mark.size)];
  if (mark.pattern === 'checker') {
    // 两行方格，靠边缘的一行在先；另一行错开一格。
    const cell = round(mark.size / 2), direction = vertical ? '180deg' : '90deg';
    const row = (first: string, second: string) => `repeating-linear-gradient(${direction},${first} 0 ${cell}px,${second} ${cell}px ${cell * 2}px)`;
    return [layer(row(mark.color, 'transparent'), cell), layer(row('transparent', mark.color), cell, cell)];
  }
  return [layer(`linear-gradient(${mark.color},${mark.color})`, mark.size)];
}

function textureLayers(texture: NonNullable<SkinBox['texture']>, assetUrl: (path: string) => string): Layer[] {
  if (texture.kind === 'image') {
    const url = assetUrl(texture.src);
    if (texture.fit === 'cover') return [[url, '50% 50%', 'cover', 'no-repeat']];
    return [[texture.scale === 1 ? url : `image-set(${url} ${texture.scale}x)`, '0 0', 'auto', 'repeat']];
  }
  const { color, size } = texture, cell = `${size}px ${size}px`;
  switch (texture.kind) {
    case 'contour': return [contourLayer(color, size)];
    case 'cross': return [crossLayer(color, size)];
    case 'lattice': return [latticeLayer(color, size)];
    case 'halftone': return [halftoneLayer(color, size, texture.side)];
    case 'checker': return [[`repeating-conic-gradient(${color} 0 25%,transparent 0 50%)`, '0 0', `${size * 2}px ${size * 2}px`, 'repeat']];
    case 'dots': return [[`radial-gradient(circle at center,${color} 1px,transparent 1.5px)`, '0 0', cell, 'repeat']];
    case 'grid': return ['', '90deg,'].map((angle) => [`linear-gradient(${angle}${color} 1px,transparent 1px)`, '0 0', cell, 'repeat']);
    default: return [[`repeating-linear-gradient(135deg,${color} 0 1px,transparent 1px ${size}px)`, '0 0', 'auto', 'repeat']];
  }
}
