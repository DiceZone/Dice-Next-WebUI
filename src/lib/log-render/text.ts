// 日志的文本形式：编辑视图里的文字，以及导入其他程序导出的日志文件。
import { imageAddress, type LogItem } from './message';
import { formatLogTime } from './model';

export interface ParsedLog { head: string; items: LogItem[] }

/**
 * 发言标题：「名字(账号) 日期 时间」。名字可以包含括号；整个名字可以套着尖括号；
 * 账号可以写成 <…> 或省略；日期可以用 / 或 -，也可以省略。
 */
const HEADER = /^(<[^<>\r\n]+>|[^<\r\n]+?)(\([^()\r\n]+\)|<[^<>\r\n]+>)?[ \t]+(\d{4}[/-]\d{1,2}[/-]\d{1,2} )?(\d{1,2}:\d{1,2}:\d{2})(?: #\d+)?[ \t]*\r?$/gm;
const QQ_EXPORT = /^(\d{4}-\d{2}-\d{2} \d{1,2}:\d{1,2}:\d{1,2})\s+(.+?)(\([^)]+\)|<[^>]+>)$/gm;
const SINANYA = /^<(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\.\d>\s+\[?([^\]]+)\]?:\s+([^\n]+)$/gm;
const RENDERED = /^((?:\d{4}\/\d{2}\/\d{2}\s)?\d{2}:\d{2}:\d{2})?<(.+?)(\([^)]+\))?>:(.*)$/gm;
const FVTT = /^\[(\d+\/\d+\/\d+, \d+:\d+:\d+ [AP]M)\] ([^\n]+)\n([\s\S]*)/;
const PAINTED = /^(?:(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})?<([^>]+)>|\[([^\]:]+)\])(.*)$/;

/** 时间文字 → Unix 秒；没有日期等无法换算的，保留原文。 */
function readTime(text: string, offsetMinutes: number): Pick<LogItem, 'time' | 'timeText'> {
  const parts = /^\s*(\d{4})[/-](\d{1,2})[/-](\d{1,2}) (\d{1,2}):(\d{1,2}):(\d{1,2})/.exec(text)?.slice(1).map(Number);
  if (!parts) return { time: 0, timeText: text.trim() };
  return { time: Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]) / 1000 - offsetMinutes * 60 };
}

/** 没写账号的发言人，按出现顺序分配一个编号，同名为同一人。 */
function accountNumbers() {
  const ids = new Map<string, string>();
  return (name: string) => {
    if (!ids.has(name)) ids.set(name, String(1001 + ids.size));
    return ids.get(name)!;
  };
}

type Speaker = Pick<LogItem, 'nickname' | 'IMUserId' | 'time' | 'timeText'> & { message?: string };

/** 按标题行切开；两个标题之间的文字是前一条的内容。 */
function splitBy(text: string, pattern: RegExp, read: (match: RegExpExecArray) => Speaker): ParsedLog | null {
  pattern.lastIndex = 0;
  const items: LogItem[] = [];
  let head = '', from = 0;
  const close = (end: number) => {
    const body = text.slice(from, end);
    if (items.length) items[items.length - 1].message += body;
    else head = body;
  };
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    close(match.index);
    const { message = '', ...speaker } = read(match);
    items.push({ id: -(items.length + 1), isDice: false, ...speaker, message });
    from = match.index + match[0].length;
  }
  if (!items.length) return null;
  close(text.length);
  for (const item of items) item.message = item.message.replace(/^\n/, '').trimEnd();
  return { head: head.trim() ? head : '', items };
}

function readJson(text: string): ParsedLog | null {
  if (!/^\s*\{/.test(text)) return null;
  try {
    const { items } = JSON.parse(text) as { items?: Partial<LogItem>[] };
    if (!Array.isArray(items) || typeof items[0]?.message !== 'string' || !('isDice' in items[0])) return null;
    return { head: '', items: items.map((item, index) => ({
      id: -(index + 1), nickname: String(item.nickname ?? ''), IMUserId: String(item.IMUserId ?? ''),
      time: Number(item.time) || 0, message: String(item.message ?? '').replace(/\r\n/g, '\n').trimEnd(),
      isDice: item.isDice === true,
    })) };
  } catch {
    return null;
  }
}

function readFvtt(text: string, offsetMinutes: number): ParsedLog | null {
  const account = accountNumbers();
  const items: LogItem[] = [];
  for (const block of text.split(/^-{27,}$/m)) {
    const match = FVTT.exec(block.trim());
    const at = match && /^(\d+)\/(\d+)\/(\d+), (\d+):(\d+):(\d+) ([AP])M$/.exec(match[1]);
    if (!match || !at || !match[3].trim()) continue;
    const [month, day, year, hour, minute, second] = at.slice(1, 7).map(Number);
    items.push({ id: -(items.length + 1), nickname: match[2], IMUserId: account(match[2]), isDice: false, message: match[3].trim(),
      time: Date.UTC(year, month - 1, day, hour % 12 + (at[7] === 'P' ? 12 : 0), minute, second) / 1000 - offsetMinutes * 60 });
  }
  return items.length ? { head: '', items } : null;
}

function readPainted(text: string, offsetMinutes: number): ParsedLog | null {
  const account = accountNumbers();
  const items: LogItem[] = [];
  let head = '';
  for (const line of text.split('\n')) {
    const match = PAINTED.exec(line);
    const name = match?.[2] ?? match?.[3];
    if (match && name) {
      items.push({ id: -(items.length + 1), nickname: name, IMUserId: account(name), isDice: false, message: match[4].trimStart(),
        ...(match[1] ? readTime(match[1], offsetMinutes) : { time: Math.floor(Date.now() / 1000) }) });
    } else if (items.length) items[items.length - 1].message += `\n${line}`;
    else if (line.trim()) head += `${line}\n`;
  }
  for (const item of items) item.message = item.message.trimEnd();
  return items.length ? { head, items } : null;
}

/** 认出日志的格式并拆成逐条消息；认不出时返回 null。时间按面板设置的时区理解。 */
export function parseLogText(raw: string, offsetMinutes: number): ParsedLog | null {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const account = accountNumbers();
  const bare = (id: string) => id.slice(1, -1);
  return readJson(text)
    ?? splitBy(text, HEADER, (match) => {
      let name = match[1], id = match[2];
      // 只写了「(账号) 时间」时，用账号当名字。
      if (!id && /^\([^()]+\)$/.test(name)) id = name;
      if (/^<.+>$/.test(name) || id === name) name = bare(name);
      return { nickname: name, IMUserId: id ? bare(id) : account(name), ...readTime((match[3] ?? '') + match[4], offsetMinutes) };
    })
    ?? splitBy(text, QQ_EXPORT, (match) => ({ nickname: match[2], IMUserId: `QQ:${bare(match[3])}`, ...readTime(match[1], offsetMinutes) }))
    ?? splitBy(text, SINANYA, (match) => ({ nickname: match[2], IMUserId: account(match[2]), message: match[3], ...readTime(match[1], offsetMinutes) }))
    ?? splitBy(text, RENDERED, (match) => ({ nickname: match[2], IMUserId: match[3] ? `QQ:${bare(match[3])}` : account(match[2]),
      message: match[4], ...readTime(match[1] ?? '', offsetMinutes) }))
    ?? readFvtt(text, offsetMinutes)
    ?? readPainted(text, offsetMinutes);
}

export const itemText = (item: LogItem, offsetMinutes: number): string =>
  `${item.nickname}${item.IMUserId ? `(${item.IMUserId})` : ''} ${formatLogTime(item, offsetMinutes, 'full')}\n${item.message}\n\n`;

export const logText = ({ head, items }: ParsedLog, offsetMinutes: number): string =>
  head + items.map((item) => itemText(item, offsetMinutes)).join('');

/**
 * 文字里没有「是不是骰娘」。编辑之后，按标题把这些信息从原来的消息接回来：
 * 先对上开头与结尾没动过的部分，中间改过的部分再逐条找。
 */
export function carryOver(before: LogItem[], after: LogItem[]): LogItem[] {
  const header = (item: LogItem) => `${item.nickname}\n${item.IMUserId}\n${item.time || item.timeText}`;
  const same = (a: LogItem, b: LogItem) => header(a) === header(b);
  const restore = (old: LogItem, item: LogItem): LogItem =>
    (old.message === item.message ? old : { ...old, message: item.message });
  const out = [...after];
  const shorter = Math.min(before.length, after.length);
  let start = 0, end = 0;
  while (start < shorter && same(before[start], after[start])) { out[start] = restore(before[start], after[start]); start += 1; }
  while (end < shorter - start && same(before[before.length - 1 - end], after[after.length - 1 - end])) {
    end += 1;
    out[after.length - end] = restore(before[before.length - end], after[after.length - end]);
  }
  const left = new Map<string, LogItem[]>();
  for (const item of before.slice(start, before.length - end)) left.set(header(item), [...(left.get(header(item)) ?? []), item]);
  // 新写的消息用没有出现过的负数编号。
  let fresh = before.reduce((lowest, item) => Math.min(lowest, item.id), 0);
  for (let index = start; index < after.length - end; index += 1) {
    const old = left.get(header(after[index]))?.shift();
    out[index] = old ? restore(old, after[index]) : { ...after[index], id: --fresh };
  }
  return out;
}

/** 保存成文件时，面板内的图片地址对其他程序没有意义。 */
export const portableText = (text: string): string =>
  text.replace(/\[图:[^\]]+\]/g, (code) => (imageAddress(code)?.startsWith('/') ? '[图片]' : code));

export const textFileName = (name: string): string =>
  `${name.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim() || 'log'}.txt`;
