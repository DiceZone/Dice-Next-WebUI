import shapes from '../../skins/shapes.json';
import { parseHex } from './color';
import { type Corner, HALFTONE_ROWS, type SkinMark, type SkinTextMark } from './spec';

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

const GLYPHS = shapes.glyphs as unknown as Record<string, [advance: number, path: string]>;
/** 斜体的倾斜程度，约 10 度。 */
const SLANT = 0.18;

/** 从所在角量起的位置。负数会超出元件，由元件自身裁切。 */
const place = (at: Corner, x: number, y: number): string => {
  const axis = (far: boolean, offset: number) => (far ? `calc(100% - ${round(offset)}px)` : `${round(offset)}px`);
  return `${axis(at.endsWith('r'), x)} ${axis(at.startsWith('b'), y)}`;
};

/** 会画到基线以下的字符。 */
const DESCENDS = /[()/[\]_|Q%&?]/;
/** 页面名称最多占页首宽度的比例，避免在窄屏上压住标题。 */
export const PAGE_NAME_SPAN = 62;

/** 装饰文字。用字母轮廓绘制，不受系统字体影响；[content] 必须先经过 drawableText。 */
export function textLayer(mark: SkinTextMark, content: string): Layer {
  const { size, stretch, outline } = mark;
  const scale = size / 1000, margin = Math.ceil((DESCENDS.test(content) ? size * 0.25 : 0) + outline), slant = mark.italic ? SLANT : 0;
  let x = 0, path = '';
  for (const char of content) {
    const [advance, outlinePath] = GLYPHS[char] ?? [0, ''];
    path += outlinePath.replace(/(-?\d+) (-?\d+)/g, (_, px: string, py: string) =>
      `${round1(margin + x + (Number(px) * stretch + (1000 - Number(py)) * slant) * scale)} ${round1(margin + Number(py) * scale)}`);
    x += advance * stretch * scale + mark.spacing * size;
  }
  const width = Math.ceil(Math.max(0, x - mark.spacing * size) + slant * size) + margin * 2, height = Math.ceil(size) + margin * 2;
  const style = outline ? `fill='none' ${paint('stroke', mark.color)} stroke-width='${outline}'` : paint('fill', mark.color);
  const turned = mark.rotate !== 0;
  const turn = turned ? ` transform='${mark.rotate === 90 ? `translate(${height} 0) rotate(90)` : `translate(0 ${width}) rotate(-90)`}'` : '';
  const [w, h] = turned ? [height, width] : [width, height];
  return [svg(w, h, `<path d='${path}' ${style}${turn}/>`), place(mark.at, mark.x - margin, mark.y - margin), `${w}px ${h}px`, 'no-repeat'];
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
