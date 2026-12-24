import { CircleStop, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { useActiveSkin } from './active';

/** 停止特效后，网页根元素带有 data-skin-still；index.html 在首次绘制前就会写入。 */
const KEY = 'dice-skin-still';
const saved = (): boolean => { try { return !!localStorage.getItem(KEY); } catch { return false; } };

export const useStill = create<{ still: boolean; toggle: () => void }>()((set, get) => ({
  still: saved(),
  toggle: () => {
    const still = !get().still;
    try { if (still) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* 只在本次打开期间生效 */ }
    document.documentElement.toggleAttribute('data-skin-still', still);
    set({ still });
  },
}));

/** 系统要求减少动态效果时，面板原本就不播放任何动画。 */
export const prefersStill = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 停止或播放特效的按钮；皮肤没有特效时返回 null。编辑器预览时由 [previewing] 指定是否含有特效。 */
export function useMotionToggle(previewing?: boolean) {
  const { t } = useTranslation();
  const { still, toggle } = useStill();
  const available = useActiveSkin((state) => !!state.skin?.motion);
  if (!(previewing ?? available) || prefersStill()) return null;
  return { still, toggle, icon: still ? Sparkles : CircleStop, label: t(still ? 'skin.motion_play' : 'skin.motion_stop') };
}
