// 日志消息的整理规则：图片、@、指令与场外发言。功能与公开的日志渲染器 TRPG-LogColorizer 一致
// （MIT，见 THIRD_PARTY/TRPG-LogColorizer-LICENSE.txt），但这里始终处理纯文字，由界面负责转义。

export interface LogItem {
  id: number;
  nickname: string;
  IMUserId: string;
  /** Unix 秒；认不出时间时为 0，原文放在 timeText。 */
  time: number;
  timeText?: string;
  message: string;
  isDice: boolean;
}

export type LogRole = 'host' | 'player' | 'dice' | 'hidden';

export interface RenderOptions {
  commandHide: boolean;
  imageHide: boolean;
  facePrefixHide: boolean;
  offTopicHide: boolean;
  mathHide: boolean;
  timeHide: boolean;
  userIdHide: boolean;
  yearHide: boolean;
  textIndent: boolean;
}

export const DEFAULT_OPTIONS: RenderOptions = {
  commandHide: false, imageHide: false, facePrefixHide: true, offTopicHide: false, mathHide: false,
  timeHide: false, userIdHide: true, yearHide: true, textIndent: true,
};

/** 图片标记：CQ 码（summary 里可能再夹一层方括号）、mirai 码、[图:地址]。 */
const IMAGE_CODE = /\[CQ:image,(?:[^[\]]|\[[^\]]*\])*\]|\[mirai:image:[^\]]+\]|\[(?:image|图):[^\]]+\]/g;
/** 图片与 @ 以外的标记（表情、回复、文件……）不显示。 */
const OTHER_CODE = /\[CQ:(?!image,|at,)[^\]]*\]|\[mirai:(?!image:)[^\]]*\]/g;
/** 官方骰娘附在图片与表情包前的标记，不是表情本身。 */
const FACE_PREFIX = /<faceType\s*=\s*\d+\b[^<>]*>/g;

const unescapeCq = (text: string) => text.replace(/&#44;/g, ',').replace(/&#91;/g, '[').replace(/&#93;/g, ']').replace(/&amp;/g, '&');

const qpic = (id: string) => `https://gchat.qpic.cn/gchatpic_new/0/0-0-${id.replace(/-/g, '').toUpperCase()}/0?term=2`;

/** 图片标记指向的地址；只接受 http(s) 与面板自己的接口，其余返回 null。 */
export function imageAddress(code: string): string | null {
  const body = code.slice(1, -1);
  let url = '';
  if (body.startsWith('CQ:image,')) {
    const unique = /(?:^|,)file_unique=([a-zA-Z0-9]{32})(?:,|$)/.exec(body);
    const file = /(?:^|,)file=(.*?)(?=,[A-Za-z_]+=|$)/.exec(body)?.[1] ?? '';
    const linked = /(?:^|,)url=(.*?)(?=,[A-Za-z_]+=|$)/.exec(body)?.[1] ?? '';
    const id = /^\{([A-Z0-9]+(?:-[A-Z0-9]+){4})\}/.exec(file) ?? /([A-Za-z0-9]{32,64})\.[a-zA-Z]+$/.exec(file);
    url = linked || (/^https?:/.test(file) ? file : unique ? qpic(unique[1]) : id ? qpic(id[1]) : '');
  } else if (body.startsWith('mirai:')) {
    const id = /\{([A-Z0-9]+(?:-[A-Z0-9]+){4})\}/.exec(body);
    url = id ? qpic(id[1]) : '';
  } else url = body.slice(body.indexOf(':') + 1);
  url = unescapeCq(url).replace(/[\t\r\n]+/g, '');
  return /^https?:\/\/[^\s]+$/i.test(url) || /^\/api\/[^\s]+$/.test(url) ? url : null;
}

export type Segment = { text: string } | { image: string | null };

/** 把整理好的消息拆成文字与图片。 */
export function splitImages(message: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const match of message.matchAll(IMAGE_CODE)) {
    if (match.index > last) out.push({ text: message.slice(last, match.index) });
    out.push({ image: imageAddress(match[0]) });
    last = match.index + match[0].length;
  }
  if (last < message.length) out.push({ text: message.slice(last) });
  return out;
}

/** 账号 → 名字；日志里的账号带平台前缀（QQ:123），@ 标记里只有号码，两种都登记。 */
export function accountNames(characters: { name: string; IMUserId: string }[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const { name, IMUserId } of characters) {
    if (!IMUserId) continue;
    for (const id of [IMUserId, IMUserId.replace(/^[A-Za-z-]+:/, '')]) if (!names.has(id)) names.set(id, name);
  }
  return names;
}

function showMentions(message: string, names: Map<string, string>): string {
  let text = message;
  if (text.includes('[CQ:at,')) {
    // QQ 的回复会连着给出两个相同的 @，只留一个。
    text = text.replace(/(\[CQ:at,[^\]]*qq=(\w+)[^\]]*\]) \[CQ:at,[^\]]*qq=\2[^\]]*\]/g, '$1')
      .replace(/\[CQ:at,([^\]]+)\]/g, (_, body: string) => {
        const fields = new Map(body.split(',').map((part) => {
          const at = part.indexOf('=');
          return [part.slice(0, at).trim(), unescapeCq(part.slice(at + 1))] as const;
        }));
        const id = fields.get('qq') ?? '';
        return `@${names.get(id) || (fields.get('name') || id).replace(/^@/, '')}`;
      });
  }
  // Discord 写作 <@123>，KOOK 写作 (met)123(met)。
  if (text.includes('<@')) text = text.replace(/<@!?(\w+)>/g, (code, id: string) => (names.has(id) ? `@${names.get(id)}` : code));
  if (text.includes('(met)')) text = text.replace(/\(met\)(\w+)\(met\)/g, (code, id: string) => (names.has(id) ? `@${names.get(id)}` : code));
  return text;
}

/** 按渲染选项整理一条消息；结果仍可能带有图片标记，由 splitImages 拆开。空字符串表示这条不显示。 */
export function formatMessage(raw: string, isDice: boolean, options: RenderOptions, names: Map<string, string>): string {
  let text = raw;
  if (options.facePrefixHide && text.includes('<faceType')) text = text.replace(FACE_PREFIX, '');
  if (text.includes('[')) {
    if (options.imageHide) text = text.replace(IMAGE_CODE, '');
    text = text.replace(OTHER_CODE, '');
  }
  text = showMentions(text, names);
  if (options.offTopicHide && !isDice) text = text.replace(/^\s*(?:@\S+\s+)*[（(].*/gm, '');
  if (options.commandHide) text = text.replace(/^[.。/](?![.。/])[\s\S]*$/, '');
  // 骰娘的回复里角色名带着尖括号（<希亚>掷出了……），显示时去掉。
  if (isDice && text.includes('<')) for (const name of new Set(names.values())) text = text.split(`<${name}>`).join(name);
  return text.trim();
}

// ─── QQ 图片密钥 ──────────────────────────────────────────────

export interface ImageKeys { private_rkey?: string; group_rkey?: string }

const NEW_HOST = 'multimedia.nt.qq.com.cn';

/** 这个地址需要附带密钥才打得开（新版 QQ 图床，日志里存的密钥约一小时后失效）。 */
export const needsImageKey = (url: string): boolean => url.includes(NEW_HOST) || /gchat\.qpic\.cn.*[?&]appid=140[67]\b/.test(url);

export function withImageKey(url: string, keys: ImageKeys | null): string {
  if (!keys || !needsImageKey(url)) return url;
  try {
    const target = new URL(url);
    const bare = (key?: string) => (key ?? '').trim().replace(/^&rkey=/, '');
    const [first, second] = target.searchParams.get('appid') === '1407'
      ? [keys.group_rkey, keys.private_rkey] : [keys.private_rkey, keys.group_rkey];
    const key = bare(first) || bare(second);
    if (!key) return url;
    target.protocol = 'https:';
    target.hostname = NEW_HOST;
    target.searchParams.set('rkey', key);
    return target.toString();
  } catch {
    return url;
  }
}
