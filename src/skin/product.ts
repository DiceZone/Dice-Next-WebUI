import { SKIN_PAGES } from './spec';

/**
 * 各个面板自己的部分。本目录的其余文件由 Dice!Next WebUI 与 CatOfficial 的面板共用，
 * CatOfficial 有自己的一份 product.ts，见 skins/SPEC.md 的“维护”。
 */

/** 浏览器里的存储名称：启用中的皮肤、是否停止特效、导入与自制的皮肤。index.html 使用相同的名称。 */
export const STORAGE = { skin: 'dice-skin', still: 'dice-skin-still', library: 'dice-skins' } as const;

/** 有页码的页面，页码就是所在的位置。 */
export const PAGES: readonly string[] = SKIN_PAGES;

/** 页首装饰文字使用的英文名称，与界面语言无关。 */
export const PAGE_NAMES: Record<string, string> = {
  '/': 'OVERVIEW', '/statistics': 'STATISTICS', '/playground': 'PLAYGROUND', '/adapters': 'CONNECTIONS', '/replies': 'REPLIES',
  '/qq-official': 'TEMPLATES', '/commands': 'COMMANDS', '/help': 'HELP', '/modules': 'MODULES', '/rules': 'RULES', '/decks': 'DECKS',
  '/files': 'FILES', '/groups': 'GROUPS', '/players': 'PLAYERS', '/logs': 'RECORDS', '/log-viewer': 'RECORDS', '/permissions': 'PERMISSIONS', '/banlist': 'PERMISSIONS',
  '/ai': 'MODELS', '/ai/chat': 'AI CHAT', '/ai/npc': 'NPC', '/ai/polish': 'POLISH', '/ai/translate': 'TRANSLATE', '/ai/knowledge': 'KNOWLEDGE',
  '/schedules': 'SCHEDULES', '/settings': 'SETTINGS', '/webui-settings': 'WEBUI', '/skin-editor': 'SKIN', '/notice-settings': 'NOTICES', '/cloud-services': 'CLOUD',
  '/mcp': 'MCP', '/performance': 'PERFORMANCE', '/feedback': 'FEEDBACK', '/backup': 'BACKUP', '/roadmap': 'ROADMAP', '/about': 'ABOUT',
};
