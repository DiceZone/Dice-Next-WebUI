import { ASSET_LIMITS } from './assets';
import { bounds, type Contour, writePath } from './import-shape';

/** 从 TTF、OTF、TTC 或 WOFF 文件里取出指定的字，只保留轮廓与宽度。不使用字体里的指令、连字与字距。 */

export type FontProblem = 'font' | 'woff2' | 'glyphs' | 'complex';
export class FontError extends Error { constructor(readonly problem: FontProblem) { super(problem); } }

/** 默认收录的字：英文字母、数字与常用符号。 */
const BASIC = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const SMALL = /[a-z]/;
/** 与大写字母等高绘制的方块字，从中日韩部首开始。 */
const WIDE = 0x2e80;

interface Font { units: number; find: (code: number) => number; advance: (glyph: number) => number; outline: (glyph: number) => Contour[] }

/** [extra] 为另外收录的字。没有收录成功的字放在 missing。 */
export async function importFont(bytes: Uint8Array, extra = ''): Promise<{ glyphs: Record<string, string>; missing: string[] }> {
  let font: Font;
  try { font = readFont(await tables(bytes)); } catch (error) { throw error instanceof FontError ? error : new FontError('font'); }
  const wanted = [...new Set([...BASIC, ...extra.replace(/\s/g, '')])];
  let chosen = wanted;
  for (;;) {
    const { glyphs, size, missing } = collect(font, chosen);
    if (!Object.keys(glyphs).some((char) => char !== ' ')) throw new FontError('glyphs');
    if (size <= ASSET_LIMITS.total * 0.75 && Object.keys(glyphs).length <= ASSET_LIMITS.glyphs) return { glyphs, missing: missing.filter((char) => extra.includes(char)) };
    // 笔画很多的字体先省去没有要求收录的小写字母。
    const fewer = chosen.filter((char) => !SMALL.test(char) || extra.includes(char));
    if (fewer.length === chosen.length) throw new FontError('complex');
    chosen = fewer;
  }
}

function collect(font: Font, chars: readonly string[]): { glyphs: Record<string, string>; size: number; missing: string[] } {
  // 以大写字母 H 的实际高度为准；没有时取常见的比例。
  const cap = ['H', 'E', 'X'].map((char) => { const glyph = font.find(char.charCodeAt(0)); return glyph ? -bounds(font.outline(glyph))[1] : 0; }).find((height) => height > 0 && Number.isFinite(height)) ?? font.units * 0.7;
  const glyphs: Record<string, string> = {}, missing: string[] = [];
  let size = 0;
  for (const char of chars) {
    const code = char.codePointAt(0)!, glyph = font.find(code);
    if (!glyph) { missing.push(char); continue; }
    // 方块字的字身比大写字母高，缩小后与大写字母上下对齐。
    const wide = code >= WIDE, scale = wide ? 1060 / font.units : 1000 / cap, base = wide ? 500 + font.units * 0.38 * scale : 1000;
    const path = writePath(font.outline(glyph).map((contour) => ({ ...contour, closed: true })), ([x, y]) => [x * scale, base + y * scale]), advance = Math.min(ASSET_LIMITS.advance, Math.max(0, Math.round(font.advance(glyph) * scale)));
    if (path.length > ASSET_LIMITS.glyph) { missing.push(char); continue; }
    if (!path && char !== ' ') { missing.push(char); continue; }
    glyphs[char] = path ? `${advance} ${path}` : `${advance}`;
    size += path.length;
  }
  return { glyphs, size, missing };
}
/* ── 文件结构 ─────────────────────────────────────────────── */

type Tables = Map<string, DataView>;
const tag = (view: DataView, at: number): string => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));

async function tables(bytes: Uint8Array): Promise<Tables> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), kind = tag(view, 0), out: Tables = new Map();
  if (kind === 'wOF2') throw new FontError('woff2');
  if (kind === 'wOFF') {
    for (let i = 0, count = view.getUint16(12); i < count; i++) {
      const at = 44 + i * 20, offset = view.getUint32(at + 4), packed = view.getUint32(at + 8), size = view.getUint32(at + 12);
      if (!NEEDED.has(tag(view, at)) || size > 32 << 20) continue;
      const data = bytes.subarray(offset, offset + packed);
      out.set(tag(view, at), new DataView(packed < size ? await inflate(data, size) : data.slice().buffer));
    }
    return out;
  }
  // 字体合集取第一套。
  const base = kind === 'ttcf' ? view.getUint32(12) : 0, version = tag(view, base);
  if (version !== 'OTTO' && version !== 'true' && view.getUint32(base) !== 0x00010000) throw new FontError('font');
  for (let i = 0, count = view.getUint16(base + 4); i < count; i++) {
    const at = base + 12 + i * 16;
    out.set(tag(view, at), new DataView(bytes.buffer, bytes.byteOffset + view.getUint32(at + 8), view.getUint32(at + 12)));
  }
  return out;
}
const NEEDED = new Set(['head', 'hhea', 'hmtx', 'maxp', 'cmap', 'loca', 'glyf', 'CFF ']);

async function inflate(data: Uint8Array, size: number): Promise<ArrayBuffer> {
  const reader = (new Response(data as BodyInit).body as ReadableStream<Uint8Array<ArrayBuffer>>).pipeThrough(new DecompressionStream('deflate')).getReader(), out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) { await reader.cancel(); throw new FontError('font'); }
    out.set(value, at); at += value.length;
  }
  return out.buffer;
}

function readFont(all: Tables): Font {
  const need = (name: string) => { const table = all.get(name); if (!table) throw new FontError('font'); return table; };
  const head = need('head'), hhea = need('hhea'), hmtx = need('hmtx'), units = head.getUint16(18), metrics = hhea.getUint16(34), count = need('maxp').getUint16(4);
  if (units < 16 || !metrics) throw new FontError('font');
  const cff = all.get('CFF ');
  return { units, find: characters(need('cmap')), advance: (glyph) => hmtx.getUint16(Math.min(glyph, metrics - 1) * 4),
    outline: cff ? postscript(cff) : trueType(need('glyf'), need('loca'), head.getInt16(50) !== 0, count, (glyph) => hmtx.getInt16(glyph < metrics ? glyph * 4 + 2 : metrics * 4 + (glyph - metrics) * 2)) };
}

/** 字符到字形的编号；没有时为 0。 */
function characters(cmap: DataView): (code: number) => number {
  let best: [score: number, at: number] = [0, 0];
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const at = cmap.getUint32(8 + i * 8), format = cmap.getUint16(at), platform = cmap.getUint16(4 + i * 8), encoding = cmap.getUint16(6 + i * 8);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)), score = !unicode ? 0 : format === 12 ? 2 : format === 4 ? 1 : 0;
    if (score > best[0]) best = [score, at];
  }
  const [score, at] = best;
  if (!score) throw new FontError('font');
  if (score === 2) {
    const groups = cmap.getUint32(at + 12);
    return (code) => {
      for (let low = 0, high = groups - 1; low <= high;) {
        const middle = (low + high) >> 1, group = at + 16 + middle * 12, first = cmap.getUint32(group);
        if (code < first) high = middle - 1; else if (code > cmap.getUint32(group + 4)) low = middle + 1; else return cmap.getUint32(group + 8) + code - first;
      }
      return 0;
    };
  }
  const double = cmap.getUint16(at + 6);
  return (code) => {
    if (code > 0xffff) return 0;
    for (let i = 0; i < double; i += 2) {
      if (code > cmap.getUint16(at + 14 + i)) continue;
      const first = cmap.getUint16(at + 16 + double + i), delta = cmap.getUint16(at + 16 + double * 2 + i), range = at + 16 + double * 3 + i, offset = cmap.getUint16(range);
      if (code < first) return 0;
      const glyph = offset ? cmap.getUint16(range + offset + (code - first) * 2) : code;
      return glyph ? (glyph + delta) & 0xffff : 0;
    }
    return 0;
  };
}

type Matrix = [number, number, number, number, number, number];
/** TrueType 轮廓。y 轴朝上的坐标在这里换成朝下。[bearing] 为左侧留白，轮廓以它为准左右平移。 */
function trueType(glyf: DataView, loca: DataView, long: boolean, count: number, bearing: (glyph: number) => number): (glyph: number) => Contour[] {
  const offset = (glyph: number) => (long ? loca.getUint32(glyph * 4) : loca.getUint16(glyph * 2) * 2);
  const read = (glyph: number, [a, b, c, d, e, f]: Matrix, depth: number): Contour[] => {
    if (glyph >= count || depth > 6 || offset(glyph) === offset(glyph + 1)) return [];
    let at = offset(glyph);
    const parts = glyf.getInt16(at);
    at += 10;
    if (parts < 0) {
      const out: Contour[] = [];
      for (let flags = 0x20; flags & 0x20;) {
        flags = glyf.getUint16(at);
        const child = glyf.getUint16(at + 2), words = flags & 1, places = flags & 2;
        at += 4;
        const [x, y] = !places ? [0, 0] : words ? [glyf.getInt16(at), glyf.getInt16(at + 2)] : [glyf.getInt8(at), glyf.getInt8(at + 1)];
        at += words ? 4 : 2;
        const ratio = () => { at += 2; return glyf.getInt16(at - 2) / 16384; };
        let [p, q, r, s] = [1, 0, 0, 1];
        if (flags & 8) p = s = ratio(); else if (flags & 0x40) { p = ratio(); s = ratio(); } else if (flags & 0x80) { p = ratio(); q = ratio(); r = ratio(); s = ratio(); }
        out.push(...read(child, [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * x + c * y + e, b * x + d * y + f], depth + 1));
      }
      return out;
    }
    const ends = Array.from({ length: parts }, (_, i) => glyf.getUint16(at + i * 2)), total = (ends[parts - 1] ?? -1) + 1, flags: number[] = [];
    at += parts * 2;
    at += 2 + glyf.getUint16(at);
    while (flags.length < total) {
      const flag = glyf.getUint8(at++);
      flags.push(flag);
      if (flag & 8) for (let times = glyf.getUint8(at++); times > 0 && flags.length < total; times--) flags.push(flag);
    }
    const line = (short: number, same: number) => {
      let value = 0;
      return flags.map((flag) => {
        if (flag & short) value += flag & same ? glyf.getUint8(at++) : -glyf.getUint8(at++);
        else if (!(flag & same)) { value += glyf.getInt16(at); at += 2; }
        return value;
      });
    };
    const xs = line(2, 16), ys = line(4, 32);
    return ends.flatMap((end, i): Contour[] => {
      const first = i ? ends[i - 1] + 1 : 0, size = end - first + 1;
      if (size < 2) return [];
      const points = Array.from({ length: size }, (_, k) => { const [x, y] = [xs[first + k], ys[first + k]]; return { on: (flags[first + k] & 1) === 1, at: [a * x + c * y + e, -(b * x + d * y + f)] as [number, number] }; });
      const middle = (p: [number, number], q: [number, number]): [number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      // 从轮廓上的点开始；没有时取两个控制点的中间。
      const from = points.findIndex(({ on }) => on), order = from < 0 ? points : [...points.slice(from), ...points.slice(0, from)];
      const start = from < 0 ? middle(points[size - 1].at, points[0].at) : order.shift()!.at;
      const segments: Contour['segments'] = [];
      let control: [number, number] | null = null;
      for (const point of [...order, { on: true, at: start }]) {
        if (point.on) { segments.push(control ? [control, point.at] : [point.at]); control = null; }
        else { if (control) segments.push([control, middle(control, point.at)]); control = point.at; }
      }
      return [{ start, segments, closed: true }];
    });
  };
  return (glyph) => (glyph >= count || offset(glyph) === offset(glyph + 1) ? [] : read(glyph, [1, 0, 0, 1, bearing(glyph) - glyf.getInt16(offset(glyph) + 2), 0], 0));
}

/* ── CFF ─────────────────────────────────────────────────── */

type Range = [from: number, to: number];
function indexOf(view: DataView, at: number): { items: Range[]; end: number } {
  const count = view.getUint16(at);
  if (!count) return { items: [], end: at + 2 };
  const size = view.getUint8(at + 2), base = at + 2 + (count + 1) * size;
  const offset = (i: number) => { let value = 0; for (let k = 0; k < size; k++) value = value * 256 + view.getUint8(at + 3 + i * size + k); return base + value; };
  return { items: Array.from({ length: count }, (_, i): Range => [offset(i), offset(i + 1)]), end: offset(count) };
}
function dictionary(view: DataView, [from, to]: Range): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let stack: number[] = [];
  for (let at = from; at < to;) {
    const byte = view.getUint8(at++);
    if (byte <= 21) { out.set(byte === 12 ? 1200 + view.getUint8(at++) : byte, stack); stack = []; }
    else if (byte === 28) { stack.push(view.getInt16(at)); at += 2; }
    else if (byte === 29) { stack.push(view.getInt32(at)); at += 4; }
    else if (byte === 30) {
      let text = '';
      for (let done = false; !done;) { const pair = view.getUint8(at++); for (const nibble of [pair >> 4, pair & 15]) { if (nibble === 15) { done = true; break; } text += ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', 'E', 'E-', '', '-'][nibble]; } }
      stack.push(Number(text));
    } else if (byte <= 246) stack.push(byte - 139);
    else if (byte <= 250) stack.push((byte - 247) * 256 + view.getUint8(at++) + 108);
    else stack.push(-(byte - 251) * 256 - view.getUint8(at++) - 108);
  }
  return out;
}

/** PostScript 轮廓（.otf）。 */
function postscript(view: DataView): (glyph: number) => Contour[] {
  const names = indexOf(view, view.getUint8(2)), tops = indexOf(view, names.end), strings = indexOf(view, tops.end), globals = indexOf(view, strings.end).items, top = dictionary(view, tops.items[0]);
  const chars = indexOf(view, top.get(17)?.[0] ?? 0).items;
  const locals = (dict: Map<number, number[]>): Range[] => {
    const [size, at] = dict.get(18) ?? [0, 0], own = size ? dictionary(view, [at, at + size]).get(19)?.[0] : undefined;
    return own ? indexOf(view, at + own).items : [];
  };
  const fonts = top.has(1236) ? indexOf(view, top.get(1236)![0]).items.map((range) => locals(dictionary(view, range))) : [locals(top)], select = top.get(1237)?.[0];
  const fontOf = (glyph: number): number => {
    if (!select) return 0;
    if (view.getUint8(select) === 0) return view.getUint8(select + 1 + glyph);
    let found = 0;
    for (let i = 0, count = view.getUint16(select + 1); i < count && view.getUint16(select + 3 + i * 3) <= glyph; i++) found = view.getUint8(select + 5 + i * 3);
    return found;
  };
  return (glyph) => (chars[glyph] ? charstring(view, chars[glyph], globals, fonts[fontOf(glyph)] ?? []) : []);
}

/** 执行 Type 2 指令并取得轮廓。提示线只计数，不使用。 */
function charstring(view: DataView, start: Range, globals: Range[], locals: Range[]): Contour[] {
  const contours: Contour[] = [], stack: number[] = [], store: number[] = [];
  let x = 0, y = 0, hints = 0, opened = false, steps = 0;
  const bias = (list: Range[]) => (list.length < 1240 ? 107 : list.length < 33900 ? 1131 : 32768);
  const at = (): [number, number] => [x, -y];
  const line = (dx: number, dy: number) => { x += dx; y += dy; contours[contours.length - 1]?.segments.push([at()]); };
  const curve = (a: number, b: number, c: number, d: number, e: number, f: number) => {
    x += a; y += b; const first = at();
    x += c; y += d; const second = at();
    x += e; y += f; contours[contours.length - 1]?.segments.push([first, second, at()]);
  };
  const hint = () => { hints += stack.length >> 1; opened = true; stack.length = 0; };
  /** 起点之前可能多出一个宽度值。 */
  const begin = (takes: number) => { const values = !opened && stack.length > takes ? stack.slice(1) : stack.slice(); opened = true; stack.length = 0; return values; };
  const go = (dx: number, dy: number) => { x += dx; y += dy; contours.push({ start: at(), segments: [], closed: true }); };
  const run = ([from, to]: Range, depth: number): boolean => {
    for (let i = from; i < to;) {
      if (++steps > 200000 || stack.length > 512) throw new FontError('font');
      const op = view.getUint8(i++);
      if (op >= 32 || op === 28) {
        if (op === 28) { stack.push(view.getInt16(i)); i += 2; }
        else if (op <= 246) stack.push(op - 139);
        else if (op <= 250) stack.push((op - 247) * 256 + view.getUint8(i++) + 108);
        else if (op <= 254) stack.push(-(op - 251) * 256 - view.getUint8(i++) - 108);
        else { stack.push(view.getInt32(i) / 65536); i += 4; }
        continue;
      }
      switch (op) {
        case 1: case 3: case 18: case 23: hint(); break;
        case 19: case 20: hint(); i += (hints + 7) >> 3; break;
        case 21: { const [dx, dy] = begin(2); go(dx ?? 0, dy ?? 0); break; }
        case 22: go(begin(1)[0] ?? 0, 0); break;
        case 4: go(0, begin(1)[0] ?? 0); break;
        case 5: for (let k = 0; k + 1 < stack.length; k += 2) line(stack[k], stack[k + 1]); stack.length = 0; break;
        case 6: case 7: stack.forEach((value, k) => { if ((k % 2 === 0) === (op === 6)) line(value, 0); else line(0, value); }); stack.length = 0; break;
        case 8: for (let k = 0; k + 5 < stack.length; k += 6) curve(stack[k], stack[k + 1], stack[k + 2], stack[k + 3], stack[k + 4], stack[k + 5]); stack.length = 0; break;
        case 24: { let k = 0; for (; k + 7 < stack.length; k += 6) curve(stack[k], stack[k + 1], stack[k + 2], stack[k + 3], stack[k + 4], stack[k + 5]); line(stack[k], stack[k + 1]); stack.length = 0; break; }
        case 25: { let k = 0; for (; k + 7 < stack.length; k += 2) line(stack[k], stack[k + 1]); curve(stack[k], stack[k + 1], stack[k + 2], stack[k + 3], stack[k + 4], stack[k + 5]); stack.length = 0; break; }
        case 26: { let k = stack.length % 4, side = k ? stack[0] : 0; for (; k + 3 < stack.length; k += 4) { curve(side, stack[k], stack[k + 1], stack[k + 2], 0, stack[k + 3]); side = 0; } stack.length = 0; break; }
        case 27: { let k = stack.length % 4, side = k ? stack[0] : 0; for (; k + 3 < stack.length; k += 4) { curve(stack[k], side, stack[k + 1], stack[k + 2], stack[k + 3], 0); side = 0; } stack.length = 0; break; }
        case 30: case 31: {
          let across = op === 31;
          for (let k = 0; k + 3 < stack.length; k += 4) {
            const rest = stack.length - k === 5 ? stack[k + 4] : 0;
            if (across) curve(stack[k], 0, stack[k + 1], stack[k + 2], rest, stack[k + 3]); else curve(0, stack[k], stack[k + 1], stack[k + 2], stack[k + 3], rest);
            across = !across;
          }
          stack.length = 0; break;
        }
        case 10: case 29: {
          const list = op === 10 ? locals : globals, called = list[(stack.pop() ?? 0) + bias(list)];
          if (!called || depth > 10) throw new FontError('font');
          if (run(called, depth + 1)) return true;
          break;
        }
        case 11: return false;
        case 14: return true;
        case 12: {
          const more = view.getUint8(i++), s = stack;
          if (more === 34) { curve(s[0], 0, s[1], s[2], s[3], 0); curve(s[4], 0, s[5], -s[2], s[6], 0); s.length = 0; }
          else if (more === 35) { curve(s[0], s[1], s[2], s[3], s[4], s[5]); curve(s[6], s[7], s[8], s[9], s[10], s[11]); s.length = 0; }
          else if (more === 36) { curve(s[0], s[1], s[2], s[3], s[4], 0); curve(s[5], 0, s[6], s[7], s[8], -(s[1] + s[3] + s[7])); s.length = 0; }
          else if (more === 37) {
            const dx = s[0] + s[2] + s[4] + s[6] + s[8], dy = s[1] + s[3] + s[5] + s[7] + s[9], wide = Math.abs(dx) > Math.abs(dy);
            curve(s[0], s[1], s[2], s[3], s[4], s[5]); curve(s[6], s[7], s[8], s[9], wide ? s[10] : -dx, wide ? -dy : s[10]); s.length = 0;
          } else calculate(more, s, store);
          break;
        }
        default: stack.length = 0;
      }
    }
    return false;
  };
  run(start, 0);
  return contours.filter(({ segments }) => segments.length);
}
/** 少数字体在指令里使用的四则运算。 */
function calculate(op: number, stack: number[], store: number[]): void {
  const pop = () => stack.pop() ?? 0;
  if (op === 9) stack.push(Math.abs(pop()));
  else if (op === 10) stack.push(pop() + pop());
  else if (op === 11) { const b = pop(); stack.push(pop() - b); }
  else if (op === 12) { const b = pop(); stack.push(pop() / (b || 1)); }
  else if (op === 14) stack.push(-pop());
  else if (op === 18) pop();
  else if (op === 20) { const key = pop(); store[key & 31] = pop(); }
  else if (op === 21) stack.push(store[pop() & 31] ?? 0);
  else if (op === 24) stack.push(pop() * pop());
  else if (op === 27) { const value = pop(); stack.push(value, value); }
  else if (op === 28) { const b = pop(), a = pop(); stack.push(b, a); }
}
