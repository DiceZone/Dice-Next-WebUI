import { useEffect, useState } from 'react';
import { useActiveSkin } from './active';
import type { PageNameMark } from './compile';

/** 页首装饰文字使用的英文名称，与界面语言无关。 */
export const PAGE_NAMES: Record<string, string> = {
  '/': 'OVERVIEW', '/statistics': 'STATISTICS', '/playground': 'PLAYGROUND', '/adapters': 'CONNECTIONS', '/replies': 'REPLIES',
  '/qq-official': 'TEMPLATES', '/commands': 'COMMANDS', '/help': 'HELP', '/modules': 'MODULES', '/rules': 'RULES', '/decks': 'DECKS',
  '/files': 'FILES', '/groups': 'GROUPS', '/players': 'PLAYERS', '/logs': 'RECORDS', '/permissions': 'PERMISSIONS', '/banlist': 'PERMISSIONS',
  '/ai': 'MODELS', '/ai/chat': 'AI CHAT', '/ai/npc': 'NPC', '/ai/polish': 'POLISH', '/ai/translate': 'TRANSLATE', '/ai/knowledge': 'KNOWLEDGE',
  '/schedules': 'SCHEDULES', '/settings': 'SETTINGS', '/webui-settings': 'WEBUI', '/skin-editor': 'SKIN', '/notice-settings': 'NOTICES', '/cloud-services': 'CLOUD',
  '/mcp': 'MCP', '/performance': 'PERFORMANCE', '/feedback': 'FEEDBACK', '/backup': 'BACKUP', '/roadmap': 'ROADMAP', '/about': 'ABOUT',
};

export function pageName(path: string): string {
  for (let at = path; at.length > 1; at = at.slice(0, at.lastIndexOf('/'))) if (PAGE_NAMES[at]) return PAGE_NAMES[at];
  return PAGE_NAMES['/'];
}

type Draw = typeof import('./draw');

/** 皮肤在页首使用页面名称时，返回写在页首元件上的变量；否则不返回任何内容。 */
export function usePageNameStyle(): Record<string, string> | undefined {
  const marks = useActiveSkin((state) => state.skin?.names);
  const [draw, setDraw] = useState<Draw | null>(null);
  const wanted = !!marks?.length;
  useEffect(() => { if (wanted) void import('./draw').then(setDraw); }, [wanted]);
  if (!marks?.length || !draw) return undefined;
  return pageNameStyle(marks, pageName(location.hash.slice(1).split('?')[0]), draw);
}

export function pageNameStyle(marks: readonly PageNameMark[], name: string, draw: Draw): Record<string, string> {
  return Object.fromEntries(marks.flatMap(({ variable, mark }) => {
    const index = mark.kind === 'index', [image, , size] = index ? draw.indexLayer(mark, name) : draw.textLayer(mark, name), width = size.split(' ')[0];
    const span = index ? draw.INDEX_SPAN : draw.PAGE_NAME_SPAN, height = draw.pageNameHeight(mark);
    return [[variable, image], [`${variable}-size`, `min(${width},${span}%) auto`], ...(index ? [[`${variable}-width`, width]] : []),
      // 宽度受限时按比例缩小，高度也按同样的比例减少。
      [`${variable}-height`, `min(${height}px,${draw.round((span * height) / Number.parseFloat(width))}vw)`]];
  }));
}
