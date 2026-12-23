import type { ActiveSkin } from './active';
import { compileSkin } from './compile';
import { parseSkin } from './parse';
import type { Skin } from './spec';

const manifests = import.meta.glob<unknown>('../../skins/*/skin.json', { eager: true, import: 'default' });
const images = import.meta.glob<string>('../../skins/*/images/*.{png,webp,jpg,jpeg}', { eager: true, import: 'default', query: '?url' });

/** 随面板附带的皮肤。 */
export const builtinSkins: Skin[] = Object.values(manifests)
  .map((manifest) => parseSkin(manifest).skin)
  .filter((skin): skin is Skin => !!skin);

export function compileBuiltin(id: string): ActiveSkin | null {
  const skin = builtinSkins.find((item) => item.id === id);
  return skin ? { id, modes: skin.modes, css: compileSkin(skin, (path) => images[`../../skins/${id}/${path}`] ?? '') } : null;
}
