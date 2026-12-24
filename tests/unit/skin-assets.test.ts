import { describe, expect, it } from 'vitest';
import fonts from '../fixtures/skin-fonts.json';
import {
  ASSET_LIMITS,
  assetName,
  drawableText,
  isAssetName,
  readAssets,
  subset,
  usedAssets,
} from '../../src/skin/assets';
import { compileSkin, skinExtras } from '../../src/skin/compile';
import { loaderLetters, marqueeLayer } from '../../src/skin/draw';
import { FontError, importFont } from '../../src/skin/import-font';
import { importShape, ShapeError } from '../../src/skin/import-shape';
import { parseSkin } from '../../src/skin/parse';
import { flatten, platePolygon } from '../../src/skin/plate';
import { SPIN_MOVES } from '../../src/skin/spec';

/** 自行绘制的小字体：空格、H、O、o、Ø、骰。 */
const file = (kind: keyof typeof fonts) => Uint8Array.from(atob(fonts[kind]), (char) => char.charCodeAt(0));
const svg = (body: string, attributes = 'viewBox="0 0 100 100"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${body}</svg>`;
const problems = (input: Record<string, unknown>) => {
  const found: string[] = [];
  const assets = readAssets(input, (path, code) => found.push(`${path} ${code}`));
  return { assets, found };
};
const problemOf = async (run: () => unknown) => {
  try {
    await run();
  } catch (error) {
    return (error as ShapeError | FontError).problem;
  }
  return 'none';
};

describe('skin shapes from SVG', () => {
  it('crops to the drawing and scales it to a height of 1000', () => {
    expect(importShape(svg('<rect x="20" y="30" width="40" height="20"/>'))).toEqual({
      width: 2000,
      path: 'M0 0L2000 0L2000 1000L0 1000Z',
    });
  });

  it('applies transforms, styles, groups and references', () => {
    const shape = importShape(
      svg(
        '<defs><style>.a{fill:#123456}</style><path id="p" d="M0 0h10v10h-10z"/></defs><g transform="translate(5 5) scale(2)"><use href="#p" class="a"/><use href="#p" x="10" class="a"/></g>',
      ),
    );
    expect(shape.width).toBe(2000);
    expect(shape.path.match(/M/g)).toHaveLength(2);
  });

  it('keeps line art as lines', () => {
    const shape = importShape(
      svg('<path fill="none" stroke="#000" stroke-width="10" d="M10 10L90 10L90 90"/>'),
    );
    expect(shape.line).toBeGreaterThan(100);
    expect(shape.path).not.toContain('Z');
  });

  it('leaves out what is not drawn and the plain background', () => {
    const shape = importShape(
      svg(
        '<rect width="100" height="100" fill="#fff"/><rect x="40" y="40" width="20" height="20"/><rect x="0" y="0" width="5" height="5" display="none"/><rect x="0" y="0" width="5" height="5" fill="none"/>',
      ),
    );
    expect(shape).toEqual({ width: 1000, path: 'M0 0L1000 0L1000 1000L0 1000Z' });
  });

  it('writes only what the parser accepts', () => {
    for (const body of [
      '<circle cx="50" cy="50" r="40"/>',
      '<ellipse cx="50" cy="50" rx="40" ry="10"/>',
      '<polygon points="0,0 50,10 20,90"/>',
      '<rect width="80" height="30" rx="8"/>',
      '<path d="M10 80a30 20 30 0 1 60 0t10 10s5-9 9 3q4 4 8 0z"/>',
    ]) {
      const { assets, found } = problems({ shapes: { shape: importShape(svg(body)) } });
      expect(found, body).toEqual([]);
      expect(assets.shapes.get('shape')!.path.length, body).toBeGreaterThan(10);
    }
  });

  it('says why a file cannot be used', async () => {
    expect(await problemOf(() => importShape('not an svg'))).toBe('svg');
    expect(await problemOf(() => importShape('<html></html>'))).toBe('svg');
    expect(await problemOf(() => importShape(svg('<text>A</text>')))).toBe('empty');
    const long = Array.from({ length: 6000 }, (_, i) => `L${i % 100} ${(i * 7) % 100}`).join('');
    expect(await problemOf(() => importShape(svg(`<path d="M0 0${long}"/>`)))).toBe('complex');
  });
});

describe('skin fonts', () => {
  it.each(['ttf', 'otf', 'woff'] as const)('reads the outlines of a %s file', async (kind) => {
    const { glyphs, missing } = await importFont(file(kind), 'Ø骰夜');
    expect(missing).toEqual(['夜']);
    expect(Object.keys(glyphs).sort()).toEqual([' ', 'H', 'O', 'o', 'Ø', '骰'].sort());
    // 大写字母的高度为 1000，基线在 1000。
    expect(glyphs.H).toMatch(/^857 M143 1000L143 0L286 0L286 1000/);
    expect(glyphs.O).toContain(kind === 'otf' ? 'C' : 'Q');
    expect(glyphs[' ']).toBe('429');
    const { assets, found } = problems({ fonts: { mine: glyphs } });
    expect(found).toEqual([]);
    expect(assets.fonts.get('mine')!.骰[0]).toBe(1060);
  });

  it('says why a file cannot be used', async () => {
    expect(await problemOf(() => importFont(new Uint8Array([1, 2, 3])))).toBe('font');
    expect(await problemOf(() => importFont(new TextEncoder().encode('wOF2'.padEnd(64))))).toBe('woff2');
    expect(await problemOf(() => importFont(file('ttf').slice(0, 300)))).toBe('font');
  });
});

describe('shapes and fonts in a skin', () => {
  const square = { width: 1000, path: 'M0 0L1000 0L1000 1000L0 1000Z' };

  it('accepts names in any script and nothing that could end a reference', () => {
    for (const name of ['a', '花纹-1', 'é_2', '9']) expect(isAssetName(name), name).toBe(true);
    for (const name of ['', '-a', 'a b', 'a.b', 'a/b', '__proto__', 'a'.repeat(33)])
      expect(isAssetName(name), name).toBe(false);
    expect(assetName('@花纹')).toBe('花纹');
    expect(assetName('花纹')).toBe('');
  });

  it('keeps the size of a skin within bounds', () => {
    const many = Object.fromEntries(
      Array.from({ length: ASSET_LIMITS.shapes + 2 }, (_, i) => [`s${i}`, square]),
    );
    expect(problems({ shapes: many }).assets.shapes.size).toBe(ASSET_LIMITS.shapes);
    const long = { width: 1000, path: `M0 0${'L10000 10000'.repeat(1300)}` };
    const heavy = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`s${i}`, long]));
    const { assets, found } = problems({ shapes: heavy });
    expect(assets.shapes.size * long.path.length).toBeLessThanOrEqual(ASSET_LIMITS.total);
    expect(found[0]).toMatch(/asset_limit$/);
  });

  it('draws the characters a font has and falls back for the rest', () => {
    const font = { a: [500, 'M0 0L1 1'], 骰: [1000, 'M0 0L1 1'] } as const;
    expect(drawableText('ab骰子~', font)).toBe('aB骰');
    expect(drawableText('ab骰子')).toBe('AB');
    expect(Object.keys(subset(font, 'a1'))).toEqual(['a']);
  });

  it('finds the shapes and fonts that are in use', () => {
    const used = usedAssets({
      shapes: { a: square, b: square, c: square },
      parts: {
        card: {
          marks: [
            { kind: 'shape', shape: '@a' },
            { kind: 'text', text: '@c', face: '@mine' },
          ],
        },
        page: { effects: [{ kind: 'bands', shapes: ['@b'] }] },
      },
    });
    expect([...used.shapes]).toEqual(expect.arrayContaining(['a', 'b']));
    expect([...used.fonts]).toEqual(['mine']);
  });

  it('keeps the ends of an outline while the middle stretches', () => {
    const plate = {
      figure: { width: 4000, path: 'M250 0L3750 0L4000 500L3750 1000L250 1000L0 500Z' },
      height: 40,
      slice: [10, 12, 10, 12],
    } as const;
    const polygon = platePolygon(plate as never);
    expect(polygon).toMatch(/^polygon\(/);
    expect(polygon).toContain('100%');
    expect(flatten(plate.figure.path, 0.04).flat()).toHaveLength(6);
  });

  it('draws them without scripts or outside addresses', () => {
    const { skin, issues } = parseSkin({
      format: 1,
      id: 'assets',
      name: 'assets',
      colors: { light: {}, dark: {} },
      shapes: { a: square, line: { ...square, line: 40 } },
      fonts: { mine: { A: `900 ${square.path}`, 骰: `1000 ${square.path}` } },
      parts: {
        page: {
          texture: { kind: 'shape', shape: '@line' },
          effects: [
            { kind: 'bands', text: 'A骰', shapes: ['@a'], face: '@mine' },
            { kind: 'particles', shape: '@a' },
          ],
        },
        card: {
          shape: { style: 'custom', shape: '@a' },
          border: { color: '$primary' },
          marks: [{ kind: 'shape', shape: '@line', at: 'top' }],
        },
        'sign.new': { symbol: '@a' },
      },
    });
    expect(issues.filter(({ code }) => code !== 'contrast')).toEqual([]);
    const css = compileSkin(skin!);
    expect(css).toMatch(/clip-path:var\(--skin-plate-/);
    expect(css).not.toMatch(/url\((?!"data:image\/svg)/);
    expect(skinExtras(skin!).symbols).toBeTruthy();
  });

  it('leaves room for characters that are taller than a capital letter', () => {
    const own = {
      A: [1000, 'M0 0L1000 0L1000 1000Z'],
      骰: [1200, 'M0 -200L1200 -200L1200 1200Z'],
    } as const;
    const label = { text: 'A', face: own, size: 20, outline: 0, stretch: 1, spacing: 0, italic: false };
    const plain = loaderLetters(label).height;
    expect(plain).toBe(22);
    expect(loaderLetters({ ...label, text: '骰' }).height).toBe(plain + 8);
    const line = {
      kind: 'marquee',
      color: '#FFFFFFFF',
      size: 100,
      stretch: 1,
      y: 100,
      to: 'left',
      speed: 14,
    } as const;
    expect(marqueeLayer({ ...line, text: 'A', face: own })[0][2]).toMatch(/ 104px$/);
    expect(marqueeLayer({ ...line, text: '骰', face: own })[0][2]).toMatch(/ 144px$/);
  });

  it.each(SPIN_MOVES)('plays the %s movement only while effects are on', (move) => {
    const { skin } = parseSkin({
      format: 1,
      id: 'assets',
      name: 'assets',
      colors: { dark: {} },
      shapes: { a: square },
      parts: { loading: { spinner: { kind: 'shape', shape: '@a', move } } },
    });
    const css = compileSkin(skin!);
    expect(css).toContain('@keyframes dn-skin-turn');
    expect(css).toContain('animation:');
  });
});
