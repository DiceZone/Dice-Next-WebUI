import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { EDITABLE_PARTS, freeId, issueTarget, readColor, setIn, writeColor } from '../../src/skin/edit';
import { joinSentences } from '../../src/skin/issues';
import { skinEditorCopy } from '../../src/i18n/skin-editor';
import {
  buildPack,
  checkSource,
  openPack,
  PACK_LIMITS,
  PackError,
  type SkinSource,
} from '../../src/skin/pack';
import { parseSkin } from '../../src/skin/parse';
import { SKIN_COLOR_KEYS, SKIN_STATES, type SkinIssue } from '../../src/skin/spec';
import { readZip, writeZip } from '../../src/skin/zip';

const text = (value: string) => new TextEncoder().encode(value);
const manifest = {
  format: 1,
  id: 'sample',
  name: { 'zh-Hans': '示例' },
  version: '1.2',
  colors: { light: {} },
  parts: { card: { fill: '#FFFFFF' } },
};
const pack = (files: Record<string, string | Uint8Array>) =>
  new Blob([
    writeZip(
      Object.entries(files).map(([name, data]) => ({
        name,
        data: typeof data === 'string' ? text(data) : data,
      })),
    ) as BlobPart,
  ]);
const problem = async (file: Blob) => {
  try {
    await openPack(file);
  } catch (error) {
    if (error instanceof PackError) return error.problem;
    throw error;
  }
  return 'opened';
};

describe('zip', () => {
  it('reads back what it wrote, including names outside ASCII', async () => {
    const files = [
      { name: 'skin.json', data: text('{}') },
      { name: 'images/底.png', data: Uint8Array.from([0, 255, 1]) },
      { name: 'empty', data: new Uint8Array() },
    ];
    const entries = readZip(writeZip(files));
    expect(entries.map(({ name }) => name)).toEqual(files.map(({ name }) => name));
    for (const [i, entry] of entries.entries()) expect([...(await entry.read())]).toEqual([...files[i].data]);
  });

  it('writes the same file as the App', () => {
    const zip = writeZip([
      { name: 'skin.json', data: text('{}') },
      { name: 'images/a.png', data: Uint8Array.from({ length: 300 }, (_, i) => i % 256) },
    ]);
    // Dice-Next-App 的 test/skin_pack_test.dart 核对同一个值。
    expect(createHash('sha256').update(zip).digest('hex')).toBe(
      '589a353ec4d1f37ea407f18f40a9abf2bb813c56c03cda8bee4289f7eba40cf9',
    );
  });

  /** 与其他软件压缩的文件一样使用 deflate。 */
  const compressed = (content: Uint8Array, claimed = content.length) => {
    const packed = deflateRawSync(content),
      zip = writeZip([{ name: 'a', data: packed }]);
    const view = new DataView(zip.buffer),
      central = 31 + packed.length;
    view.setUint16(8, 8, true);
    view.setUint32(22, claimed, true);
    view.setUint16(central + 10, 8, true);
    view.setUint32(central + 24, claimed, true);
    return zip;
  };
  it('reads compressed entries', async () => {
    const content = text('Dice!Next '.repeat(500));
    expect(new TextDecoder().decode(await readZip(compressed(content))[0].read())).toBe(
      new TextDecoder().decode(content),
    );
  });
  it('stops when an entry is larger than it claims', async () => {
    await expect(readZip(compressed(new Uint8Array(4_000_000), 100))[0].read()).rejects.toThrow();
  });
  it('rejects damaged files', () => {
    expect(() => readZip(text('not a zip'))).toThrow();
    const zip = writeZip([{ name: 'a', data: text('a') }]);
    expect(() => readZip(zip.slice(0, -4))).toThrow();
  });
});

describe('skin packs', () => {
  it('round-trips the manifest exactly as written', async () => {
    const source: SkinSource = {
      manifest: { ...manifest, future: { kept: true } },
      images: {},
      css: '.x{color:red}',
    };
    const opened = await openPack(buildPack(source));
    expect(opened.source).toEqual(source);
    expect(opened.skin.id).toBe('sample');
  });
  it('accepts a folder around the files and a bare skin.json', async () => {
    expect(await problem(pack({ 'sample/skin.json': JSON.stringify(manifest), '__MACOSX/x': '' }))).toBe(
      'opened',
    );
    expect(await problem(new Blob([`\ufeff${JSON.stringify(manifest)}`]))).toBe('opened');
  });
  it('explains why a file cannot be used', async () => {
    expect(await problem(new Blob(['PK damaged']))).toBe('not_pack');
    expect(await problem(pack({ 'readme.txt': 'x' }))).toBe('no_manifest');
    expect(await problem(pack({ 'a/b/skin.json': '{}' }))).toBe('no_manifest');
    expect(await problem(pack({ 'skin.json': '{' }))).toBe('manifest');
    expect(await problem(pack({ 'skin.json': '{"format":1}' }))).toBe('rejected');
    expect(await problem(pack({ 'skin.json': JSON.stringify(manifest), 'images/a.png': '<svg/>' }))).toBe(
      'image',
    );
    expect(
      await problem(
        pack({ 'skin.json': JSON.stringify(manifest), 'web.css': 'x'.repeat(PACK_LIMITS.css + 1) }),
      ),
    ).toBe('too_large');
    expect(await problem(new Blob([new Uint8Array(PACK_LIMITS.file + 1)]))).toBe('too_large');
  });
  it('reports images the pack does not contain', () => {
    const { issues } = checkSource({
      manifest: { ...manifest, parts: { page: { texture: { kind: 'image', src: 'images/a.png' } } } },
      images: {},
      css: '',
    });
    expect(issues).toContainEqual({ level: 'warning', path: 'images/a.png', code: 'missing_image' });
  });
});

describe('editing', () => {
  it('changes one value without touching the rest', () => {
    const next = setIn(manifest, ['parts', 'card', 'states', 'hover', 'fill'], '$accent');
    expect(next.parts.card).toEqual({ fill: '#FFFFFF', states: { hover: { fill: '$accent' } } });
    expect(manifest.parts.card).toEqual({ fill: '#FFFFFF' });
    expect(setIn(next, ['parts', 'card', 'states', 'hover', 'fill'], undefined).parts.card).toEqual({
      fill: '#FFFFFF',
    });
    expect(setIn({ a: { b: null } }, ['a', 'b'], undefined)).toEqual({});
  });
  it('keeps the way a color was written', () => {
    for (const value of ['$primary', '$foreground/12', '#112233', '#11223380'])
      expect(writeColor(readColor(value))).toBe(value);
    expect(readColor({}).token).toBeNull();
  });
  it('chooses an unused id', () => {
    expect(freeId('my-skin', [])).toBe('my-skin');
    expect(freeId('my-skin', ['my-skin', 'my-skin-2'])).toBe('my-skin-3');
  });
  it('finds the setting behind each problem', () => {
    const at = (path: string) => issueTarget({ level: 'warning', path, code: 'value' } satisfies SkinIssue);
    expect(at('parts.button.primary.states.hover.fill')).toEqual({
      tab: 'parts',
      part: 'button.primary',
      state: 'hover',
    });
    expect(at('parts.button.fill')).toEqual({ tab: 'parts', part: 'button', state: null });
    expect(at('colors.dark.card')).toEqual({ tab: 'colors', mode: 'dark' });
    expect(at('parts.unknown')).toBeNull();
  });
  it('has copy for every part, color, state and problem in four languages', () => {
    const { issues } = parseSkin({
      ...manifest,
      colors: { light: { extra: '#000000', card: 'red' } },
      parts: { nope: {}, card: { foo: 1, border: 1, marks: Array(9).fill({}), states: { hover: {} } } },
    });
    const keys = [
      ...EDITABLE_PARTS.map((part) => `part_${part.replace('.', '_')}`),
      ...SKIN_COLOR_KEYS.map((key) => `color_${key}`),
      ...SKIN_STATES.map((state) => `state_${state}`),
      ...['too_large', 'not_pack', 'no_manifest', 'manifest', 'image', 'rejected'].map(
        (name) => `pack_${name}`,
      ),
      ...issues.map(({ code }) => `issue_${code.startsWith('unknown_') ? 'unknown' : code}`),
    ];
    for (const [language, copy] of Object.entries(skinEditorCopy))
      for (const key of keys) expect(copy[key], `${language}: ${key}`).toBeTruthy();
  });

  it('joins sentences the way each language writes them', () => {
    expect(joinSentences(['The ID is not valid.', 'Enter a name.'])).toBe(
      'The ID is not valid. Enter a name.',
    );
    expect(joinSentences(['标识格式不正确。', '至少填写一种语言的名称。'])).toBe(
      '标识格式不正确。至少填写一种语言的名称。',
    );
  });
});
