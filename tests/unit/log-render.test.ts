import { describe, expect, it } from 'vitest';
import {
  accountNames,
  DEFAULT_OPTIONS,
  formatMessage,
  imageAddress,
  type LogItem,
  splitImages,
  withImageKey,
} from '../../src/lib/log-render/message';
import {
  characterKey,
  EMPTY_DOCUMENT,
  formatLogTime,
  link,
  linkSameAccount,
  removeCharacter,
  rename,
  unlink,
  visibleRows,
  withItems,
} from '../../src/lib/log-render/model';
import { carryOver, logText, parseLogText, portableText, textFileName } from '../../src/lib/log-render/text';

const OFFSET = 480;
const NOON = 1798430400; // 2026-12-28 12:00:00 (UTC+8)
const item = (id: number, nickname: string, IMUserId: string, message: string, isDice = false): LogItem => ({
  id,
  nickname,
  IMUserId,
  time: NOON + id,
  message,
  isDice,
});
const open = (items: LogItem[]) => withItems(EMPTY_DOCUMENT, items, new Map());
const shown = (text: string, options = {}, isDice = false, names = new Map<string, string>()) =>
  formatMessage(text, isDice, { ...DEFAULT_OPTIONS, ...options }, names);

describe('message formatting', () => {
  it('accepts only web and panel addresses for images', () => {
    expect(imageAddress('[CQ:image,file=https://example.com/a.png?x=1&amp;y=2]')).toBe(
      'https://example.com/a.png?x=1&y=2',
    );
    expect(imageAddress('[CQ:image,file=a.png,url=https://example.com/b.png,subType=0]')).toBe(
      'https://example.com/b.png',
    );
    expect(imageAddress('[图:/api/logs/images/log1_a%20b.png]')).toBe('/api/logs/images/log1_a%20b.png');
    for (const code of [
      '[图:javascript:alert(1)]',
      '[图:data:text/html,x]',
      '[图:../../config.json]',
      '[图://evil.example/a.png]',
      '[图:file:///C:/a.png]',
    ])
      expect(imageAddress(code), code).toBeNull();
  });

  it('splits text and images, including a summary with nested brackets', () => {
    expect(splitImages('看[CQ:image,summary=[动画表情],file=https://example.com/a.png]完')).toEqual([
      { text: '看' },
      { image: 'https://example.com/a.png' },
      { text: '完' },
    ]);
    expect(splitImages('[图片]')).toEqual([{ text: '[图片]' }]);
  });

  it('replaces mentions, drops other codes and removes brackets around names in dice replies', () => {
    const names = accountNames([{ name: '阿澈', IMUserId: 'QQ:10001' }]);
    expect(
      shown('[CQ:reply,id=5][CQ:at,qq=10001] [CQ:at,qq=10001] 过来[CQ:face,id=1]', {}, false, names),
    ).toBe('@阿澈 过来');
    expect(shown('[CQ:at,qq=2,name=@路人]', {}, false, names)).toBe('@路人');
    expect(shown('<阿澈>掷出了 35', {}, true, names)).toBe('阿澈掷出了 35');
    expect(shown('<阿澈>掷出了 35', {}, false, names)).toBe('<阿澈>掷出了 35');
  });

  it('applies the display options', () => {
    expect(shown('.ra侦查', { commandHide: true })).toBe('');
    expect(shown('……沉默', { commandHide: true })).toBe('……沉默');
    expect(shown('。。。', { commandHide: true })).toBe('。。。');
    expect(shown('（等我）\n推开门', { offTopicHide: true })).toBe('推开门');
    expect(shown('（骰娘说明）', { offTopicHide: true }, true)).toBe('（骰娘说明）');
    expect(shown('看[图:/api/logs/images/a.png]', { imageHide: true })).toBe('看');
    expect(shown('<faceType=1,faceId="",ext="a">你好')).toBe('你好');
  });

  it('adds the current key only to QQ image addresses that need one', () => {
    const keys = { private_rkey: '&rkey=P', group_rkey: '&rkey=G' };
    expect(
      withImageKey('https://multimedia.nt.qq.com.cn/download?appid=1407&fileid=x&rkey=old', keys),
    ).toContain('rkey=G');
    expect(withImageKey('https://gchat.qpic.cn/download?appid=1406&fileid=x', keys)).toMatch(
      /^https:\/\/multimedia\.nt\.qq\.com\.cn\/.*rkey=P$/,
    );
    expect(withImageKey('https://example.com/a.png', keys)).toBe('https://example.com/a.png');
  });
});

describe('characters', () => {
  const doc = open([
    item(1, '希亚', 'QQ:1', '开始'),
    item(2, '阿澈', 'QQ:2', '<阿澈>来了'),
    item(3, '阿澈二号', 'QQ:2', '换名字'),
    item(4, '骰娘', 'QQ:9', '<阿澈>成功', true),
    item(5, 'ob路人', 'QQ:3', '围观'),
  ]);
  const names = (current = doc) => visibleRows(current, DEFAULT_OPTIONS).map((row) => row.name);

  it('puts dice first, hides observers and keeps colors by name', () => {
    expect(doc.characters.map(({ name, role }) => [name, role])).toEqual([
      ['骰娘', 'dice'],
      ['希亚', 'player'],
      ['阿澈', 'player'],
      ['阿澈二号', 'player'],
      ['ob路人', 'hidden'],
    ]);
    expect(names()).toEqual(['希亚', '阿澈', '阿澈二号', '骰娘']);
    const colors = new Map([['希亚', '#123456']]);
    expect(
      withItems(EMPTY_DOCUMENT, doc.items, colors).characters.find((who) => who.name === '希亚')?.color,
    ).toBe('#123456');
    expect(colors.size).toBe(5);
  });

  it('shows linked accounts as one character without chains', () => {
    const [, host, first, second] = doc.characters.map(characterKey);
    const same = linkSameAccount(doc);
    expect(same.linked).toBe(1);
    expect(names(same.doc)).toEqual(['希亚', '阿澈', '阿澈', '骰娘']);
    const chained = link(link(doc, second, first), first, host);
    expect(chained.links).toEqual({ [second]: host, [first]: host });
    expect(link(chained, host, second).links).toEqual(chained.links);
    expect(unlink(chained, second).links).toEqual({ [first]: host });
  });

  it('renames the speaker and mentions of the name, and removes a character with its messages', () => {
    const key = characterKey(doc.characters[2]);
    const renamed = rename(doc, key, '阿澄');
    expect(renamed.items.map((entry) => entry.message)).toEqual([
      '开始',
      '<阿澄>来了',
      '换名字',
      '<阿澄>成功',
      '围观',
    ]);
    expect(names(renamed)).toEqual(['希亚', '阿澄', '阿澈二号', '骰娘']);
    expect(rename(doc, key, '阿澈二号').characters).toHaveLength(4);
    expect(removeCharacter(doc, key).items).toHaveLength(4);
  });
});

describe('log text', () => {
  it('shows times at the panel time zone and reads them back unchanged', () => {
    const items = [
      item(1, '希亚(KP)', 'QQ:1', '第一行\n第二行'),
      item(2, '骰娘', 'QQ:9', '35/60 成功', true),
    ];
    expect(formatLogTime(items[0], OFFSET, 'full')).toBe('2026/12/28 12:00:01');
    const text = logText({ head: '', items }, OFFSET);
    const parsed = parseLogText(text, OFFSET);
    expect(
      parsed?.items.map(({ nickname, IMUserId, time, message }) => ({ nickname, IMUserId, time, message })),
    ).toEqual(items.map(({ nickname, IMUserId, time, message }) => ({ nickname, IMUserId, time, message })));
    expect(carryOver(items, parsed!.items)).toEqual(items);
  });

  it('keeps dice marks after an edit and gives added messages unused ids', () => {
    const items = [
      item(1, '希亚', 'QQ:1', '一'),
      item(2, '骰娘', 'QQ:9', '二', true),
      item(3, '希亚', 'QQ:1', '三'),
    ];
    const edited = parseLogText(
      `${logText({ head: '', items: [items[0]] }, OFFSET)}小满(QQ:5) 2026/12/28 12:30:00\n插一句\n\n${logText(
        { head: '', items: [{ ...items[1], message: '改过' }] },
        OFFSET,
      )}`,
      OFFSET,
    )!;
    expect(carryOver(items, edited.items)).toMatchObject([
      { id: 1, message: '一' },
      { id: -1, nickname: '小满' },
      { id: 2, message: '改过', isDice: true },
    ]);
  });

  it.each([
    [
      'QQ export',
      '2026-12-28 12:00:00 希亚(10001)\n你好\n\n2026-12-28 12:00:05 阿澈<a@example.com>\n在',
      ['希亚', '阿澈'],
      '你好',
      NOON,
    ],
    [
      'SealDice JSON',
      JSON.stringify({
        version: 105,
        items: [{ nickname: '希亚', IMUserId: 'QQ:1', time: NOON, message: '你好', isDice: false }],
      }),
      ['希亚'],
      '你好',
      NOON,
    ],
    [
      'SinaNya',
      '<2026-12-28 12:00:00.0>  [希亚]:  你好\n<2026-12-28 12:00:05.0>  [阿澈]:  在',
      ['希亚', '阿澈'],
      '你好',
      NOON,
    ],
    [
      'rendered text',
      '2026/12/28 12:00:00<希亚(10001)>:你好\n2026/12/28 12:00:05<阿澈>:在',
      ['希亚', '阿澈'],
      '你好',
      NOON,
    ],
    [
      'Foundry VTT',
      '[12/28/2026, 12:00:00 PM] 希亚\n你好\n---------------------------\n[12/28/2026, 12:00:05 PM] 阿澈\n在',
      ['希亚', '阿澈'],
      '你好',
      NOON,
    ],
  ])('reads %s', (_name, text, speakers, first, time) => {
    const items = parseLogText(text, OFFSET)?.items ?? [];
    expect(items.map((entry) => entry.nickname)).toEqual(speakers);
    expect(items[0]).toMatchObject({ message: first, time });
  });

  it('refuses text without any speaker and writes portable files', () => {
    expect(parseLogText('只是一段普通的文字', OFFSET)).toBeNull();
    expect(portableText('[图:/api/logs/images/a.png][图:https://example.com/a.png]')).toBe(
      '[图片][图:https://example.com/a.png]',
    );
    expect(textFileName('第一幕: 港口/灯塔')).toBe('第一幕_ 港口_灯塔.txt');
  });
});
