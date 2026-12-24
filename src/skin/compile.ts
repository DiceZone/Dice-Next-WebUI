import { mix } from './color';
import { bracketLayer, contourLayer, crossLayer, dataUrl, halftoneLayer, type Layer, paint, round, textLayer } from './draw';
import {
  type Corner, PAGE_NAME, SKIN_MODES, SKIN_PART_NAMES, SKIN_STATES, type Skin, type SkinBox, type SkinColorKey, type SkinImage, type SkinMark, type SkinMode,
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
  const out: string[] = [];
  // 两种明暗结果相同的规则只写一次。
  const perMode = (build: (mode: SkinMode) => string[]) => {
    const [light, dark] = SKIN_MODES.map(build);
    light.forEach((rule, i) => {
      if (rule === dark[i]) { if (rule) out.push(rule.replace(/%MODE%/g, '')); return; }
      if (rule) out.push(rule.replace(/%MODE%/g, ':where(html:not(.dark)) '));
      if (dark[i]) out.push(dark[i].replace(/%MODE%/g, ':where(html.dark) '));
    });
  };
  for (const [mode, selector] of [['light', ':root'], ['dark', ':root.dark']] as const)
    out.push(`${selector}{${variables(skin, mode)}}`);
  out.push(`[data-skin="sidebar"]${PRIORITY}{background-color:var(--sidebar)}`);
  out.push(ICONS);
  for (const part of SKIN_PART_NAMES) {
    const entry = skin.parts[part];
    if (!entry) continue;
    perMode((mode) => rules(part, null, entry[mode].normal, assetUrl, mode));
    for (const state of SKIN_STATES) if (entry.light.states[state] || entry.dark.states[state])
      perMode((mode) => rules(part, state, entry[mode].states[state] ?? entry[mode].normal, assetUrl, mode));
  }
  const names = pageNameMarks(skin);
  // 没有说明文字的页首较矮，留出装饰文字的高度；窄屏上文字会缩小，高度随之减少。
  if (names.length) out.push(`[data-skin="page.header"]${PRIORITY}{min-height:min(${Math.max(...names.map(({ mark }) => mark.size))}px,10vw)}`);
  if (skin.parts.toast?.light.normal.shape?.style === 'cut') out.push(TOAST_CLOSE);
  out.push(focusRules(skin));
  return out.filter(Boolean).join('\n');
}

/** 页首里显示页面英文名称的装饰文字。文字随页面变化，由页首元件写入对应的变量。 */
export interface PageNameMark { variable: string; mark: SkinTextMark }
const pageNameVariable = (mode: SkinMode, index: number): string => `--skin-page-${mode}-${index}`;
export function pageNameMarks(skin: Skin): PageNameMark[] {
  return SKIN_MODES.flatMap((mode) => (skin.parts['page.header']?.[mode].normal.marks ?? []).flatMap((mark, i) =>
    (mark.kind === 'text' && mark.text === PAGE_NAME ? [{ variable: pageNameVariable(mode, i), mark }] : [])));
}

/* ── 颜色变量 ─────────────────────────────────────────────── */

const VARIABLES: Partial<Record<SkinColorKey, string>> = {
  background: 'background', foreground: 'foreground', card: 'card', cardForeground: 'card-foreground', popover: 'popover',
  popoverForeground: 'popover-foreground', primary: 'primary', primaryForeground: 'primary-foreground', primaryText: 'primary-text',
  secondary: 'secondary', secondaryForeground: 'secondary-foreground', muted: 'muted', mutedForeground: 'muted-foreground',
  accent: 'accent', accentForeground: 'accent-foreground', destructive: 'destructive', destructiveForeground: 'destructive-foreground',
  border: 'border', input: 'input', ring: 'ring', sidebar: 'sidebar',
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

function rules(part: SkinPart, state: SkinState | null, box: SkinBox, assetUrl: (path: string) => string, mode: SkinMode): string[] {
  const suffix = state ? STATE_OVERRIDES[part]?.[state] ?? STATE_SELECTORS[state] : '';
  const surface = SELECTORS[part] ?? [`[data-skin="${part}"]`];
  const groups = declarations(part, box, assetUrl, mode);
  return (Object.keys(OWNERS) as (keyof typeof OWNERS)[]).map((group) => {
    const list = groups[group];
    if (!list.length) return '';
    // 表头单元格各自带有文字颜色与字重，直接设在单元格上。
    const targets = part === 'table.header' && (group === 'text' || group === 'all') ? surface.map((target) => `${target} th`) : surface;
    return `${targets.map((target) => `%MODE%${target}${PRIORITY}${part === 'toast' && group !== 'all' ? PLAIN_TOAST : OWNERS[group]}${suffix}`).join(',')}{${list.join(';')}}`;
  });
}

function declarations(part: SkinPart, box: SkinBox, assetUrl: (path: string) => string, mode: SkinMode): Record<keyof typeof OWNERS, string[]> {
  const bg: string[] = [], text: string[] = [], border: string[] = [], all: string[] = [];
  const { fill, shape, marks, texture, image } = box;

  // 从上到下：角标与色条、底纹、渐变；纯色放在 background-color。
  const layers: Layer[] = (marks ?? []).flatMap((mark, i) => markLayers(mark, pageNameVariable(mode, i)));
  if (texture) layers.push(...textureLayers(texture, assetUrl));
  if (fill && typeof fill !== 'string') layers.push([`linear-gradient(${fill.angle}deg,${fill.from},${fill.to})`, '0 0', '100% 100%', 'no-repeat']);
  // 状态可能去掉平时的渐变、底纹或色条，因此没有图层时也要写明。
  if (layers.length || marks === null || texture === null || fill !== undefined) {
    const column = (i: number, none: string) => layers.map((layer) => layer[i]).join(',') || none;
    bg.push(`background-image:${column(0, 'none')}`, `background-position:${column(1, '0 0')}`, `background-size:${column(2, 'auto')}`,
      `background-repeat:${column(3, 'repeat')}`, 'background-origin:border-box');
  }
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
    if (shape.style === 'pill') all.push('border-radius:9999px', 'clip-path:none');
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
function markLayers(mark: SkinMark, pageName: string): Layer[] {
  if (mark.kind === 'text') {
    if (mark.text !== PAGE_NAME) return [textLayer(mark, mark.text)];
    // 位置只取决于字高，可以事先算好；图片与宽度由页首元件提供。
    return [[`var(${pageName},none)`, textLayer(mark, '')[1], `var(${pageName}-size,0 0)`, 'no-repeat']];
  }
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
    return [[texture.scale === 1 ? url : `image-set(${url} ${texture.scale}x)`, '0 0', 'auto', 'repeat']];
  }
  const { color, size } = texture, cell = `${size}px ${size}px`;
  switch (texture.kind) {
    case 'contour': return [contourLayer(color, size)];
    case 'cross': return [crossLayer(color, size)];
    case 'halftone': return [halftoneLayer(color, size, texture.side)];
    case 'checker': return [[`repeating-conic-gradient(${color} 0 25%,transparent 0 50%)`, '0 0', `${size * 2}px ${size * 2}px`, 'repeat']];
    case 'dots': return [[`radial-gradient(circle at center,${color} 1px,transparent 1.5px)`, '0 0', cell, 'repeat']];
    case 'grid': return ['', '90deg,'].map((angle) => [`linear-gradient(${angle}${color} 1px,transparent 1px)`, '0 0', cell, 'repeat']);
    default: return [[`repeating-linear-gradient(135deg,${color} 0 1px,transparent 1px ${size}px)`, '0 0', 'auto', 'repeat']];
  }
}
