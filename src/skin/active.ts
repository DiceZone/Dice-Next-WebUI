import { create } from 'zustand';
import type { PageNameMark } from './compile';
import type { SkinMode } from './spec';

/**
 * 当前启用的皮肤。保存的是编译好的样式：index.html 在首次绘制前直接写入页面，
 * 刷新时不会先闪过默认外观。没有启用皮肤时，这里什么都不做。
 */
export const SKIN_STORAGE_KEY = 'dice-skin';
export const SKIN_STYLE_ID = 'dn-skin';

export interface ActiveSkin {
  id: string; modes: SkinMode[]; css: string;
  /** 页首里显示页面英文名称的装饰文字。 */
  names?: PageNameMark[];
}

function read(): ActiveSkin | null {
  try {
    const value = JSON.parse(localStorage.getItem(SKIN_STORAGE_KEY) ?? 'null') as Partial<ActiveSkin> | null;
    return typeof value?.id === 'string' && typeof value.css === 'string' && Array.isArray(value.modes) ? value as ActiveSkin : null;
  } catch { return null; }
}

function paint(css: string | null): void {
  let style = document.getElementById(SKIN_STYLE_ID);
  if (css === null) { style?.remove(); return; }
  if (!style) {
    style = document.createElement('style');
    style.id = SKIN_STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

export const useActiveSkin = create<{ skin: ActiveSkin | null; set: (skin: ActiveSkin | null) => void }>()((set) => ({
  skin: read(),
  set: (skin) => {
    // 无法写入浏览器存储时，皮肤仍在本次打开期间生效。
    try {
      if (skin) localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify(skin)); else localStorage.removeItem(SKIN_STORAGE_KEY);
    } catch { /* ignore */ }
    paint(skin?.css ?? null);
    set({ skin });
  },
}));

/** 只提供一种明暗的皮肤会固定面板的明暗模式。 */
export const lockedMode = (skin: ActiveSkin | null): SkinMode | null => (skin?.modes.length === 1 ? skin.modes[0] : null);
export const useLockedMode = (): SkinMode | null => useActiveSkin((state) => lockedMode(state.skin));

/** 面板更新后编译结果可能不同；启动后重新编译一次，有变化才替换。 */
export async function refreshActiveSkin(): Promise<void> {
  const current = useActiveSkin.getState().skin;
  if (!current) return;
  const { compileBuiltin } = await import('./builtin');
  const next = compileBuiltin(current.id);
  if (useActiveSkin.getState().skin !== current) return;
  if (!next || JSON.stringify(next) !== JSON.stringify(current)) useActiveSkin.getState().set(next);
}
