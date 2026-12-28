// 日志渲染器的数据：消息、角色、颜色与账号关联。所有修改只在浏览器里，不会写回已保存的日志。
import { accountNames, formatMessage, type LogItem, type LogRole, type RenderOptions } from './message';
import { stripMath } from './tex';

export interface LogCharacter {
  name: string;
  IMUserId: string;
  role: LogRole;
  color: string;
}

export interface LogDocument {
  /** 第一条消息之前认不出格式的文字，只在编辑时保留。 */
  head: string;
  items: LogItem[];
  characters: LogCharacter[];
  /** 账号关联：被关联角色的键 → 它并入的角色的键。同一个人换了账号或名字时使用。 */
  links: Record<string, string>;
}

export const EMPTY_DOCUMENT: LogDocument = { head: '', items: [], characters: [], links: {} };

export const characterKey = (who: { name: string; IMUserId: string }) => `${who.name}-${who.IMUserId}`;
export const itemKey = (item: LogItem) => `${item.nickname}-${item.IMUserId}`;

/** 易读的角色颜色，与公开的日志渲染器一致。 */
export const PALETTE = ['#db2777', '#ea580c', '#f472b6', '#c084fc', '#0284c7', '#94a3b8', '#4b5563'] as const;

const COLOR_KEY = 'dn-log-colors';
const COLOR_LIMIT = 1000;

/** 角色颜色按名字记在浏览器里，同一个角色在别的日志里沿用。 */
export function loadColors(): Map<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(COLOR_KEY) ?? '[]');
    return new Map(Array.isArray(saved) ? saved.filter((entry): entry is [string, string] =>
      Array.isArray(entry) && typeof entry[0] === 'string' && /^#[0-9a-f]{6}$/i.test(String(entry[1]))) : []);
  } catch {
    return new Map();
  }
}

export function saveColors(colors: Map<string, string>): void {
  try {
    localStorage.setItem(COLOR_KEY, JSON.stringify([...colors].slice(-COLOR_LIMIT)));
  } catch { /* 存不下时，这次打开期间仍然有效。 */ }
}

const defaultRole = (item: LogItem): LogRole =>
  item.isDice ? 'dice' : item.nickname.toLowerCase().startsWith('ob') ? 'hidden' : 'player';

/**
 * 从消息里整理出角色。已有的角色保留类型与颜色；不再出现的角色去掉。
 * 骰娘排在主持人后面，其余按出场顺序。
 */
export function collectCharacters(items: LogItem[], known: LogCharacter[], colors: Map<string, string>): LogCharacter[] {
  const present = new Map<string, LogItem>();
  for (const item of items) {
    const key = itemKey(item);
    if (!present.has(key)) present.set(key, item);
  }
  const out = known.filter((who) => present.delete(characterKey(who)));
  let next = out.length;
  for (const item of present.values()) {
    let color = colors.get(item.nickname);
    if (!color) {
      color = PALETTE[next % PALETTE.length];
      next += 1;
      colors.set(item.nickname, color);
    }
    const who: LogCharacter = { name: item.nickname, IMUserId: item.IMUserId, role: defaultRole(item), color };
    if (who.role !== 'dice') out.push(who);
    else {
      let at = out.length;
      while (at > 0 && out[at - 1].role !== 'host' && out[at - 1].role !== 'dice') at -= 1;
      out.splice(at, 0, who);
    }
  }
  return out;
}

/** 去掉指向已不存在的角色的关联。 */
export function pruneLinks(links: Record<string, string>, characters: LogCharacter[]): Record<string, string> {
  const keys = new Set(characters.map(characterKey));
  const kept = Object.entries(links).filter(([from, to]) => keys.has(from) && keys.has(to));
  return kept.length === Object.keys(links).length ? links : Object.fromEntries(kept);
}

export function withItems(doc: LogDocument, items: LogItem[], colors: Map<string, string>, head = doc.head): LogDocument {
  const characters = collectCharacters(items, doc.characters, colors);
  return { head, items, characters, links: pruneLinks(doc.links, characters) };
}

/** 把一个角色并入另一个角色；不留链条，原本关联到它的也一并转过去。 */
export function link(doc: LogDocument, from: string, to: string): LogDocument {
  const target = doc.links[to] ?? to;
  if (from === target) return doc;
  const links: Record<string, string> = { ...doc.links, [from]: target };
  for (const [key, value] of Object.entries(links)) if (value === from) links[key] = target;
  return { ...doc, links };
}

export function unlink(doc: LogDocument, from: string): LogDocument {
  const { [from]: _removed, ...links } = doc.links;
  return { ...doc, links };
}

/** 同一账号用过的几个名字，全部关联到排在最前面的那个。返回新关联的个数。 */
export function linkSameAccount(doc: LogDocument): { doc: LogDocument; linked: number } {
  const first = new Map<string, string>();
  let next = doc, linked = 0;
  for (const who of doc.characters) {
    const key = characterKey(who);
    if (!who.IMUserId) continue;
    const target = first.get(who.IMUserId);
    if (!target) { first.set(who.IMUserId, key); continue; }
    if ((next.links[key] ?? key) === (next.links[target] ?? target)) continue;
    next = link(next, key, target);
    linked += 1;
  }
  return { doc: next, linked };
}

/** 角色改名：发言人与正文里的 <旧名字> 一起换。 */
export function rename(doc: LogDocument, key: string, name: string): LogDocument {
  const who = doc.characters.find((item) => characterKey(item) === key);
  if (!who || !name || name === who.name) return doc;
  const renamed = characterKey({ name, IMUserId: who.IMUserId });
  const items = doc.items.map((item) => {
    const speaker = item.IMUserId === who.IMUserId && item.nickname === who.name;
    const message = item.message.split(`<${who.name}>`).join(`<${name}>`);
    return speaker || message !== item.message ? { ...item, message, nickname: speaker ? name : item.nickname } : item;
  });
  // 改成已有角色的名字时，两个角色合为一个。
  const merged = doc.characters.some((item) => characterKey(item) === renamed);
  const characters = merged ? doc.characters.filter((item) => item !== who)
    : doc.characters.map((item) => (item === who ? { ...item, name } : item));
  const swap = (value: string) => (value === key ? renamed : value);
  const links = Object.fromEntries(Object.entries(doc.links).map(([from, to]) => [swap(from), swap(to)])
    .filter(([from, to]) => from !== to));
  return { ...doc, items, characters, links };
}

export function removeCharacter(doc: LogDocument, key: string): LogDocument {
  const characters = doc.characters.filter((who) => characterKey(who) !== key);
  return { ...doc, characters, items: doc.items.filter((item) => itemKey(item) !== key), links: pruneLinks(doc.links, characters) };
}

// ─── 显示 ────────────────────────────────────────────────────

/** 预览里的一行：关联到别的角色时，名字与账号换成那个角色的。 */
export interface LogRow {
  item: LogItem;
  /** 最终归属的角色的键。 */
  who: string;
  name: string;
  account: string;
  role: LogRole;
  dice: boolean;
  /** 整理后的消息，可能带有图片标记。 */
  text: string;
}

export function visibleRows(doc: LogDocument, options: RenderOptions): LogRow[] {
  const byKey = new Map(doc.characters.map((who) => [characterKey(who), who]));
  const names = accountNames(doc.characters);
  const resolved = new Map<string, { who: LogCharacter; hidden: boolean } | null>();
  const rows: LogRow[] = [];
  for (const item of doc.items) {
    const key = itemKey(item);
    let entry = resolved.get(key);
    if (entry === undefined) {
      const own = byKey.get(key);
      const who = byKey.get(doc.links[key] ?? key) ?? own;
      entry = who ? { who, hidden: own?.role === 'hidden' || who.role === 'hidden' } : null;
      resolved.set(key, entry);
    }
    if (!entry || entry.hidden) continue;
    const { who } = entry;
    const dice = item.isDice || who.role === 'dice';
    let text = formatMessage(item.message, dice, options, names);
    if (options.mathHide) text = stripMath(text);
    if (!text) continue;
    rows.push({ item, who: characterKey(who), name: who.name, account: who.IMUserId, role: who.role, dice, text });
  }
  return rows;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** 日志里的时间，按面板设置的时区显示。 */
export function formatLogTime(item: LogItem, offsetMinutes: number, style: 'full' | 'clock' | 'date'): string {
  if (!item.time) return style === 'date' ? '' : item.timeText ?? '';
  const at = new Date((item.time + offsetMinutes * 60) * 1000);
  const date = `${at.getUTCFullYear()}/${pad(at.getUTCMonth() + 1)}/${pad(at.getUTCDate())}`;
  const clock = `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}:${pad(at.getUTCSeconds())}`;
  return style === 'date' ? date : style === 'clock' ? clock : `${date} ${clock}`;
}
