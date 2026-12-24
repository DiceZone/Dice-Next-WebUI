import { ASSET_LIMITS, type SkinFigure } from './assets';

/** 把 SVG 文件转换成皮肤自带的图形。只读取轮廓的坐标，不会执行或保留文件里的其他内容。 */

export type ShapeProblem = 'svg' | 'empty' | 'complex';
export class ShapeError extends Error { constructor(readonly problem: ShapeProblem) { super(problem); } }

type Point = [x: number, y: number];
/** 一段线：依次为控制点与终点，一个点是直线，两个点是二次曲线，三个点是三次曲线。 */
type Segment = Point[];
export interface Contour { start: Point; segments: Segment[]; closed: boolean }
/** SVG 的变换矩阵。 */
type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

const multiply = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const move = ([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point => [a * x + c * y + e, b * x + d * y + f];
const NUMBERS = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const numbers = (text: string | null | undefined): number[] => (text?.match(NUMBERS) ?? []).map(Number);

function transform(text: string | null): Matrix {
  let result: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, name, body] of (text ?? '').matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const [a = 0, b, c = 0, d = 0, e = 0, f = 0] = numbers(body), turn = (a * Math.PI) / 180, [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    if (name === 'matrix') result = multiply(result, [a, b ?? 0, c, d, e, f]);
    else if (name === 'translate') result = multiply(result, [1, 0, 0, 1, a, b ?? 0]);
    else if (name === 'scale') result = multiply(result, [a, 0, 0, b ?? a, 0, 0]);
    else if (name === 'rotate') result = multiply(multiply(multiply(result, [1, 0, 0, 1, b ?? 0, c]), [cos, sin, -sin, cos, 0, 0]), [1, 0, 0, 1, -(b ?? 0), -c]);
    else if (name === 'skewX') result = multiply(result, [1, 0, Math.tan(turn), 1, 0, 0]);
    else if (name === 'skewY') result = multiply(result, [1, Math.tan(turn), 0, 1, 0, 0]);
  }
  return result;
}

/** 椭圆弧换成三次曲线，每段不超过四分之一圈。 */
function arc([x1, y1]: Point, rx: number, ry: number, rotation: number, large: number, sweep: number, [x2, y2]: Point): Segment[] {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[[x2, y2]]];
  const phi = (rotation * Math.PI) / 180, [sin, cos] = [Math.sin(phi), Math.cos(phi)], [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const px = cos * dx + sin * dy, py = cos * dy - sin * dx, grow = Math.max(1, Math.hypot(px / rx, py / ry)), a = Math.abs(rx) * grow, b = Math.abs(ry) * grow;
  const under = Math.max(0, (a * a * b * b - a * a * py * py - b * b * px * px) / (a * a * py * py + b * b * px * px)), k = (large === sweep ? -1 : 1) * Math.sqrt(under);
  const cx = (k * a * py) / b, cy = (-k * b * px) / a, mx = cos * cx - sin * cy + (x1 + x2) / 2, my = sin * cx + cos * cy + (y1 + y2) / 2;
  const from = Math.atan2((py - cy) / b, (px - cx) / a);
  let turn = Math.atan2((-py - cy) / b, (-px - cx) / a) - from;
  if (sweep && turn < 0) turn += Math.PI * 2; else if (!sweep && turn > 0) turn -= Math.PI * 2;
  const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6)), step = turn / count, reach = (4 / 3) * Math.tan(step / 4);
  const at = (x: number, y: number): Point => [cos * a * x - sin * b * y + mx, sin * a * x + cos * b * y + my];
  return Array.from({ length: count }, (_, i): Segment => {
    const p = from + i * step, q = p + step, [sp, cp, sq, cq] = [Math.sin(p), Math.cos(p), Math.sin(q), Math.cos(q)];
    return [at(cp - reach * sp, sp + reach * cp), at(cq + reach * sq, sq - reach * cq), i === count - 1 ? [x2, y2] : at(cq, sq)];
  });
}

/** 每种指令需要的数值个数。 */
const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
/** 读取 path 的 d，全部换成绝对坐标。遇到写错的内容时保留之前的部分，与浏览器相同。 */
export function readPath(d: string): Contour[] {
  const contours: Contour[] = [];
  let [x, y] = [0, 0], start: Point = [0, 0], control: Point | null = null, last = '';
  const open = () => { let contour = contours[contours.length - 1]; if (!contour || contour.closed) { contour = { start: [x, y], segments: [], closed: false }; contours.push(contour); start = [x, y]; } return contour; };
  for (const [, letter, body] of d.matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    const upper = letter.toUpperCase(), relative = letter !== upper, takes = TAKES[upper];
    if (!contours.length && upper !== 'M') return contours;
    if (upper === 'Z') { const contour = contours[contours.length - 1]; if (contour) contour.closed = true; [x, y] = start; control = null; last = 'Z'; continue; }
    // 弧线的两个标志可以连写，例如 a1 1 0 01.5 2。
    const values = upper === 'A' ? [...body.matchAll(/([-+]?[\d.]+(?:e[-+]?\d+)?)[\s,]*([-+]?[\d.]+(?:e[-+]?\d+)?)[\s,]*([-+]?[\d.]+(?:e[-+]?\d+)?)[\s,]*([01])[\s,]*([01])[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi)].flatMap((match) => match.slice(1).map(Number)) : numbers(body);
    for (let i = 0; i + takes <= values.length && values.length; i += takes) {
      const part = values.slice(i, i + takes), point = (at: number): Point => [part[at] + (relative ? x : 0), part[at + 1] + (relative ? y : 0)];
      // M 之后多出的坐标按 L 处理。
      if (upper === 'M' && i === 0) { [x, y] = point(0); start = [x, y]; contours.push({ start, segments: [], closed: false }); control = null; last = 'M'; continue; }
      const { segments } = open(), here: Point = [x, y], mirror = (kinds: string): Point => (control && kinds.includes(last) ? [2 * x - control[0], 2 * y - control[1]] : here);
      let added: Segment[], next: Point | null = null;
      if (upper === 'H') added = [[[part[0] + (relative ? x : 0), y]]];
      else if (upper === 'V') added = [[[x, part[0] + (relative ? y : 0)]]];
      else if (upper === 'C') { next = point(2); added = [[point(0), next, point(4)]]; }
      else if (upper === 'S') { next = point(0); added = [[mirror('CS'), next, point(2)]]; }
      else if (upper === 'Q') { next = point(0); added = [[next, point(2)]]; }
      else if (upper === 'T') { next = mirror('QT'); added = [[next, point(0)]]; }
      else if (upper === 'A') added = arc(here, part[0], part[1], part[2], part[3], part[4], point(5));
      else added = [[point(0)]];
      segments.push(...added);
      [x, y] = added[added.length - 1][added[added.length - 1].length - 1];
      control = next; last = upper;
    }
  }
  return contours.filter(({ segments }) => segments.length);
}

/** 圆角矩形、圆、多边形等换成 path 的写法。 */
function describe(element: Element): string {
  const get = (name: string, fallback = 0) => numbers(element.getAttribute(name))[0] ?? fallback;
  const oval = (x: number, y: number, rx: number, ry: number) => (rx > 0 && ry > 0 ? `M${x - rx} ${y}A${rx} ${ry} 0 0 1 ${x + rx} ${y}A${rx} ${ry} 0 0 1 ${x - rx} ${y}Z` : '');
  switch (element.localName) {
    case 'path': return element.getAttribute('d') ?? '';
    case 'circle': return oval(get('cx'), get('cy'), get('r'), get('r'));
    case 'ellipse': return oval(get('cx'), get('cy'), get('rx'), get('ry'));
    case 'line': return `M${get('x1')} ${get('y1')}L${get('x2')} ${get('y2')}`;
    case 'polyline': case 'polygon': {
      const points = numbers(element.getAttribute('points'));
      return points.length < 4 ? '' : `M${points.join(' ')}${element.localName === 'polygon' ? 'Z' : ''}`;
    }
    case 'rect': {
      const [x, y, w, h] = [get('x'), get('y'), get('width'), get('height')], rx = Math.min(w / 2, get('rx', get('ry'))), ry = Math.min(h / 2, get('ry', rx));
      if (!(w > 0 && h > 0)) return '';
      return rx > 0 && ry > 0 ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
        : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    }
    default: return '';
  }
}

/** 不会直接显示的内容。 */
const SKIPPED = new Set(['defs', 'symbol', 'clipPath', 'mask', 'pattern', 'marker', 'metadata', 'title', 'desc', 'style', 'script', 'text', 'image', 'foreignObject', 'linearGradient', 'radialGradient', 'filter']);
type Style = Record<'fill' | 'stroke' | 'stroke-width' | 'fill-rule' | 'display' | 'visibility', string>;
const STYLES = ['fill', 'stroke', 'stroke-width', 'fill-rule', 'display', 'visibility'] as const;
interface Piece { contours: Contour[]; filled: boolean; line: number; even: boolean }

export function importShape(text: string): SkinFigure {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.getElementsByTagName('parsererror').length) throw new ShapeError('svg');
  // 绘图软件常把颜色写在 <style> 的类别里。
  const classes = new Map<string, string>();
  for (const sheet of root.getElementsByTagName('style')) for (const [, names, body] of (sheet.textContent ?? '').matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const [, name] of names.matchAll(/\.([\w-]+)/g)) classes.set(name, `${classes.get(name) ?? ''};${body}`);
  const box = numbers(root.getAttribute('viewBox')), canvas = [box[2] ?? numbers(root.getAttribute('width'))[0] ?? 0, box[3] ?? numbers(root.getAttribute('height'))[0] ?? 0];
  const pieces: Piece[] = [];
  const walk = (element: Element, parent: Style, matrix: Matrix, depth: number) => {
    if (depth > 24 || pieces.length > 2000) return;
    const own = `${(element.getAttribute('class') ?? '').split(/\s+/).map((name) => classes.get(name) ?? '').join(';')};${element.getAttribute('style') ?? ''}`, style = { ...parent };
    for (const name of STYLES) {
      const inline = [...own.matchAll(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;!]+)`, 'g'))].pop()?.[1].trim(), value = inline ?? element.getAttribute(name);
      if (value && value !== 'inherit') style[name] = value;
    }
    if (style.display === 'none') return;
    const here = multiply(matrix, transform(element.getAttribute('transform')));
    if (element.localName === 'use') {
      const target = root.ownerDocument.getElementById((element.getAttribute('href') ?? element.getAttribute('xlink:href') ?? '').slice(1));
      const at = multiply(here, [1, 0, 0, 1, numbers(element.getAttribute('x'))[0] ?? 0, numbers(element.getAttribute('y'))[0] ?? 0]);
      if (target?.localName === 'symbol') for (const child of target.children) walk(child, style, at, depth + 1);
      else if (target) walk(target, style, at, depth + 1);
      return;
    }
    const d = describe(element);
    if (d && style.visibility !== 'hidden') {
      const line = style.stroke === 'none' ? 0 : (numbers(style['stroke-width'])[0] ?? 1) * Math.sqrt(Math.abs(here[0] * here[3] - here[1] * here[2]));
      const contours = readPath(d).map((contour): Contour => ({ ...contour, start: move(here, contour.start), segments: contour.segments.map((segment) => segment.map((point) => move(here, point))) }));
      if (contours.length && (style.fill !== 'none' || line)) pieces.push({ contours, filled: style.fill !== 'none', line, even: style['fill-rule'] === 'evenodd' });
    }
    for (const child of element.children) if (!SKIPPED.has(child.localName)) walk(child, style, here, depth + 1);
  };
  walk(root, { fill: '#000', stroke: 'none', 'stroke-width': '1', 'fill-rule': 'nonzero', display: 'inline', visibility: 'visible' }, [1, 0, 0, 1, 0, 0], 0);

  // 铺满画布的底色不是图形的一部分。
  if (pieces.length > 1 && canvas[0] > 0) {
    const [left, top, right, bottom] = bounds(pieces[0].contours);
    if (pieces[0].filled && pieces[0].contours.length === 1 && right - left >= canvas[0] * 0.995 && bottom - top >= canvas[1] * 0.995) pieces.shift();
  }
  const filled = pieces.filter((piece) => piece.filled);
  if (filled.length) return normalize(filled.flatMap(({ contours, even }) => orient(contours, even)));
  if (!pieces.length) throw new ShapeError('empty');
  // 全部是线条时保留为线条图形，粗细取最常见的一种。
  const widths = pieces.map(({ line }) => line).sort((a, b) => a - b);
  return normalize(pieces.flatMap(({ contours }) => contours), widths[Math.floor(widths.length / 2)]);
}

const reverse = ({ start, segments, closed }: Contour): Contour => {
  const ends = [start, ...segments.map((segment) => segment[segment.length - 1])];
  return { start: ends[ends.length - 1], closed, segments: segments.map((segment, i): Segment => [...segment.slice(0, -1).reverse(), ends[i]]).reverse() };
};
/** 折线近似，用来计算方向与包含关系。 */
const outlineOf = ({ start, segments }: Contour): Point[] => [start, ...segments.flatMap((segment, i): Point[] => {
  const from = i ? segments[i - 1][segments[i - 1].length - 1] : start;
  return segment.length === 1 ? segment : [0.25, 0.5, 0.75, 1].map((t) => pointAt([from, ...segment], t));
})];
function pointAt(points: Point[], t: number): Point {
  let list = points;
  while (list.length > 1) list = list.slice(1).map(([x, y], i): Point => [list[i][0] + (x - list[i][0]) * t, list[i][1] + (y - list[i][1]) * t]);
  return list[0];
}
const area = (points: Point[]): number => points.reduce((sum, [x, y], i) => { const [a, b] = points[(i + 1) % points.length]; return sum + x * b - a * y; }, 0) / 2;
const inside = (points: Point[], [x, y]: Point): boolean => points.reduce((odd, [ax, ay], i) => {
  const [bx, by] = points[(i + 1) % points.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
}, false);

/** 统一为同方向相叠、反方向挖空的写法：几个部分重叠时不会互相抵消。 */
function orient(contours: Contour[], even: boolean): Contour[] {
  const outlines = contours.map(outlineOf), areas = outlines.map(area);
  if (even) return contours.map((contour, i) => {
    const depth = outlines.filter((other, at) => at !== i && Math.abs(areas[at]) > Math.abs(areas[i]) && inside(other, outlines[i][0])).length;
    return areas[i] > 0 === (depth % 2 === 0) ? contour : reverse(contour);
  });
  const largest = areas.reduce((best, value) => (Math.abs(value) > Math.abs(best) ? value : best), 0);
  return largest < 0 ? contours.map(reverse) : contours;
}

/** 轮廓实际占用的范围。 */
export function bounds(contours: readonly Contour[]): [left: number, top: number, right: number, bottom: number] {
  const result: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = ([x, y]: Point) => { result[0] = Math.min(result[0], x); result[1] = Math.min(result[1], y); result[2] = Math.max(result[2], x); result[3] = Math.max(result[3], y); };
  for (const { start, segments } of contours) {
    let from = start;
    add(start);
    for (const segment of segments) {
      const points = [from, ...segment];
      from = segment[segment.length - 1];
      add(from);
      // 曲线的最高、最低处：导数为零的位置。
      for (const axis of [0, 1] as const) for (const t of extremes(points.map((point) => point[axis]))) add(pointAt(points, t));
    }
  }
  return result;
}
function extremes(values: number[]): number[] {
  if (values.length === 2) return [];
  const [a, b, c, d] = values;
  const found = values.length === 3 ? [(a - b) / (a - 2 * b + c)] : (() => {
    const p = -a + 3 * b - 3 * c + d, q = 2 * (a - 2 * b + c), r = b - a, root = Math.sqrt(q * q - 4 * p * r);
    return Math.abs(p) < 1e-9 ? [-r / q] : [(-q + root) / (2 * p), (-q - root) / (2 * p)];
  })();
  return found.filter((t) => t > 0 && t < 1);
}

/** 写成规范的轮廓：坐标依 [place] 换算后取整，去掉没有长度的线段。 */
export function writePath(contours: readonly Contour[], place: (point: Point) => Point): string {
  return contours.map(({ start, segments, closed }) => {
    const at = (point: Point) => place(point).map(Math.round).join(' ');
    let last = at(start), body = '';
    for (const segment of segments) {
      const points = segment.map(at);
      if (points.every((point) => point === last)) continue;
      body += `${['L', 'Q', 'C'][points.length - 1]}${points.join(' ')}`;
      last = points[points.length - 1];
    }
    return body && `M${at(start)}${body}${closed ? 'Z' : ''}`;
  }).join('');
}

/** 去掉四周的空白，把高度换算为 1000。 */
function normalize(contours: Contour[], line = 0): SkinFigure {
  const [left, top, right, bottom] = bounds(contours), wide = right - left + line, high = bottom - top + line;
  if (!(wide > 0 && high > 0)) throw new ShapeError('empty');
  const [least, most] = ASSET_LIMITS.width, scale = 1000 / high, width = Math.round(wide * scale);
  if (width < least || width > most) throw new ShapeError('empty');
  const path = writePath(contours, ([x, y]) => [(x - left + line / 2) * scale, (y - top + line / 2) * scale]);
  if (!path) throw new ShapeError('empty');
  if (path.length > ASSET_LIMITS.shape) throw new ShapeError('complex');
  return { width, path, ...(line ? { line: Math.min(2000, Math.max(1, Math.round(line * scale))) } : {}) };
}
