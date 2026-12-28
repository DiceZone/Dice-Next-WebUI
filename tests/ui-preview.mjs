// Opt-in local preview of the real React pages. Data lives only in this process;
// no backend proxy, bot connection, filesystem writes or external requests.
import { createServer } from 'vite';
import { createMcpPreview } from './mcp-preview.mjs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { statisticsPreview } from './statistics-preview-data.mjs';
import { createQQOfficialPreview } from './qq-official-preview-data.mjs';
import { createImageResourcesPreview } from './image-resources-preview.mjs';
import { createNoticePreview } from './notice-preview.mjs';
import { createLogViewerPreview } from './log-viewer-preview.mjs';
const imageResourcesPreview = createImageResourcesPreview();
const qqOfficialPreview = createQQOfficialPreview();
const trayModule = await transform(await readFile(new URL('../src/lib/tray-settings.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' });
const { trayTextError, trayTooltip } = await import('data:text/javascript;base64,' + Buffer.from(trayModule.code).toString('base64'));

const sampleModule = await transform(await readFile(new URL('../src/lib/tour-samples.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' });
const { tourSamples } = await import('data:text/javascript;base64,' + Buffer.from(sampleModule.code).toString('base64'));
const noticePreview = createNoticePreview(tourSamples);
const previewGroups = structuredClone(tourSamples.groups);
previewGroups[1].accounts = [{ ...previewGroups[0].accounts[0], adapterId: 'preview-onebot', adapterName: '月海 · 预览', endpointId: previewGroups[1].groupId }];
previewGroups.push({ ...structuredClone(previewGroups[1]), platform: 'qq_official', groupId: 'demo-official', name: '官方测试群 · 示例', accounts: [{ ...previewGroups[1].accounts[0], adapterId: 'preview-qq', adapterName: '星灯 · 预览', platform: 'qq_official', endpointId: 'demo-official' }] });
for (const [index, group] of previewGroups.entries()) {
  group.lastCommandAt = index === 1 ? '2026-10-01' : '2026-10-15T04:30:45.000Z';
  for (const account of group.accounts || []) {
    account.canLeaveGroup = account.platform === 'onebot_v11';
    account.lastCommandAt = group.lastCommandAt;
  }
}
previewGroups.push({ ...structuredClone(previewGroups[0]), groupId: 'demo-multi-account', name: '多账号测试群 · 示例',
  accounts: [
    { ...previewGroups[0].accounts[0], endpointId: 'demo-multi-account' },
    { ...previewGroups[1].accounts[0], endpointId: 'demo-multi-account', lastCommandAt: '2026-09-01T00:00:00.000Z' },
  ] });
const previewPlayers = structuredClone(tourSamples.players);
if (process.env.DICENEXT_UI_PREVIEW_PAGINATION === '1') {
  for (let i = previewPlayers.length; i < 111; i++) previewPlayers.push({ ...previewPlayers[0], userId: `demo-player-${i + 1}`, nickname: `分页玩家 ${i + 1}`, trustLevel: 0 });
  for (let i = previewGroups.length; i < 91; i++) previewGroups.push({ ...previewGroups[1], groupId: `demo-group-${i + 1}`, name: `分页群组 ${i + 1}`, accounts: [] });
}
const previewTasks = [
  ...structuredClone(tourSamples.tasks),
  { ...tourSamples.tasks[0], id: 2, name: '每小时提醒 · 示例', triggerType: 'interval', intervalMin: 60 },
  { ...tourSamples.tasks[0], id: 3, name: '单次提醒 · 示例', triggerType: 'once', onceDate: '2026-10-01', enabled: false },
];
let nextTaskId = 4;

const deckFiles = new Map(Object.entries({
  'journey.json': { _title: ['旅途奇遇集'], _author: ['Dice!Next · 预览样例'], _version: ['2.1'], _date: ['2026-09-21'], _brief: ['让每一次启程都有故事。\n森林、城镇与旅途中的随机灵感，适合在跑团间隙即兴使用。'], 森林奇遇: ['::3::一只白鹿停在林间，似乎在等你跟上。', '古老的树洞里藏着一封未寄出的信。', '溪流在这里分成两股，分别流向不同的季节。', '一位采药人向你打听{_旅人姓名}的下落。', '苔藓覆盖的石碑上，刻着队伍中某个人的名字。'], 酒馆传闻: ['北方的钟楼昨夜响了十三次。', '船长愿意用一张地图换你的故事。'], 旅途天气: ['晴朗，微风。', '::2::绵绵细雨，远处的山脊隐入云雾。'], _旅人姓名: ['艾琳', '灰雀', '莫里斯'] },
  'investigation.json': { _title: ['调查员的口袋笔记'], _author: ['Dice!Next · 预览样例'], _version: ['1.3'], _brief: ['线索、怪异征兆与旧报纸上的故事。为调查员准备的即时素材。'], 神秘线索: ['一张日期属于明天的车票。', '笔迹完全相同的两份遗书，落款却相隔百年。', '收音机里传来你刚刚说过的话。'], 怪异征兆: ['门后的脚步声始终与你保持同步。'], 旧报纸: ['本市新建天文台将于下月开放。'] },
  'tavern.json': { _title: ['黄昏酒馆'], _author: ['Dice!Next · 预览样例'], _version: ['1.0'], _brief: ['来一杯吗？从酒单到委托，为你的酒馆填满生活气息。'], 今日特饮: ['蜂蜜苹果酒', '松针与月光', '薄荷气泡水'], 酒馆委托: ['找回失踪的猫。\n报酬：三晚免费住宿。', '护送商队前往北方集市。'], 酒馆客人: ['穿着雨衣的说书人', '不肯摘下手套的旅客'] },
  'names.json': { _title: ['名字与地名'], _author: ['Dice!Next · 预览样例'], _brief: ['短名字，大世界。'], 城镇名: ['晨雾镇', '白石港', '风铃谷', '落星城'], 人物名: Array.from({ length: 67 }, (_, i) => `旅人 ${i + 1}`) },
} ).map(([name, content]) => [name, JSON.stringify(content, null, 2)]));
const state = {
  '/groups': previewGroups, '/players': previewPlayers, '/schedules': previewTasks,
  '/statistics/overview': tourSamples.statistics,
  '/friends': { lists: {}, deletePlatforms: [], officialRealFriends: [] },
  '/platform-caps': {},
  '/system/audit': { items: [2, 4, 8, 1].map((level) => ({
    ts: '2026-09-29 12:34:56', level, op: 'update_available', origin: '',
    msg: '本地预览：检测到新版本，当前版本可继续使用。'.repeat(5) + ' https://example.invalid/releases/' + 'long-version-name-'.repeat(8),
  })) },
  '/auth/status': { required: false, need_setup: false },
  '/system/status': { version: '3.0.0', buildNumber: 123, prerelease: true, buildTime: '2026-10-03 00:00:00' },
  '/system/tray': { text: '', port: 18088, tooltip: 'Dice!Next(18088)', supported: true },
  '/knowledge/settings': { enabled: true, sources: { help: true, docs: true, custom: true }, top_k: 3, min_score: 0.45, max_chars: 1200, faq_direct: true, faq_threshold: 0.6, semantic: false },
  '/knowledge/status': { help: 128, docs: 786, custom: 1, aiEnabled: true, embedModel: false },
  '/knowledge/entries': { entries: [{ id: 'demo-kb', title: '开团时间 · 示例', content: '本群每周六晚上八点开团。', tags: ['团务'], questions: ['几点开团'], direct: true, enabled: true, updated_at: 1788264000 }] },
  '/system/ai': { enabled: true, providers: tourSamples.aiProviders, models: [...tourSamples.models,
    { ...tourSamples.models[0], id: 'demo-vision', name: '识图助手 · 示例', model: 'example-vision-model', vision: true },
    { ...tourSamples.models[0], id: 'demo-embed', name: '向量 · 示例', model: 'example-embedding', kind: 'embedding' }],
  usages: { reply: { models: [{ id: 'demo-model', weight: 1 }, { id: 'demo-vision', weight: 3 }], strategy: 'weight' }, embed: { models: [{ id: 'demo-embed', weight: 1 }], strategy: 'priority' } },
  speech: { enabled: false }, params: {}, chat: { enabled: true }, memory: {}, tools: {}, npc: { enabled: false, list: [] }, whitelist: { enabled: false, list: [] }, vision: { enabled: true } },
  '/system/update': {
    current: { version: '3.0.0', build: 123, tag: 'v3.0.0-beta.123', prerelease: true },
    latest: { version: '3.0.0', build: 124, tag: 'v3.0.0-beta.124', prerelease: true, publishedAt: '', releaseUrl: '',
      asset: { name: '本地预览安装包（不会实际下载）', size: 10 * 1024 * 1024, sha256: '0'.repeat(64) } },
    platform: { os: 'windows', arch: 'amd64' }, updateAvailable: true,
    phase: 'available', source: '本地预览（不访问网络）', error: '', downloadedBytes: 0, totalBytes: 10 * 1024 * 1024,
    checkedAt: 0, downloadSupported: true, installSupported: true, scheduledInstallSupported: true,
    scheduledInstallAt: 0, timezoneMinutes: 480, pendingTag: '', cancelSupported: true, canCancel: false, pending: false,
    settings: { autoCheck: true, intervalHours: 6, autoAction: 'notify', scheduledInstall: false, installTime: '04:00', source: 'auto', customMirror: '' },
  },
  '/dashboard/stats': { uptime_seconds: 3600, active_connections: 0, total_adapters: 2, total_commands: 0, total_rules: 0, active_sessions: 0, recent_logs: [] },
  '/system/sysinfo': tourSamples.system,
  '/system/random-source': { source: 'system' },
  '/system/sn-auto': { enabled: false },
  '/adapters': [{ id: 'preview-qq', name: '星灯 · 预览', type: 'qq_official', appId: 'preview', status: 'connected', enabled: false }, { id: 'preview-qq-two', name: '月海官方 · 预览', type: 'qq_official', appId: 'preview-two', status: 'connected', enabled: false }, { id: 'preview-onebot', name: '月海 · 预览', type: 'onebot_v11', loginId: '10000', enabled: false }],
  '/personas': [{ id: 1, name: '星灯', description: '本地预览人格', isBuiltin: false }, { id: 2, name: '月海', description: '本地预览人格', isBuiltin: false }],
  '/personas/active': { activeId: 0, globalId: 0, pool: [] },
  '/masters': { items: [{ platform: 'onebot_v11', id: '10001', nickname: '示例骰主' }], master_inherit: true },
  '/system/prefixes': { prefixes: ['.', '。', '!', '！', '/'] }, '/system/timezone': { offset_minutes: 480, effective_offset_minutes: 480 },
  '/system/global': { values: { message_format: 'standard', respond_group: true, respond_private: true, save_log_images: false, chat_retention_days: 7 }, overrides: {}, sources: {} },
  '/system/expression-engine': { mode: 'enhanced', order: ['dicemaid', 'sealdice', 'dicepp'], overrides: {}, sources: {} },
  '/system/events': { friend_policy: 'manual', group_invite_policy: 'whitelist', group_invite_reject_blacklist: true, welcome_min_delay: 2, welcome_min_cooldown: 30, overrides: {}, sources: {} },
  '/system/censor': { enabled: false, rules: [] }, '/system/friend-clean': { days: 0, groupDays: 0, userRecordDays: 0, groupRecordDays: 0, groupLimit: 20, maxGroupSize: 0 },
  '/system/identity-email': { enabled: false, host: '', port: 465, ssl: true, user: '', from: '', password_configured: false },
  '/system/nick-wrap': { prefix: '<', suffix: '>' }, '/system/reply-segment': { enabled: true, len: 600 },
};
const writable = new Set(['/system/friend-clean', '/system/random-source', '/system/prefixes', '/system/timezone', '/system/plugin-verify', '/system/js-fetch', '/system/autostart', '/system/quote-reply', '/system/auto-card', '/system/sn-auto', '/system/respond-self', '/system/roll-reason', '/system/ai', '/knowledge/settings', '/system/forward-long', '/system/reply-segment', '/system/nick-wrap', '/system/censor', '/system/friend-clean', '/system/identity-email']);
const overrides = new Map();
const requests = [];
const helpDefaults = [
  { key: '掷骰', source: 'builtin', editable: true, i18nKey: 'help.topic.roll', content: '掷骰入门\n\n.r 1d100  // 投掷百分骰\n.r 2d6+3  // 带加值的掷骰\n\n使用 .help 掷骰 查看完整用法。' },
  { key: '跑团入门', source: 'file:跑团入门', editable: true, content: '欢迎来到星灯跑团小站\n\n1. 使用 .pc new 创建人物卡\n2. 使用 .st 录入属性\n3. 开始冒险，与伙伴一起讲述故事。' },
  { key: '天气', source: 'plugin:旅途助手', editable: false, content: '天气助手\n\n.weather 城市名\n\n这份说明由插件提供，请在插件配置中修改。' },
];
const helpDocs = structuredClone(helpDefaults);
if (process.env.DICENEXT_UI_PREVIEW_PAGINATION === '1') {
  for (let i = helpDocs.length; i < 181; i++) helpDocs.push({ key: `分页帮助 ${i + 1}`, source: `file:分页帮助-${i + 1}.md`, editable: true, content: `第 ${i + 1} 条本地分页样例。` });
}
const commandReply = { key: 'dice.roll.result', default: '**{nick}** 掷出了 {expr} = **{result}**', override: null, format: 'markdown', defaultFormat: 'markdown', vars: [{ name: 'expr', desc: '掷骰表达式' }, { name: 'result', desc: '掷骰结果' }] };
const commandCategories = [
  ['ra', 'COC', '技能检定'], ['sc', 'COC', '理智检定'], ['br', 'BRP', 'BRP 检定'], ['dnd', 'DND', 'DND 检定'],
  ['st', '人物卡', '属性管理'], ['draw', '牌堆', '抽取牌堆'], ['log', '跑团', '跑团日志'],
  ['jrrp', '娱乐', '今日人品'], ['bot', '互动', '骰娘互动'], ['ai', 'AI', 'AI 对话'],
  ['help', '工具', '帮助'], ['master', '权限', '骰主权限'], ['group', '管理', '群管理'], ['system', '系统', '系统状态'],
].map(([cmd, category, title]) => ({ cmd, title, category, sources: ['core'], example: `.${cmd}`, desc: `${title} · 本地预览样例`, replies: [] }));
// Browser fixtures always use the same standalone data, regardless of sibling
// checkouts. Only the explicitly invoked --workspace preview reads real sources.
const directPreview = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const previewLocales = new Map();
const previewOutcomeFamilies = new Map();
const previewLegacyKeys = new Map();
let previewCatalog = null;
if (directPreview && process.argv.includes('--workspace')) {
try {
  previewCatalog = JSON.parse(await readFile(new URL('../../Dice-Next-Doc/commands.json', import.meta.url), 'utf8'));
  const legacyRegistry = await readFile(new URL('../../Dice-Next/server/src/storage/legacy_message_keys.h', import.meta.url), 'utf8');
  for (const match of legacyRegistry.matchAll(/\{"(str[^"]+)", "([^"]+)"\}/g)) previewLegacyKeys.set(match[1], match[2]);
  // Read the production registry's data-only rows, not another rule/grade
  // implementation. This preview never runs a live backend or uses credentials.
  const outcomeRegistry = await readFile(new URL('../../Dice-Next/server/src/common/check_reply.h', import.meta.url), 'utf8');
  for (const match of outcomeRegistry.matchAll(/^\s*\{"([^"]+)", (?:coc|\{[^}]*\}), "([^"]+)", \{([^}]*)\}\},?$/gm))
    previewOutcomeFamilies.set(match[1], { legacyKey: match[2], vars: [...match[3].matchAll(/"([^"]+)"/g)].map(item => item[1]) });
  for (const lang of ['zh-Hans', 'zh-Hant', 'en', 'ja']) {
    const json = JSON.parse(await readFile(new URL(`../../Dice-Next/server/i18n/${lang}.json`, import.meta.url), 'utf8'));
    const texts = {};
    const flatten = (value, prefix = '') => {
      for (const [name, child] of Object.entries(value)) {
        if (name === '_meta') continue;
        const key = prefix ? `${prefix}.${name}` : name;
        if (typeof child === 'string') texts[key] = child;
        else if (child && typeof child === 'object' && !Array.isArray(child)) flatten(child, key);
      }
    };
    flatten(json);
    previewLocales.set(lang, texts);
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  previewCatalog = null; // The WebUI repository can still be previewed alone.
  previewLocales.clear();
  previewOutcomeFamilies.clear();
  previewLegacyKeys.clear();
}
}
const previewTextOverrides = new Map();
const previewPersonaEntries = new Map();
const previewOutcomeMetadata = (key, locale) => {
  const references = [...previewLegacyKeys.keys()];
  const mapped = [...previewLegacyKeys.values()].includes(key);
  if (key.startsWith('dice.compat.')) {
    const fields = ['nick', 'attr', 'reason', 'roll', 'rate', 'level', 'res', 'result'];
    if (key.startsWith('dice.compat.sanity.')) fields.push('san', 'rank', 'loss', 'change', 'final');
    if (key.startsWith('dice.compat.growth.')) fields.push('change', 'final');
    return { legacyCompatibility: true, legacyReferences: references,
      vars: fields.map(name => ({ name, desc: previewLocales.get(locale)?.['tplvar.' + name] || '' })) };
  }
  if (!key.startsWith('dice.outcome.')) return mapped ? { legacyReferences: references } : {};
  const [, , family, grade] = key.split('.');
  const schema = previewOutcomeFamilies.get(family);
  if (!schema) return {};
  return { legacyReferences: references, outcome: { family, grade }, fallbackKeys: [
    ...(family === 'standard' ? [] : [`dice.outcome.standard.${grade}`]),
    family === 'growth' && grade === 'failure' ? 'card.en.fail' : schema.legacyKey,
  ], vars: ['nick', 'attr', 'reason', 'roll', 'rate', 'level', 'res', 'result', 'outcome', ...schema.vars]
    .map(name => ({ name, desc: previewLocales.get(locale)?.[`tplvar.${name}`] || '' })) };
};
const previewTexts = (lang) => Object.entries(previewLocales.get(lang) || { [commandReply.key]: commandReply.default }).map(([key, value]) => {
  const override = previewTextOverrides.get(`${lang}:${key}`);
  return { key, group: key.split('.')[0], default: value, override: override?.value ?? null, format: override?.format || 'plain',
    defaultFormat: /\*\*|`|\[[^\]]+\]\(/.test(value) ? 'markdown' : 'plain',
    vars: [...new Set([...value.matchAll(/\{([^{}]+)\}/g)].map(match => match[1]))].map(name => ({ name, desc: '' })),
    ...previewOutcomeMetadata(key, lang) };
});
const previewCommands = (lang) => {
  if (!previewCatalog) return [{ cmd: 'r', title: '掷骰', category: '掷骰', sources: ['core'], example: '.r 1d100', desc: '投掷骰子，支持表达式与原因。', replies: [commandReply] }, ...commandCategories];
  const texts = new Map(previewTexts(lang).map(text => [text.key, text]));
  const localized = (value) => typeof value === 'string' ? value : value?.[lang] || value?.['zh-Hans'] || '';
  return previewCatalog.map(command => {
    const keys = new Set(command.replyKeys || []);
    for (const prefix of command.replyPrefixes || []) for (const key of texts.keys()) if (key.startsWith(prefix)) keys.add(key);
    return { ...command, title: localized(command.title), desc: localized(command.desc) || texts.get(command.descKey)?.default || '',
      replies: [...keys].map(key => ({ ...texts.get(key), example: command.replyKeys?.includes(key) ? command.replyExamples?.[key] || '' : '' })) };
  });
};
const replyRules = [
  { id: 'preview-1', conditions: [{ type: 'keyword', content: '早安' }], logic: 'or', results: ['早安，{nick}！今天也有新的冒险在等你。'], resultWeights: [1], matchType: 'keyword', matchContent: '早安', replyContent: '早安，{nick}！今天也有新的冒险在等你。', enabled: true, priority: 100, prob: 80, cooldownSec: 30 },
  { id: 'preview-2', conditions: [{ type: 'prefix', content: '讲个故事' }, { type: 'search', content: '酒馆' }], logic: 'and', results: ['酒馆老板低声说起那座旧钟楼。', '桌上的地图忽然自己翻到了北方。'], resultWeights: [2, 1], matchType: 'prefix', matchContent: '讲个故事', replyContent: '酒馆老板低声说起那座旧钟楼。', enabled: false, priority: 80, prob: 100, cooldownSec: 0 },
];
let nextReplyId = replyRules.length + 1;
const listDecks = () => [...deckFiles].map(([filename, content], index) => {
  const data = JSON.parse(content);
  const keys = Object.keys(data).filter((key) => Array.isArray(data[key]) && data[key].some((value) => typeof value === 'string'));
  return { id: index + 1, filename, title: data._title?.[0] || filename, author: data._author?.[0], version: data._version?.[0], date: data._date?.[0], description: data._brief?.[0], entries: keys.filter((key) => !key.startsWith('_')), hidden_entries: keys.filter((key) => key.startsWith('_')) };
});

export async function startUiPreview(port = Number(process.env.DICENEXT_UI_PREVIEW_PORT || 5173), { strictPort = true } = {}) {
const mcpPreview = createMcpPreview();
const logViewerPreview = createLogViewerPreview();
const server = await createServer({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { host: '127.0.0.1', port, strictPort },
  plugins: [react(), tailwindcss(), {
    name: 'isolated-ui-preview',
    transformIndexHtml() {
      return [{ tag: 'script', children: `if(!localStorage.getItem('dice-lang'))localStorage.setItem('dice-lang','zh-Hans');`, injectTo: 'head-prepend' },
        { tag: 'div', attrs: { style: 'position:fixed;right:16px;bottom:12px;z-index:40;border:1px solid #c7d2fe;background:#eef2ff;color:#4338ca;padding:6px 12px;border-radius:20px;font:11px system-ui;pointer-events:none' }, children: '本地预览 · 临时数据 · 不连接机器人', injectTo: 'body' }];
    },
    configureServer(vite) {
      // Mirrors the backend sampler: one hour of 5-second samples aligned to the clock,
      // and ?since= returns only newer ones.
      const sysinfoPreview = (params) => {
        const now = Math.floor(Date.now() / 5000) * 5, since = Number(params.get('since')) || 0;
        const samples = [];
        for (let t = now - 3595; t <= now; t += 5) if (t > since)
          samples.push([t, Math.round((18 + Math.sin(t / 120) * 6) * 10) / 10, Math.round(24 + Math.sin(t / 600) * 2)]);
        const history = { interval: 5, window: 3600, samples };
        if (params.get('performance') !== '1') return { ...tourSamples.system, history };
        const point = ([t, cpu_load, mem]) => ({ t, cpu_load, mem_used_mb: Math.round(mem * 81.92),
          swap_used_mb: 370 + 30 * Math.sin(t / 300), proc_rss_mb: 130 + 10 * Math.cos(t / 90),
          proc_swap_mb: Math.floor(8 + 2 * Math.sin(t / 70)), disk_used_mb: 86400 + t % 3600 / 90,
          disk_read_bps: 8e6 * (1 + Math.sin(t / 57)) + 3e7 * Math.pow(Math.sin(t / 137), 28),
          disk_write_bps: 5e6 * (1 + Math.sin(t / 38)), net_rx_bps: 4e5 * (1 + Math.sin(t / 63)),
          net_tx_bps: 1.2e5 * (1 + Math.cos(t / 22)), load_1: 2.2 + Math.sin(t / 65) + .3 * Math.cos(t / 6),
          load_5: 1.9 + .4 * Math.cos(t / 131), load_15: 1.5 + .2 * Math.sin(t / 261) });
        return { ...tourSamples.system, os: 'Linux', os_id: 'linux', mem_total_mb: 8192, swap_total_mb: 2048, disk_total_mb: 256000,
          ...point([now, 18 + 6 * Math.sin(now / 120), Math.round(24 + 2 * Math.sin(now / 600))]),
          history: { ...history, first_ts: now - 3595, resources: samples.map(point) } };
      };
      vite.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === '/__ui-preview/requests') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(requests)); return; }
        if (!url.pathname.startsWith('/api/')) return next();
        const path = url.pathname.slice(4);
        requests.push({ method: req.method, path });
        res.setHeader('Content-Type', 'application/json');
        const reply = (data, extra = {}) => res.end(JSON.stringify({ code: 0, data, ...extra }));
        try {
          if (path.startsWith('/resources/images')) {
            const chunks=[]; if(req.method!=='GET') for await (const chunk of req) chunks.push(chunk);
            const response=imageResourcesPreview(req.method,path,url,Buffer.concat(chunks));
            if(response?.bytes){res.setHeader('Content-Type',response.type);res.end(response.bytes);return;}
            return reply(response?.data);
          }
          let body = {};
          if (req.method !== 'GET') {
            const chunks = []; for await (const chunk of req) chunks.push(chunk);
            const text = Buffer.concat(chunks).toString(); body = text ? JSON.parse(text) : {};
          }
          if (req.method === 'GET') { const logs = logViewerPreview(path, url); if (logs !== undefined) return reply(logs); }
          if (path === '/system/mcp' || path.startsWith('/system/mcp/')) return reply(mcpPreview(req.method, path, url, body, req.headers['x-dice-mcp-operation-id']));
          if (path === '/statistics/overview' && req.method === 'GET') return reply(statisticsPreview(tourSamples.statistics, url.searchParams));
          if (path === '/system/sysinfo' && req.method === 'GET') return reply(sysinfoPreview(url.searchParams));
          if (path === '/knowledge/search' && req.method === 'POST') return reply({ scanned: 914, elapsedMs: 12, injectedChars: 64, faqSimilarity: 0.31, faq: null,
            injected: '[1] 帮助词条「rh」', hits: [{ source: 'help', id: 'rh', title: 'rh', url: '', text: '暗骰：.rh 表达式，结果私聊发送。', coverage: 0.86, score: 6.2, semantic: -1 }],
            below: [{ source: 'docs', id: 'doc1', title: '使用指南 > 掷骰', url: '/use/dice', text: '.r 掷骰……', coverage: 0.3, score: 1.1, semantic: -1 }] });
          if (path === '/knowledge/entries' && req.method === 'POST') { const entry = { ...body.entry, id: body.entry.id || 'preview-' + Date.now(), updated_at: 1788264000 }; state['/knowledge/entries'].entries = [...state['/knowledge/entries'].entries.filter((e) => e.id !== entry.id), entry]; return reply(entry); }
          if (path.startsWith('/system/notice/')) { const notice = noticePreview(req.method, path, url, body); if (notice !== undefined) return reply(notice); }
          if (/^\/adapters\/[^/]+$/.test(path) && req.method === 'PUT') {
            const bot = state['/adapters'].find((item) => item.id === path.slice('/adapters/'.length));
            if (!bot) throw new Error('Preview bot not found');
            const keys = ['personaSelection', 'selectablePersonaIds', 'defaultPersonaId'];
            if (Object.keys(body).some((key) => !keys.includes(key))) throw new Error('Only persona settings can be changed in the isolated preview');
            Object.assign(bot, body);
            return reply(bot);
          }
          const officialAction = path.match(/^\/adapters\/([^/]+)\/qq-official-actions$/);
          if (officialAction) return reply(qqOfficialPreview(decodeURIComponent(officialAction[1]), req.method === 'GET' ? '' : body.action, body.params));
          const previewUpdateSchedule = (status) => {
            status.scheduledInstallAt = 0;
            if (!status.pending) return;
            if (status.settings.scheduledInstall && status.settings.autoAction === 'install') {
              const now = Math.floor(Date.now() / 1000);
              const [hours, minutes] = status.settings.installTime.split(':').map(Number);
              const offset = status.timezoneMinutes * 60;
              let due = Math.floor((now + offset) / 86400) * 86400 + hours * 3600 + minutes * 60 - offset;
              if (due <= now) due += 86400;
              status.scheduledInstallAt = due;
              status.phase = 'scheduled';
            } else status.phase = 'staged';
          };
          if (path === '/system/update' && req.method === 'PUT') {
            if (body.installTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.installTime)) throw new Error('Invalid installation time');
            Object.assign(state[path].settings, body);
            previewUpdateSchedule(state[path]);
            return reply(state[path]);
          }
          if (path === '/system/tray' && req.method === 'PUT') {
            if (typeof body.text !== 'string' || trayTextError(body.text)) throw new Error('托盘文字最多 10 个字符，不能包含换行或控制字符');
            Object.assign(state[path], { text: body.text.trim(), tooltip: trayTooltip(body.text, state[path].port) });
            return reply(state[path]);
          }
          if (path === '/system/restart' && req.method === 'POST') {
            const status = state['/system/update'];
            if (status.pending && status.settings.autoAction === 'install') {
              Object.assign(status, { phase: 'up_to_date', scheduledInstallAt: 0, pending: false, updateAvailable: false, current: { ...status.latest } });
            }
            return reply({ restarting: true }); // Simulated only; no actual restart.
          }
          if (/^\/system\/update\/(check|download|cancel|install)$/.test(path) && req.method === 'POST') {
            const status = state['/system/update'];
            if (path.endsWith('/download')) {
              if (status.canCancel) throw new Error('预览下载已在进行');
              Object.assign(status, { phase: 'downloading', canCancel: true, downloadedBytes: status.totalBytes * 0.36 });
              setTimeout(() => {
                if (status.phase !== 'downloading') return;
                Object.assign(status, { phase: 'staged', pending: true, canCancel: false, pendingTag: status.latest.tag, downloadedBytes: status.totalBytes });
                previewUpdateSchedule(status); // Simulated only: never download files or restart a process.
              }, 1500);
            } else if (path.endsWith('/cancel')) {
              Object.assign(status, { phase: 'cancelled', canCancel: false });
            } else if (path.endsWith('/install')) {
              if (!status.pending) throw new Error('No simulated package is ready');
              Object.assign(status, { phase: 'up_to_date', scheduledInstallAt: 0, pending: false, updateAvailable: false, current: { ...status.latest } });
            } else {
              Object.assign(status, { phase: status.scheduledInstallAt ? 'scheduled' : 'available', error: '', checkedAt: Math.floor(Date.now() / 1000) });
            }
            return reply(status);
          }
          const textLocale = ['zh-Hans', 'zh-Hant', 'en', 'ja'].includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'zh-Hans';
          if (path === '/commands') return reply(previewCommands(textLocale));
          if (path === '/legacy/texts/upgrade-report') return reply({ items: [], restored: 0, conflicts: 0, preserved: 0 });
          if (path === '/personas/pool') {
            if (req.method === 'PUT') {
              const pool = body.pool;
              if (!Array.isArray(pool) || (pool.length && !pool.some(item => item.weight > 0))
                || pool.some(item => !Number.isInteger(item.weight) || item.weight < 0 || item.weight > 999999
                  || (item.id !== 0 && !state['/personas'].some(persona => persona.id === item.id))))
                throw new Error('Invalid persona pool');
              state['/personas/active'].pool = structuredClone(pool);
            }
            return reply(state['/personas/active'].pool);
          }
          if (/^\/personas\/\d+\/activate$/.test(path) && req.method === 'POST') {
            const id = Number(path.split('/')[2]);
            state['/personas/active'] = { activeId: id, globalId: id, pool: [] };
            return reply(null);
          }
          if (path === '/i18n/all') return reply(previewTexts(textLocale));
          if (/^\/personas\/\d+\/entries$/.test(path)) {
            const id = Number(path.split('/')[2]);
            if (!state['/personas'].some(persona => persona.id === id)) throw new Error('Preview persona not found');
            if (!previewPersonaEntries.has(id)) previewPersonaEntries.set(id, new Map());
            const entries = previewPersonaEntries.get(id);
            if (req.method === 'GET') return reply([...entries.values()]);
            if (req.method === 'PUT') { entries.set(`${body.locale}:${body.key}`, { ...body }); return reply(null); }
            if (req.method === 'DELETE') { entries.delete(`${body.locale}:${body.key}`); return reply(null); }
            throw new Error('Unsupported preview operation');
          }
          if (path === '/schedules' && req.method === 'POST') { const task = { ...body, id: nextTaskId++, lastRun: '' }; previewTasks.push(task); return reply(task); }
          if (/^\/schedules\/\d+$/.test(path)) {
            const index = previewTasks.findIndex((task) => task.id === Number(path.split('/').at(-1)));
            if (index < 0) throw new Error('Task not found');
            if (req.method === 'PUT') { Object.assign(previewTasks[index], body); return reply(previewTasks[index]); }
            if (req.method === 'DELETE') { previewTasks.splice(index, 1); return reply(null); }
          }
          if (/^\/players\/[^/]+\/[^/]+\/detail$/.test(path)) return reply({
            groups: [{ id: 'demo-group', name: '周末调查团 · 示例' }],
            cards: [{ id: 1, name: '调查员', attrs: { 力量: 50, 敏捷: 60, HP: 12 }, bound: [], updatedAt: '2026-09-01' }],
            settings: [], luaVars: [], luaCards: [], lastMessageAt: 1788264000,
          });
          if (/^\/groups\/[^/]+\/[^/]+\/action$/.test(path) && req.method === 'POST' && body.action === 'leave') {
            const [, , platform, groupId] = path.split('/').map(decodeURIComponent);
            const group = previewGroups.find((item) => item.groupId === groupId);
            const account = group?.accounts?.find((item) => item.adapterId === body.adapterId && item.platform === platform);
            if (!account?.canLeaveGroup || account.endpointId !== body.endpointId) throw new Error('模拟账号或群绑定不匹配');
            if (groupId === 'demo-group-2') throw new Error('模拟退群请求失败（仅用于验证重试，不操作真实群）');
            account.left = true;
            group.left = group.accounts.every((item) => item.left);
            return reply({ accepted: true });
          }
          if (/^\/groups\/[^/]+\/[^/]+$/.test(path) && req.method === 'PUT') {
            const [, , platform, groupId] = path.split('/');
            const group = previewGroups.find((g) => g.platform === platform && g.groupId === groupId);
            if (!group) throw new Error('Group not found');
            const account = group.accounts?.find((a) => a.adapterId === body.adapterId);
            Object.assign(account || group, body); if (account === group.accounts?.[0]) Object.assign(group, body);
            return reply({});
          }
          if (path === '/templates/preview') {
            const renderer = process.env.DICENEXT_UI_PREVIEW_RENDERER;
            if (!renderer) throw new Error('This isolated preview needs DICENEXT_UI_PREVIEW_RENDERER for production serialization');
            const locale = body.locale || 'zh-Hans', referenceOverrides = {};
            for (const [entryKey, entry] of previewTextOverrides)
              if (entryKey.startsWith(locale + ':')) referenceOverrides[entryKey.slice(locale.length + 1)] = entry;
            for (const entry of previewPersonaEntries.get(body.personaId)?.values() || [])
              if (entry.locale === locale) referenceOverrides[entry.key] = { value: entry.value, format: entry.format };
            const output = spawnSync(renderer, [], { input: JSON.stringify({ ...body, referenceOverrides }), encoding: 'utf8', timeout: 3000, maxBuffer: 1024 * 1024 });
            if (output.error || output.status !== 0) throw new Error('The isolated text renderer failed');
            const result = JSON.parse(output.stdout);
            if (result.code !== 0) throw new Error('The isolated text renderer rejected this request');
            return reply(result.data);
          }
          // Preview only: the real server escapes literal Markdown characters
          // outside template syntax; here the text is returned unchanged.
          if (path === '/templates/markdown-source' && req.method === 'POST') return reply({ value: String(body.value ?? '') });
          if (path === '/templates/convert-markdown' && req.method === 'POST') {
            const plain = [...previewTextOverrides].filter(([entryKey, entry]) => entry.format !== 'markdown'
              && (!body.locale || entryKey.startsWith(body.locale + ':')));
            if (!body.dryRun) for (const [entryKey, entry] of plain) previewTextOverrides.set(entryKey, { ...entry, format: 'markdown' });
            return reply({ total: plain.length, escaped: 0, converted: body.dryRun ? 0 : plain.length });
          }
          if (path === '/templates' && req.method === 'PUT') {
            previewTextOverrides.set(`${body.locale}:${body.key}`, { value: body.value, format: body.format });
            const help = helpDocs.find((entry) => entry.i18nKey === body.key);
            if (help) help.content = body.value;
            else if (body.key === commandReply.key) { commandReply.override = body.value; commandReply.format = body.format; }
            return reply(null);
          }
          if (path.startsWith('/templates/') && req.method === 'DELETE') {
            const key = decodeURIComponent(path.split('/').at(-1));
            const locale = decodeURIComponent(path.split('/').at(-2));
            previewTextOverrides.delete(`${locale}:${key}`);
            const help = helpDocs.find((entry) => entry.i18nKey === key);
            if (help) help.content = helpDefaults.find((entry) => entry.i18nKey === key).content;
            else if (key === commandReply.key) { commandReply.override = null; commandReply.format = commandReply.defaultFormat; }
            return reply(null);
          }
          if (path === '/help' || path === '/help/groups') {
            const query = (url.searchParams.get('q') || '').toLowerCase();
            const seen = new Set();
            const entries = helpDocs.map((entry) => {
              const shadowed = Boolean(entry.content) && seen.has(entry.key);
              if (entry.content) seen.add(entry.key);
              return { ...entry, shadowed };
            }).filter((entry) => (url.searchParams.get('management') === '1' || (entry.content && !entry.shadowed))
              && (entry.key + entry.content).toLowerCase().includes(query));
            if (path === '/help/groups') {
              const groups = new Map(); for (const entry of entries) groups.set(entry.source, (groups.get(entry.source) || 0) + 1);
              return reply({ groups: [...groups].map(([source, count]) => ({ source, count })) });
            }
            const filtered = entries.filter((entry) => !url.searchParams.get('source') || entry.source === url.searchParams.get('source'));
            const size = Number(url.searchParams.get('size') || 30), page = Number(url.searchParams.get('page') || 1);
            return reply({ entries: filtered.slice((page - 1) * size, page * size), total: filtered.length });
          }
          if (path === '/help/files') return reply({ files: helpDocs.filter((entry) => entry.source.startsWith('file:')).map((entry) => ({ name: entry.key, size: entry.content.length })) });
          if (path === '/help/file' && req.method === 'GET') {
            const entry = helpDocs.find((entry) => entry.source === 'file:' + url.searchParams.get('name'));
            if (!entry) throw new Error('File not found'); return reply({ name: entry.key, content: entry.content });
          }
          if (path === '/help/file' && req.method === 'POST') {
            const entry = helpDocs.find((entry) => entry.source === 'file:' + body.name);
            if (entry) entry.content = body.content;
            else helpDocs.push({ key: body.name, source: 'file:' + body.name, editable: true, content: body.content });
            return reply(null);
          }
          if (path.startsWith('/help/file/') && req.method === 'DELETE') {
            const index = helpDocs.findIndex((entry) => entry.source === 'file:' + decodeURIComponent(path.slice('/help/file/'.length)));
            if (index < 0) throw new Error('File not found'); helpDocs.splice(index, 1); return reply(null);
          }
          if (path === '/replies' && req.method === 'POST') {
            const entry = { ...body, matchType: body.conditions?.[0]?.type || 'keyword', matchContent: body.conditions?.[0]?.content || '', replyContent: body.results?.[0] || '', id: String(nextReplyId++), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
            replyRules.push(entry); return reply(entry);
          }
          if (path === '/replies' && req.method === 'GET') {
            const scope = url.searchParams.get('scope'), target = url.searchParams.get('target') || '';
            return reply(replyRules.filter((entry) => !scope || ((entry.channelScope || 'global') === scope && (entry.channelTarget || '') === target)),
              scope ? { replyScope: { scope, target } } : {});
          }
          if (path.startsWith('/replies/') && req.method === 'PUT') {
            const entry = replyRules.find((entry) => entry.id === path.split('/').at(-1));
            if (!entry) throw new Error('Rule not found'); Object.assign(entry, body); entry.matchContent = entry.conditions?.[0]?.content || ''; entry.replyContent = entry.results?.[0] || ''; return reply(entry);
          }
          if (path.startsWith('/replies/') && req.method === 'DELETE') {
            const index = replyRules.findIndex((entry) => entry.id === path.split('/').at(-1));
            if (index < 0) throw new Error('Rule not found'); replyRules.splice(index, 1); return reply(null);
          }
          if (path === '/decks' && req.method === 'GET') return reply(listDecks());
          if (path === '/decks/file' && req.method === 'GET') {
            const content = deckFiles.get(url.searchParams.get('name'));
            if (content === undefined) throw new Error('File not found');
            return reply({ content });
          }
          if ((path === '/decks/file' && req.method === 'PUT') || (path === '/decks/upload' && req.method === 'POST')) {
            const parsed = JSON.parse(body.content);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid deck');
            deckFiles.set(body.filename, body.content); return reply({ total_decks: listDecks().length });
          }
          if (path === '/decks/reload' && req.method === 'POST') return reply({ total_decks: listDecks().length });
          if (path.startsWith('/decks/file/') && req.method === 'DELETE') { if (!deckFiles.delete(decodeURIComponent(path.slice('/decks/file/'.length)))) throw new Error('File not found'); return reply(null); }
          if (['/system/global', '/system/events', '/system/expression-engine'].includes(path)) {
            const scope = body.scope || url.searchParams.get('scope') || 'global';
            const target = body.target || url.searchParams.get('target') || '';
            const key = `${path}:${scope}:${target}`;
            const base = path === '/system/global' ? state[path].values : state[path];
            let scoped = overrides.get(key) || {};
            if (req.method === 'PUT') {
              const { scope: _scope, target: _target, platform: _platform, reset_keys, ...changes } = body;
              const update = changes.values || changes;
              if (scope === 'global') Object.assign(base, update);
              else { scoped = { ...scoped, ...update }; for (const key of reset_keys || []) delete scoped[key]; overrides.set(key, scoped); }
            } else if (req.method !== 'GET') throw new Error('Unsupported preview operation');
            const values = { ...base, ...scoped };
            return reply(path === '/system/global' ? { values, overrides: scoped, sources: {} } : { ...values, overrides: scoped, sources: {} });
          }
          if (req.method === 'PUT' && writable.has(path)) {
            state[path] = { ...state[path], ...body };
            if (path === '/system/timezone') state[path].effective_offset_minutes = body.offset_minutes ?? 480;
            return reply(state[path]);
          }
          if (req.method !== 'GET') { res.statusCode = 405; throw new Error('This action is not available in the isolated preview'); }
          return reply(state[path] ?? (path.startsWith('/system/') ? {} : []));
        } catch (error) { res.end(JSON.stringify({ code: 1, message: error.message })); }
      });
    },
  }],
});
try {
  await server.listen();
} catch (error) {
  await server.close();
  throw error;
}
return server;
}
if (directPreview) {
  const server = await startUiPreview();
  server.printUrls();
}
