// 日志预览的样例：1 是记录中的日志，每次询问新消息时多出一条（最多三条）；2 是很长的已结束日志；demo-game 是跨群团务。
const START = 1798430400; // 2026-12-28 12:00:00 (UTC+8)
const PICTURE = '/api/resources/images/content?id=0000000000000000000000000000000b';

export function createLogViewerPreview() {
  const message = (id, nickname, account, seconds, text, isDice = false) =>
    ({ id, nickname, IMUserId: `QQ:${account}`, time: START + seconds, message: text, isDice });
  const live = [
    message(1, '希亚', 'demo-host', 0, '雾从港口漫上来，灯塔的光一明一灭。\n你们听见钟声，一共十三下。'),
    message(2, '阿澈', 'demo-1', 20, '（等我倒杯水）'),
    message(3, '阿澈', 'demo-1', 35, '.ra侦查'),
    message(4, '骰娘', 'demo-dice', 36, '<阿澈>的「侦查」检定：\n**D100 = 35/60 成功**\n$$\\boxed{35 \\le 60}$$', true),
    message(5, '小满', 'demo-2', 60, `我把地图摊开[图:${PICTURE}]你们看这里，[CQ:at,qq=demo-1] 过来`),
    message(6, 'ob路人', 'demo-3', 70, '前排围观'),
    message(7, '阿澈（换号）', 'demo-1', 400, '<img src=x onerror=alert(1)> 这是什么字？'),
    message(8, '希亚', 'demo-host', 43200, '第二天，雾散了。'),
  ];
  const long = Array.from({ length: 20000 }, (_, index) => message(index + 101, ['希亚', '阿澈', '小满'][index % 3], `demo-${index % 3}`, index * 20,
    `第 ${index + 1} 句${index % 7 ? '' : '\n换行后的第二行，写得长一些，用来检查不同高度的消息是否都能正确排列。'}`));
  const lines = ['新的消息来了。', '脚步声越来越近。', '门开了。'];
  let arrived = 0;
  const log = (id, name, status, count) => ({ id, groupId: 'demo-group', groupName: '周五跑团夜 · 示例', gmId: 'demo-host', name, status, count,
    createdAt: '2026-12-28T04:00:00', lastAt: '2026-12-28T05:00:00', storageBytes: 32768, imageBytes: 0, gameCode: 'demo-game', gameName: '雾港来信 · 示例' });
  const page = (items) => ({ items, total: items.length, page: 1, size: 20 });
  const answer = (name, active, items, after) => ({ total: items.length, lastId: Math.max(...items.slice(-1).map((item) => item.id)),
    name, groupName: '周五跑团夜 · 示例', active, items: items.filter((item) => item.id > after) });

  return (path, url) => {
    const after = Number(url.searchParams.get('after') ?? 0);
    if (path === '/logs') return page([log(1, '雾港来信 · 第一幕', 0, live.length), log(2, '漫长的旅途', 2, long.length)]);
    if (path === '/game-sessions') return page([{ code: 'demo-game', name: '雾港来信 · 示例', active: true, createdAt: '2026-12-28T04:00:00', groups: [], players: [], gms: [],
      logCount: 2, activeLogs: 1, pausedLogs: 0, endedLogs: 1 }]);
    if (path === '/logs/image-keys') return {};
    if (path === '/logs/1/items') {
      if (after && arrived < lines.length) live.push(message(9 + arrived, '希亚', 'demo-host', 43210 + arrived, lines[arrived++]));
      return answer('雾港来信 · 第一幕', true, live, after);
    }
    if (path === '/logs/2/items') return answer('漫长的旅途', false, long, after);
    if (path === '/game-sessions/demo-game/items') return answer('雾港来信 · 示例', false, live.slice(0, 3)
      .map((item, index) => ({ ...item, message: `〔场景：${index ? '灯塔' : '港口'}〕\n${item.message}` })), after);
    return undefined;
  };
}
