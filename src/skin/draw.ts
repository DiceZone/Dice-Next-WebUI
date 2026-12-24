import shapes from '../../skins/shapes.json';
import { parseHex } from './color';
import { type Corner, HALFTONE_ROWS, LOGIN_NAME, SKIN_PAGES, type SkinEffect, type SkinIndexMark, type SkinMark, type SkinTextMark } from './spec';

/** 样式表里的一层背景：图片、位置、大小、重复方式。 */
export type Layer = [image: string, position: string, size: string, repeat: string];

export const round = (value: number): number => Math.round(value * 1000) / 1000;
const round1 = (value: number): number => Math.round(value * 10) / 10;
export const dataUrl = (svg: string): string => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`;
export const paint = (attribute: 'fill' | 'stroke', hex: string): string => {
  const [, , , alpha] = parseHex(hex);
  return `${attribute}='${hex.slice(0, 7)}'${alpha === 255 ? '' : ` ${attribute}-opacity='${round(alpha / 255)}'`}`;
};
const svg = (width: number, height: number, body: string, box = ''): string =>
  dataUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'${box}>${body}</svg>`);

/** line 是细线字母，只有中心线，需要描边；页码组合里的编号也使用它。 */
const GLYPHS = { bold: shapes.glyphs, mono: shapes.mono, line: shapes.line } as unknown as Record<SkinTextMark['face'], Record<string, [advance: number, path: string]>>;
/** 斜体的倾斜程度，约 10 度。 */
const SLANT = 0.18;

/** 从所在角量起的位置。负数会超出元件，由元件自身裁切。 */
const place = (at: Corner, x: number, y: number): string => {
  const axis = (far: boolean, offset: number) => (far ? `calc(100% - ${round(offset)}px)` : `${round(offset)}px`);
  return `${axis(at.endsWith('r'), x)} ${axis(at.startsWith('b'), y)}`;
};

/** 一行字母的轮廓与宽度；size 为大写字母的高度。 */
function letters(content: string, { face, size, stretch, spacing, slant = 0, x: left, y: top }: {
  face: SkinTextMark['face']; size: number; stretch: number; spacing: number; slant?: number; x: number; y: number;
}): [path: string, width: number] {
  const scale = size / 1000;
  let x = 0, path = '';
  for (const char of content) {
    const [advance, outline] = GLYPHS[face][char] ?? [0, ''];
    path += outline.replace(/(-?\d+) (-?\d+)/g, (_, px: string, py: string) =>
      `${round1(left + x + (Number(px) * stretch + (1000 - Number(py)) * slant) * scale)} ${round1(top + Number(py) * scale)}`);
    x += advance * stretch * scale + spacing * size;
  }
  return [path, Math.max(0, x - spacing * size)];
}

/** 会画到基线以下的字符。 */
const DESCENDS = /[()/[\]_|Q%&?]/;
/** 页面名称最多占页首宽度的比例，避免在窄屏上压住标题。 */
export const PAGE_NAME_SPAN = 62;
/** 页码组合颜色较实，在页首里最多占的比例；标题会为它让出位置。 */
export const INDEX_SPAN = 40;

/** 装饰文字。用字母轮廓绘制，不受系统字体影响；[content] 必须先经过 drawableText。 */
export function textLayer(mark: SkinTextMark, content: string): Layer {
  // 细线字母的线条粗细，默认约为字高的八分之一。
  const { size } = mark, outline = mark.outline || (mark.face === 'line' ? round(size * 0.12) : 0);
  const margin = Math.ceil((DESCENDS.test(content) ? size * 0.25 : 0) + outline), slant = mark.italic ? SLANT : 0;
  const [path, length] = letters(content, { ...mark, slant, x: margin, y: margin });
  const width = Math.ceil(length + slant * size) + margin * 2, height = Math.ceil(size) + margin * 2;
  const style = outline ? `fill='none' ${paint('stroke', mark.color)} stroke-width='${outline}'` : paint('fill', mark.color);
  const turned = mark.rotate !== 0;
  const turn = turned ? ` transform='${mark.rotate === 90 ? `translate(${height} 0) rotate(90)` : `translate(0 ${width}) rotate(-90)`}'` : '';
  const [w, h] = turned ? [height, width] : [width, height];
  return [svg(w, h, `<path d='${path}' ${style}${turn}/>`), place(mark.at, mark.x - margin, mark.y - margin), `${w}px ${h}px`, 'no-repeat'];
}

/** 页码组合的高度与页码字高之比。App 的 skin_painter.dart 使用相同的排版。 */
export const INDEX_HEIGHT = 0.95;
/** 页首里的装饰文字未缩小时的高度。 */
export const pageNameHeight = (mark: SkinTextMark | SkinIndexMark): number => Math.ceil(mark.size * (mark.kind === 'index' ? INDEX_HEIGHT : 1));
/** 编号字形右侧的空隙，靠右对齐时不计算在内。 */
const DIGIT_GAP = 0.14;
/** 页码与页面名称的组合。登录页为 00，其余页面按 SKIN_PAGES 的顺序编号。 */
export function indexLayer(mark: SkinIndexMark, name: string): Layer {
  const { size, ink } = mark, two = (value: number) => String(value).padStart(2, '0');
  const at = name === LOGIN_NAME ? '00' : two(SKIN_PAGES.indexOf(name) + 1);
  // 圆形数字会稍微超出上缘。
  const edge = Math.ceil(size * 0.02);
  const [number, reach] = letters(at, { face: 'bold', size, stretch: 0.95, spacing: -0.03, x: 0, y: edge });
  const [title, titleWidth] = letters(name, { face: 'bold', size: size * 0.25, stretch: 1, spacing: 0.1, x: size * 0.28, y: edge + size * 0.695 });
  // 编号与小字靠右对齐，名称较长时与名称的末尾对齐。
  const count = `// ${at} / ${two(SKIN_PAGES.length)}`, counterLook = { face: 'line', size: size * 0.18, stretch: 1, spacing: 0, x: 0, y: edge + size * 0.22 } as const;
  const labelLook = { face: 'bold', size: size * 0.095, stretch: 1, spacing: 0.4, x: 0, y: edge + size * 0.5 } as const;
  const [counterWidth, labelWidth] = [letters(count, counterLook)[1] - DIGIT_GAP * counterLook.size, letters(mark.label, labelLook)[1]];
  const right = Math.max(size * 0.28 + titleWidth, reach + size * 0.1 + Math.max(counterWidth, labelWidth));
  const [counter] = letters(count, { ...counterLook, x: right - counterWidth }), [label] = letters(mark.label, { ...labelLook, x: right - labelWidth });
  const width = Math.ceil(right), height = Math.ceil(size * INDEX_HEIGHT) + edge;
  // 数字在约三分之二高处平切，名称紧接在切口下方。
  const body = `<svg width='${width}' height='${round(edge + size * 0.68)}'><path d='${number}' ${paint('fill', mark.color)}/></svg><g ${paint('fill', ink)}><path d='${title}'/><path d='${label}'/></g><path d='${counter}' fill='none' ${paint('stroke', ink)} stroke-width='${round(counterLook.size * 0.13)}'/>`;
  return [svg(width, height, body), place(mark.at, mark.x, mark.y - (mark.at.startsWith('t') ? edge : 0)), `${width}px ${height}px`, 'no-repeat'];
}

/** 从所在角向内逐渐变淡的点阵。 */
export function dotsLayer({ at, size, rows, color }: Extract<SkinMark, { kind: 'dots' }>): Layer {
  const reach = size * rows, x = at.endsWith('r') ? 1 : 0, y = at.startsWith('b') ? 1 : 0, all = `width='${reach}' height='${reach}'`;
  const body = `<defs><pattern id='p' width='${size}' height='${size}' patternUnits='userSpaceOnUse'><circle cx='${size / 2}' cy='${size / 2}' r='${round(size / 7)}' ${paint('fill', color)}/></pattern>`
    + `<radialGradient id='g' cx='${x}' cy='${y}' r='1'><stop stop-color='#fff'/><stop offset='1' stop-color='#fff' stop-opacity='0'/></radialGradient>`
    + `<mask id='m'><rect ${all} fill='url(#g)'/></mask></defs><rect ${all} fill='url(#p)' mask='url(#m)'/>`;
  return [svg(reach, reach, body), place(at, 0, 0), `${reach}px ${reach}px`, 'no-repeat'];
}

export function bracketLayer(mark: Extract<SkinMark, { kind: 'bracket' }>): Layer {
  const { at, size, width, inset } = mark, half = width / 2, far = size - half;
  const x = at.endsWith('r') ? far : half, y = at.startsWith('b') ? far : half;
  const path = `M${x} ${at.startsWith('b') ? 0 : size}V${y}H${at.endsWith('r') ? 0 : size}`;
  return [svg(size, size, `<path d='${path}' fill='none' ${paint('stroke', mark.color)} stroke-width='${width}'/>`), place(at, inset, inset), `${size}px ${size}px`, 'no-repeat'];
}

/** 等高线。图块的上下左右可以无缝拼接。 */
export const contourLayer = (color: string, size: number): Layer => [
  svg(size, size, `<path d='${shapes.contour}' fill='none' ${paint('stroke', color)} stroke-width='${round(1000 / size)}'/>`, " viewBox='0 0 1000 1000'"),
  '0 0', `${size}px ${size}px`, 'repeat'];

/** 方格加上两条对角线。 */
export const latticeLayer = (color: string, size: number): Layer => [
  svg(size, size, `<path d='M0 .5H${size}M.5 0V${size}M0 0L${size} ${size}M${size} 0L0 ${size}' fill='none' ${paint('stroke', color)}/>`), '0 0', `${size}px ${size}px`, 'repeat'];

/** 动态背景里横向重复的一行大字，与重复一次的宽度。垂直位置从顶栏下方算起。App 的 skin_effects.dart 使用相同的间隔。 */
export function marqueeLayer({ text, color, size, stretch, y }: Extract<SkinEffect, { kind: 'marquee' }>): [layer: Layer, period: number] {
  const [path, length] = letters(text, { face: 'bold', size, stretch, spacing: 0.02, x: 0, y: size * 0.02 });
  const period = Math.ceil(length + size * 0.4), height = Math.ceil(size * 1.04);
  return [[svg(period, height, `<path d='${path}' ${paint('fill', color)}/>`), `0 calc(${y}% + var(--topbar-under,0px)*${round(1 - y / 100)})`, `${period}px ${height}px`, 'repeat-x'], period];
}

export function crossLayer(color: string, size: number): Layer {
  const middle = Math.floor(size / 2) + 0.5, arm = Math.max(2.5, Math.round(size / 10) + 0.5);
  return [svg(size, size, `<path d='M${middle - arm} ${middle}H${middle + arm}M${middle} ${middle - arm}V${middle + arm}' ${paint('stroke', color)}/>`), '0 0', `${size}px ${size}px`, 'repeat'];
}

/** 半调网点：靠边缘的一行最大，向内逐行缩小，单双行错开半格。 */
export function halftoneLayer(color: string, size: number, side: 'top' | 'bottom'): Layer {
  const height = size * HALFTONE_ROWS;
  let dots = '';
  for (let row = 0; row < HALFTONE_ROWS; row++) {
    const y = round((row + 0.5) * size), radius = round((size / 2) * (1 - (row + 0.5) / HALFTONE_ROWS));
    for (const x of row % 2 ? [0, size] : [size / 2]) dots += `<circle cx='${x}' cy='${side === 'top' ? y : height - y}' r='${radius}'/>`;
  }
  return [svg(size, height, `<g ${paint('fill', color)}>${dots}</g>`), side === 'top' ? '0 0' : '0 100%', `${size}px ${height}px`, 'repeat-x'];
}
