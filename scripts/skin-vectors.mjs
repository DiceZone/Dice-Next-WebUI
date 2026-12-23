// 用 WebUI 的解析结果更新 skins/vectors.json；App 的测试用它核对自己的解析。
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const { outputFiles: [bundle] } = await build({ stdin: { contents: "export * from './parse'; export * from './spec';", resolveDir: fileURLToPath(new URL('src/skin/', root)) },
  bundle: true, format: 'esm', write: false });
const { parseSkin, DEFAULT_COLORS, SKIN_PARTS, SKIN_STATES } = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

const cases = JSON.parse(await readFile(new URL('skins/vector-cases.json', root), 'utf8'));
for (const entry of (await readdir(new URL('skins/', root), { withFileTypes: true })).filter((item) => item.isDirectory()))
  cases.push({ name: entry.name, input: JSON.parse(await readFile(new URL(`skins/${entry.name}/skin.json`, root), 'utf8')) });
const text = `${JSON.stringify({ spec: { states: SKIN_STATES, colors: DEFAULT_COLORS, parts: SKIN_PARTS },
  cases: cases.map(({ name, input }) => ({ name, input, output: parseSkin(input) })) }, null, 1)}\n`;
await writeFile(new URL('skins/vectors.json', root), text);
