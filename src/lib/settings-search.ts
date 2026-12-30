export interface SettingsSearchEntry {
  id: string;
  path: string;
  pageKey: string;
  titleKey: string;
  descriptionKey?: string;
  keywords?: string;
  tab?: 'windows' | 'push' | 'audit' | 'official' | 'hardware' | 'storage';
  featured?: boolean;
}

export type SettingsSearchEntryKind = 'page' | 'feature' | 'setting';
export type SettingsSearchMatchKind = 'direct' | 'alias' | 'fuzzy';

export interface SettingsSearchDocument {
  title: string;
  description: string;
  page: string;
  keywords: string;
}

export interface SettingsSearchMatch {
  score: number;
  kind: SettingsSearchMatchKind;
  matchedKeyword: string;
}

export const getSettingsSearchEntryKind = (entry: SettingsSearchEntry): SettingsSearchEntryKind => {
  if (entry.id.startsWith('page-')) return 'page';
  if (/^(settings|webui|notice)-/.test(entry.id)) return 'setting';
  return 'feature';
};

export const normalizeSearchText = (value: string) => value
  .normalize('NFKC')
  .toLocaleLowerCase()
  .replace(/[\s\p{P}\p{S}]+/gu, '');

interface SearchToken {
  raw: string;
  normalized: string;
}

interface SearchField {
  name: 'title' | 'description' | 'page' | 'keywords';
  normalized: string;
  tokens: SearchToken[];
  weight: number;
  fuzzy: boolean;
}

const tokenize = (value: string): SearchToken[] => value
  .normalize('NFKC')
  .toLocaleLowerCase()
  .split(/[\s\p{P}\p{S}]+/gu)
  .map((raw) => ({ raw, normalized: normalizeSearchText(raw) }))
  .filter((token) => token.normalized.length > 0);

// A local concept map is deterministic, fast, private, and sufficient for the
// bounded administration vocabulary. Keep aliases multilingual so users can
// search in a different language from the currently selected interface.
const SEARCH_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['update', 'upgrade', 'updater', 'release', '更新', '升级', '升級', '版本检测', '版本檢測', '自动检测', '自動檢測', 'アップデート', 'shengji'],
  ['translate', 'translation', 'translator', '翻译', '翻譯', '翻訳', '多语言', '多語言', 'fanyi'],
  ['polish', 'rewrite', '润色', '潤色', '改写', '改寫', 'runse'],
  ['login', 'auth', 'password', 'credential', '登录', '登入', '口令', '密码', '密碼', 'ログイン', 'パスワード', 'denglu', 'mima'],
  ['plugin', 'module', 'mod', 'extension', '插件', '模组', '模組', '扩展', '擴充', 'プラグイン', 'chajian'],
  ['schedule', 'timer', 'cron', 'clock', '定时', '定時', '定时器', '定時器', '闹钟', '鬧鐘', 'スケジュール', 'dingshi'],
  ['markdown', 'md', 'richtext', 'card', '富文本', '富消息', '卡片', '传统文本', '傳統文本'],
  ['backup', 'restore', 'snapshot', '备份', '備份', '恢复', '恢復', '还原', '還原', 'バックアップ', 'beifen'],
  ['adapter', 'platform', 'connection', 'account', '适配器', '適配器', '平台', '连接', '連線', '账号', '帳號', 'shipeiqi'],
  ['permission', 'ban', 'blacklist', 'whitelist', 'trust', '权限', '權限', '黑名单', '黑名單', '白名单', '白名單', '権限', 'quanxian'],
  ['log', 'record', 'history', '日志', '日誌', '跑团记录', '跑團記錄', 'ログ', 'rizhi'],
  ['statistics', 'analytics', 'metrics', '统计', '統計', '报表', '報表', 'tongji'],
  ['image', 'media', 'picture', '图片', '圖片', '图床', '圖床', '画像', 'tupian'],
  ['reply', 'response', 'template', '回复', '回覆', '文案', '返信', 'huifu'],
  ['command', 'instruction', 'alias', '指令', '命令', '别名', '別名', 'コマンド', 'zhiling'],
  ['ai', 'llm', 'model', 'artificialintelligence', '人工智能', '大模型', '模型', 'moxing'],
  ['group', 'channel', '群组', '群組', '群聊', '频道', '頻道', 'qun'],
  ['player', 'user', 'character', '玩家', '用户', '用戶', '人物卡', '角色卡', 'wanjia'],
  ['container', 'docker', 'podman', 'kubernetes', 'k8s', '容器', 'コンテナ', 'rongqi'],
];

const SEARCH_SYNONYM_INDEX = (() => {
  const index = new Map<string, string[]>();
  SEARCH_SYNONYM_GROUPS.forEach((group) => {
    const normalizedGroup = [...new Set(group.map(normalizeSearchText).filter(Boolean))];
    normalizedGroup.forEach((alias) => index.set(alias, normalizedGroup));
  });
  return index;
})();

const synonymVariants = (term: string) => {
  const exact = SEARCH_SYNONYM_INDEX.get(term);
  return exact ? exact.filter((alias) => alias !== term) : [];
};

interface CompoundPart {
  start: number;
  end: number;
}

// Chinese queries commonly omit spaces. Split compounds only at known concept
// aliases, and retain all remaining text as required qualifiers. This makes
// `定时插件` an AND query for `定时` + `插件` instead of silently degrading to
// whichever embedded alias happens to match first.
const splitCompoundSearchTerm = (term: string): string[] => {
  if (SEARCH_SYNONYM_INDEX.has(term)) return [term];

  const candidates: CompoundPart[] = [];
  SEARCH_SYNONYM_INDEX.forEach((_aliases, alias) => {
    const minimumLength = /^[a-z0-9]+$/i.test(alias) ? 4 : 2;
    if (Array.from(alias).length < minimumLength) return;
    let start = term.indexOf(alias);
    while (start >= 0) {
      candidates.push({ start, end: start + alias.length });
      start = term.indexOf(alias, start + 1);
    }
  });
  if (candidates.length === 0) return [term];

  candidates.sort((left, right) => (
    left.start - right.start || (right.end - right.start) - (left.end - left.start)
  ));
  const selected: CompoundPart[] = [];
  candidates.forEach((candidate) => {
    if (selected.every((part) => candidate.end <= part.start || candidate.start >= part.end)) {
      selected.push(candidate);
    }
  });
  selected.sort((left, right) => left.start - right.start);

  const residualLength = selected.reduce((covered, part) => covered - (part.end - part.start), term.length);
  if (selected.length < 2 && residualLength < 2) return [term];

  const parts: string[] = [];
  let offset = 0;
  selected.forEach((part) => {
    if (part.start > offset) parts.push(term.slice(offset, part.start));
    parts.push(term.slice(part.start, part.end));
    offset = part.end;
  });
  if (offset < term.length) parts.push(term.slice(offset));
  return [...new Set(parts.filter(Boolean))];
};

const editDistance = (left: string, right: string, maximum: number) => {
  const a = Array.from(left);
  const b = Array.from(right);
  if (Math.abs(a.length - b.length) > maximum) return maximum + 1;

  const matrix = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    let rowMinimum = maximum + 1;
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + substitution,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        matrix[i][j] = Math.min(matrix[i][j], matrix[i - 2][j - 2] + 1);
      }
      rowMinimum = Math.min(rowMinimum, matrix[i][j]);
    }
    if (rowMinimum > maximum) return maximum + 1;
  }
  return matrix[a.length][b.length];
};

interface TermMatch {
  score: number;
  kind: SettingsSearchMatchKind;
  matchedKeyword: string;
}

const bestMatch = (matches: TermMatch[]) => matches
  .sort((left, right) => right.score - left.score)[0];

const findTermMatch = (term: string, fields: SearchField[]): TermMatch | undefined => {
  const direct = fields.flatMap<TermMatch>((field) => {
    if (!field.normalized.includes(term)) return [];
    const exactBonus = field.normalized === term ? 30 : field.normalized.startsWith(term) ? 16 : 0;
    const keyword = field.name === 'keywords'
      ? field.tokens.find((token) => token.normalized.includes(term))?.raw || ''
      : '';
    return [{ score: field.weight + exactBonus, kind: 'direct', matchedKeyword: keyword }];
  });
  if (direct.length > 0) return bestMatch(direct);

  const aliases = synonymVariants(term);
  const aliasMatches = aliases.flatMap<TermMatch>((alias) => fields.flatMap<TermMatch>((field) => {
    const asciiWord = /^[a-z0-9]+$/i.test(alias);
    const token = field.tokens.find((candidate) => asciiWord
      ? candidate.normalized === alias
      : candidate.normalized.includes(alias));
    if (!token) return [];
    return [{
      score: field.weight - 8 + (token.normalized === alias ? 12 : 0),
      kind: 'alias',
      matchedKeyword: token.raw,
    }];
  }));
  if (aliasMatches.length > 0) return bestMatch(aliasMatches);

  const termLength = Array.from(term).length;
  if (termLength < 4) return undefined;
  const maximum = termLength >= 8 ? 2 : 1;
  const fuzzy = fields.flatMap<TermMatch>((field) => {
    if (!field.fuzzy) return [];
    return field.tokens.flatMap<TermMatch>((token) => {
      const distance = editDistance(term, token.normalized, maximum);
      if (distance > maximum) return [];
      return [{
        score: field.weight - 18 - distance * 4,
        kind: 'fuzzy',
        matchedKeyword: token.raw,
      }];
    });
  });
  return fuzzy.length > 0 ? bestMatch(fuzzy) : undefined;
};

export const matchSettingsSearch = (query: string, document: SettingsSearchDocument): SettingsSearchMatch | null => {
  const terms = tokenize(query).flatMap((token) => splitCompoundSearchTerm(token.normalized));
  if (terms.length === 0) return null;

  const fields: SearchField[] = [
    { name: 'title', normalized: normalizeSearchText(document.title), tokens: tokenize(document.title), weight: 48, fuzzy: true },
    { name: 'keywords', normalized: normalizeSearchText(document.keywords), tokens: tokenize(document.keywords), weight: 36, fuzzy: true },
    { name: 'page', normalized: normalizeSearchText(document.page), tokens: tokenize(document.page), weight: 24, fuzzy: true },
    { name: 'description', normalized: normalizeSearchText(document.description), tokens: tokenize(document.description), weight: 16, fuzzy: false },
  ];

  let score = 0;
  let kind: SettingsSearchMatchKind = 'direct';
  let matchedKeyword = '';
  const kindRank: Record<SettingsSearchMatchKind, number> = { direct: 0, alias: 1, fuzzy: 2 };

  for (const term of terms) {
    const match = findTermMatch(term, fields);
    if (!match) return null;
    score += match.score;
    if (kindRank[match.kind] > kindRank[kind]) {
      kind = match.kind;
      matchedKeyword = match.matchedKeyword;
    } else if (!matchedKeyword && match.matchedKeyword) {
      matchedKeyword = match.matchedKeyword;
    }
  }

  const whole = normalizeSearchText(query);
  const title = fields[0].normalized;
  if (title === whole) score += 160;
  else if (title.startsWith(whole)) score += 110;
  else if (title.includes(whole)) score += 80;
  if (fields[1].normalized.includes(whole)) score += 55;
  if (fields[3].normalized.includes(whole)) score += 35;
  if (fields[2].normalized.includes(whole)) score += 20;

  return { score, kind, matchedKeyword };
};

const e = (
  id: string,
  path: string,
  pageKey: string,
  titleKey: string,
  keywords: string,
  descriptionKey?: string,
  featured = false,
  tab?: SettingsSearchEntry['tab'],
): SettingsSearchEntry => ({ id, path, pageKey, titleKey, keywords, descriptionKey, featured, tab });

// Common aliases are intentionally multilingual: protocol names and older Dice terms
// remain searchable even when the administration language changes.
export const SETTINGS_SEARCH_ENTRIES: SettingsSearchEntry[] = [
  e('page-mcp', '/mcp', 'mcp.title', 'mcp.title', 'MCP AI 模型上下文协议 模型上下文協議 客户端 用戶端 连接 連線 独立凭据 授權 工具 权限 人物卡 Streamable HTTP token', 'mcp.desc', true),
  e('mcp-grants', '/mcp', 'mcp.title', 'mcp.grants', 'MCP token 令牌 凭据 憑據 创建 建立 撤销 撤銷 失效 到期 过期 授权 授權 权限 人物卡 所属用户 所有者 最近调用 服务器时间', 'mcp.usage_hint'),
  e('mcp-connection', '/mcp', 'mcp.title', 'mcp.self_check', 'MCP 连接 連線 自检 自檢 测试 诊断 token 凭据 憑據 握手 初始化 工具权限', 'mcp.self_check_hint'),
  e('mcp-audit', '/mcp', 'mcp.title', 'mcp.audit', 'MCP 调用 呼叫 日志 日誌 审计 審計 audit history pagination', 'mcp.audit_hint'),
  e('qq-menu', '/qq-official', 'qq_editor.title', 'qq_editor.menu', '卡片与按钮 卡片 按钮 官方菜单与面板 QQ 官方 自定义菜单 全局菜单 二级菜单 开关 menu switch c2c cards buttons', 'qq_editor.menu_help'),
  e('qq-panels', '/qq-official', 'qq_editor.title', 'qq_editor.panels', '卡片与按钮 卡片 按钮 官方菜单与面板 QQ 官方 指令面板 关联对象 OpenID panel command group channel cards buttons', 'qq_editor.panel_help'),
  e('qq-materials', '/qq-official', 'qq_editor.title', 'qq_editor.materials', 'QQ 素材 图片 上传 qqbot-media markdown media image', 'qq_editor.material_help'),
  e('qq-messages', '/qq-official', 'qq_editor.title', 'qq_editor.message_cards', 'QQ 图文卡片 全体成员 单聊 自动建议 自動建議 純文字 纯文本 suggest_prompt suggestions 自動提案 tuwen card mention everyone', 'qq_editor.message_help'),
  e('settings-master', '/settings', 'nav.settings', 'settings.master_title', 'master 主人 骰主 管理员 管理員 admin owner', 'settings.master_desc', true),
  e('settings-plugin-verify', '/settings', 'nav.settings', 'settings.plugin_verify_title', '插件签名 插件簽名 signature public key verify js lua security', 'settings.plugin_verify_desc'),
  e('settings-prefix', '/settings', 'nav.settings', 'settings.prefix_title', '指令前缀 指令前綴 命令前缀 command prefix dot 点号 點號', 'settings.prefix_desc', true),
  e('settings-timezone', '/settings', 'nav.settings', 'settings.timezone_title', '时区 時區 timezone utc time clock', 'settings.timezone_desc'),
  e('settings-scope', '/settings', 'nav.settings', 'settings.scope_title', '作用域 分账号 分帳號 适配器 適配器 account adapter inherit override 覆盖 覆寫', 'settings.scope_desc'),
  e('settings-expression', '/settings', 'nav.settings', 'settings.expression_title', '表达式 表達式 expression dicescript onedice engine compatibility 拖动 拖曳 排序 优先级 優先級 drag reorder priority 兼容 原版 增强 增強', 'settings.expression_desc', true),
  e('settings-approval', '/settings', 'nav.settings', 'settings.approval_title', '好友申请 好友申請 加群邀请 加群邀請 审批 審批 群使用许可 許可 authorize trusted inviter approve reject keyword blacklist whitelist', 'settings.approval_desc'),
  e('settings-poke', '/replies', 'nav.custom_replies', 'replies.poke_title', '戳一戳 nudge poke jrrp 随机回复 概率', 'replies.poke_desc'),
  e('settings-welcome', '/settings', 'nav.settings', 'settings.welcome_min_title', '欢迎词 歡迎詞 welcome 入群 delay cooldown 延迟 延遲 冷却 冷卻', 'settings.welcome_min_desc'),
  e('settings-user-group', '/settings', 'nav.settings', 'usergroup.title', '用户群 用戶群 user group 分组 分組 邀请 邀請 enforce'),
  e('settings-friend-clean', '/settings', 'nav.settings', 'friendclean.title', '好友清理 群聊清理 自动清理 自動清理 不活跃 不活躍 退群 记录保留 記錄保留 本地记录 免清 迁移 記錄清理 friend clean cleanup leave group record retention inactivity'),
  e('settings-quote-reply', '/settings', 'nav.settings', 'settings.quote_reply', '引用回复 引用回覆 quote reply', 'settings.quote_reply_desc'),
  e('settings-roll-reason', '/settings', 'nav.settings', 'settings.roll_reason_off', '掷骰理由 擲骰理由 理由 原因 reason roll .r', 'settings.roll_reason_off_desc'),
  e('settings-auto-card', '/settings', 'nav.settings', 'settings.auto_card', '自动卡面 自動卡面 HP SAN MP summary', 'settings.auto_card_desc'),
  e('settings-sn-auto', '/settings', 'nav.settings', 'settings.sn_auto', 'sn auto 自动同步群名片 自動同步群名片 group nickname sync', 'settings.sn_auto_desc'),
  e('settings-respond-self', '/settings', 'nav.settings', 'settings.respond_self', '自身消息 自己消息 self message echo', 'settings.respond_self_desc'),
  e('settings-forward-long', '/settings', 'nav.settings', 'settings.forward_long', '长消息 長消息 合并转发 合併轉發 forward long message', 'settings.forward_long_desc'),
  e('settings-forward-threshold', '/settings', 'nav.settings', 'settings.forward_threshold', '转发阈值 轉發閾值 threshold length', 'settings.forward_threshold_desc'),
  e('settings-segment', '/settings', 'nav.settings', 'settings.seg_enabled', '分段回复 分段回覆 split segment message length', 'settings.seg_enabled_desc'),
  e('settings-segment-length', '/settings', 'nav.settings', 'settings.seg_len', '分段长度 分段長度 segment length', 'settings.seg_len_desc'),
  e('settings-nick-wrap', '/settings', 'nav.settings', 'settings.nick_wrap', '昵称括号 暱稱括號 nickname wrapper name format', 'settings.nick_wrap_desc'),
  e('settings-message-format', '/settings', 'nav.settings', 'settings.message_format_title', 'markdown md 富文本 富卡片 传统文本 傳統文本 plain card message format qq官方', 'settings.message_format_desc_global', true),
  e('settings-qq-sn', '/settings', 'nav.settings', 'qq_sn.title', 'sn setsn 名片 状态 狀態 彩色文字 颜色 顏色 色盘 色盤 取色器 吸管 eyedropper color 红色小字 紅色小字 引用 quote 普通文字 自定义格式 自訂格式 QQ官方 san hp dex 顶部 頂部', 'qq_sn.help'),
  e('settings-bot-message', '/settings', 'nav.settings', 'bot_message.title', 'BotMsg bot .bot 附加说明 附加說明 页眉 頁首 页脚 頁尾 版本信息 版本資訊 strBotMsg strBotHeader introduction footer header', 'bot_message.description'),
  e('settings-response-switches', '/settings', 'nav.settings', 'settings.sec_reply', '响应开关 響應開關 静默 靜默 silent jrrp me deck draw send help bot off'),
  e('settings-deck-display', '/settings', 'nav.settings', 'global_search.deck_display_title', '牌堆显示 牌堆顯示 deck display hide underscore metadata author title 元数据 元資料', 'global_search.deck_display_desc'),
  e('settings-event-response', '/settings', 'nav.settings', 'global_search.event_response_title', '事件响应 事件回應 加群请求 加群請求 好友请求 好友請求 入群欢迎 入群歡迎 黑名单退群 黑名單 目击其他骰娘 目擊 被踢 禁言 自动退群 拉黑 邀请人 邀請人 连坐 leave_black_qq leave_on_mute listen_other_dice_kick witness inviter listen_group_kick listen_group_ban kicked_ban_inviter banned_ban_inviter event response request welcome leave blacklist kick mute', 'global_search.event_response_desc'),
  e('settings-external-request', '/settings', 'nav.settings', 'global_search.external_request_title', '外部请求 外部請求 api url http https timeout 自定义回复 自訂回覆 网络请求 網路請求', 'global_search.external_request_desc'),
  e('settings-identity-binding', '/settings', 'nav.settings', 'global_search.identity_binding_title', '身份绑定 身份綁定 qq官方 official bind real qq account high risk 冒认 冒認', 'global_search.identity_binding_desc'),
  e('settings-save-images', '/settings', 'nav.settings', 'settings.save_images', '保存图片 保存圖片 log image archive', 'settings.save_images_desc'),
  e('settings-image-send', '/settings', 'nav.settings', 'settings.imgsend_title', '图片发送 圖片發送 base64 http url image send', 'settings.imgsend_desc'),
  e('settings-image-host', '/settings', 'nav.settings', 'settings.imghost_title', '图床 圖床 QQ 原图 原圖 CQ 图片链接 圖片連結 跑团日志 即時日誌 实时日志 image host upload headers public url', 'settings.imghost_desc'),
  e('settings-stats-retention', '/settings', 'nav.settings', 'statistics.retention', '掷骰 骰点 性能 统计 保留天数 擲骰 效能 保存 retention days performance statistics', 'statistics.retention_hint'),
  e('settings-chat-retention', '/settings', 'nav.settings', 'chatcfg.title', '聊天记录 聊天記錄 保留期 retention history privacy database'),
  e('settings-js-fetch', '/settings', 'nav.settings', 'settings.js_fetch_title', 'js plugin fetch network 网络 網路 安全 strict sealdice', 'settings.js_fetch_desc'),
  e('settings-heartbeat', '/cloud-services', 'cloud.title', 'settings.heartbeat_title', '云服务 雲服務 心跳 骰主 昵称 暱稱 QQ 上报 上報 在线 在線 状态 狀態 骰娘密钥 自動心跳 自动心跳 OpenOPQ API Key heart.dice.zone heartbeat public interval', 'settings.heartbeat_desc', false),
  e('settings-logsite', '/cloud-services', 'cloud.title', 'settings.logsite_title', '云服务 雲服務 日志站 日誌站 log site upload seal protocol', 'settings.logsite_desc', false),
  e('settings-cloud', '/cloud-services', 'nav.settings', 'cloud.title', '云服务 雲服務 cloud bdc 账号中心 帳號中心', 'cloud.desc', true),
  e('settings-cloud-keys', '/cloud-services', 'cloud.title', 'cloud.keys_title', '骰子之间 骰子之間 Dice Between 骰娘 密钥 密鑰 key token bdc api 账号中心 帳號中心 适配器 適配器 配置 管理 清除', 'cloud.keys_desc', true),
  e('settings-cloudban', '/cloud-services', 'cloud.title', 'banlist.cloudban_title', '云黑名单 雲黑名單 cloudban 同步 sync 危险 危險 等级 等級 周期 上报 上報 token', 'banlist.cloudban_desc', false),
  e('settings-cloud-cards', '/cloud-services', 'cloud.title', 'cloud.cards_title', '云人物卡 雲人物卡 云卡 雲卡 cloud character card bdc 授权 授權 同步 sync 拉取 pull 上传 上傳 push', 'cloud.cards_desc', false),
  e('settings-autostart', '/settings', 'nav.settings', 'settings.autostart', '开机启动 開機啟動 auto start startup boot windows', 'settings.autostart_desc'),
  e('settings-tray', '/settings', 'nav.settings', 'settings.tray_title', '托盘 托盤 悬停 气泡 文字 端口 tray tooltip windows macos linux port', 'settings.tray_desc'),
  e('settings-keep-alive', '/settings', 'nav.settings', 'about.keep_alive_title', '保活 后台 背景 自启动 自啟動 电池 電池 无限制 無限制 keep alive autostart battery android', 'about.keep_alive_body'),
  e('settings-censor', '/settings', 'nav.settings', 'settings.censor_title', '敏感词 敏感詞 违禁词 違禁詞 censor filter keyword block 拦截 攔截', 'settings.censor_desc', true),

  e('webui-api-key', '/webui-settings', 'nav.webui', 'settings.api_key_title', 'api key token access secret 接口 密钥 密鑰', 'settings.api_key_desc'),
  e('webui-password', '/webui-settings', 'nav.webui', 'settings.webpw_title', '密码 密碼 password login 登录 登入 auth trust device 30天', 'settings.webpw_desc', true),
  e('webui-logout', '/webui-settings', 'nav.webui', 'settings.logout', '退出登录 登出 退出登入 logout sign out 会话 會話 session', 'settings.logout_help'),
  e('webui-server', '/webui-settings', 'nav.webui', 'settings.server_title', 'ip host port 端口 端口号 監聽 listen address 18088 server', 'settings.server_desc'),
  e('webui-install', '/webui-settings', 'nav.webui', 'pwa.title', '安装为应用 安裝為應用 安装 安裝 应用 應用 桌面 主屏幕 主畫面 PWA install app desktop home screen standalone', 'pwa.desc'),
  e('webui-theme', '/webui-settings', 'nav.webui', 'settings.theme_title', '主题 主題 theme dark light system auto 深色 浅色 淺色 暗黑 明亮 自动明暗 自動明暗', 'settings.theme_desc'),
  e('webui-skin', '/webui-settings', 'nav.webui', 'skin.title', '皮肤 皮膚 潮酷 街头 街頭 D20 字带 字帶 选项卡缩放 分頁標籤縮放 pulsating tabs タブ 伸縮 同步变色 同步變色 箭头 箭頭 edgy street bands chevrons スタイリッシュ ストリート 文字帯 矢印 外观 外觀 美化 界面风格 介面風格 导入 匯入 导出 匯出 特效 动效 動效 动画 動畫 停止特效 skin appearance style import export effects animation motion スキン 見た目 エフェクト アニメーション', 'skin.desc'),
  e('page-skin-editor', '/skin-editor', 'nav.webui', 'skin_editor.title', '皮肤编辑器 皮膚編輯器 Logo 标志 標誌 面包屑 麵包屑 路径 分隔符 字号 字級 图标颜色 圖示顏色 breadcrumb wordmark typeface font size ロゴ パンくずリスト 自制皮肤 自製皮膚 自定义图形 自訂圖形 自定义字体 自訂字體 素材 危险导航项 危險導覽項目 退出程序 結束程式 destructive navigation quit app 危険な操作 アプリを終了 SVG shape font asset skin editor design スキン 編集 図形 フォント', 'skin_editor.desc'),
  e('webui-log', '/webui-settings', 'nav.webui', 'settings.log_title', '控制台日志 控制台日誌 运行日志 程序日志 记录级别 展示级别 调试 TRACE DEBUG INFO SUCCESS WARN ERROR msgID 插件日志 raw log 日志来源', 'runtime_logs.help'),

  e('notice-windows', '/notice-settings', 'nav.notice', 'noticeset.tab_windows', '通知窗口 群通知 私聊通知 event window update 更新结果 更新結果', 'noticeset.win_hint', true, 'windows'),
  e('settings-identity-email', '/settings', 'nav.settings', 'identitymail.title', 'QQ 邮箱 郵箱 绑定 綁定 验证 驗證 smtp email oauth', 'identitymail.desc'),
  e('notice-smtp', '/notice-settings', 'nav.notice', 'noticeset.push_smtp', '邮件 郵件 email smtp ssl host port sender receiver push', 'noticeset.push_smtp_desc', false, 'windows'),
  e('notice-webhook', '/notice-settings', 'nav.notice', 'noticeset.push_webhook', 'webhook http callback 回调 回呼 推送 url 企业微信 钉钉 飞书 自定义 请求 模板 variables json', 'noticeset.push_webhook_desc', false, 'windows'),
  e('notice-audit', '/notice-settings', 'nav.notice', 'noticeset.tab_audit', '审计 審計 审核 日志 日誌 audit operation history', 'noticeset.audit_hint', false, 'audit'),

  e('page-dashboard', '/', 'nav.dashboard', 'dashboard.title', '运行概览 運行概覽 dashboard overview status uptime 在线 在線 连接状态 連線狀態', 'dashboard.subtitle', true),
  e('dashboard-live-logs', '/', 'nav.dashboard', 'dashboard.recent_logs', '实时日志 實時日誌 即時日誌 增量轮询 SSE CDN live logs polling リアルタイムログ', 'runtime_logs.help'),
  e('dashboard-shortcuts', '/', 'nav.dashboard', 'dashboard_shortcuts.customize', '常用操作 快捷入口 排序 自定义 自訂 quick actions shortcuts', 'dashboard_shortcuts.description'),
  e('dashboard-resources', '/', 'nav.dashboard', 'dashboard.server_info', '核心内存 常驻内存 虚拟内存 硬盘 网络流量 上传 下载 常駐記憶體 虛擬記憶體 網路流量 上傳 下載 仮想メモリ 転送速度 rss vsz virtual memory disk io network upload download Android 隐藏 隱藏 非表示 hidden', 'dashboard.resources_hint'),
  e('page-statistics', '/statistics', 'nav.statistics', 'statistics.title', '数据统计 數據統計 statistics analytics metrics report trend 活跃用户 活躍使用者 活跃群组 活躍群組 骰点分布 骰點分佈 在线粒度 在線粒度', 'statistics.subtitle', true),
  e('page-playground', '/playground', 'nav.playground', 'nav.playground', '指令测试 指令測試 测试台 測試台 playground sandbox debug message 调试 調試'),
  e('page-help', '/help', 'nav.help', 'helpdoc.title', '帮助文档 幫助文件 help docs documentation topic 规则速查 規則速查', 'helpdoc.desc'),
  e('page-log-viewer', '/log-viewer', 'nav.logs', 'log_viewer.title', '日志预览 日誌預覽 日志渲染器 日誌渲染器 染色 聊天 角色颜色 角色顏色 导入日志 匯入日誌 log viewer preview render color chat import ログプレビュー 色分け 読み込み', 'log_viewer.local_note'),
  e('page-logs', '/logs', 'nav.logs', 'logs.title', '跑团记录 跑團記錄 跨群团务 跨群團務 日志 日誌 log record game export 导出 匯出', 'logs.subtitle'),
  e('page-roadmap', '/roadmap', 'nav.roadmap', 'roadmap.title', '开发计划 開發計畫 roadmap progress todo changelog 更新日志 更新日誌', 'roadmap.subtitle'),
  e('page-settings', '/settings', 'nav.settings', 'settings.title', '系统设置 系統設定 settings configuration preferences 全局 全域', 'settings.subtitle'),
  e('page-feedback', '/feedback', 'feedbackCenter.title', 'feedbackCenter.title', '反馈 反馈中心 转交 骰主 bug 建议 回饋 意見 開発者 フィードバック feedback reports ticket', 'feedbackCenter.help', true),
  e('performance-storage', '/performance', 'performance.title', 'storage.title', '垃圾文件 存储管理 磁盘占用 清理 儲存管理 暫存檔 ストレージ 削除 storage disk cleanup cache logs', 'storage.scope', false, 'storage'),
  e('performance-hardware', '/performance', 'performance.title', 'hardware.title', '硬件信息 硬體資訊 處理器 处理器 型号 型號 主频 記憶體 文件系统 挂载点 ハードウェア情報 周波数 hardware cpu model frequency cores filesystem screen', 'hardware.subtitle', false, 'hardware'),
  e('page-performance', '/performance', 'performance.title', 'performance.title', '性能统计 效能統計 パフォーマンス 内存 記憶體 交换空间 交換空間 压缩 核心 硬盘 磁盘 硬碟 读写 平均负载 平均負載 网络流量 網路流量 メモリ ディスク ネットワーク 平均負荷 memory ram swap rss cpu disk io i/o network traffic load average performance history trend Android 隐藏指标 隱藏指標 非表示 hidden metrics', 'performance.subtitle', true),
  e('page-webui', '/webui-settings', 'nav.webui', 'webui.title', 'webui 设置 設定 panel server login auth password port theme', 'webui.desc'),
  e('page-notice', '/notice-settings', 'nav.notice', 'noticeset.title', '通知设置 通知設定 notice notification smtp webhook audit window', 'noticeset.desc'),
  e('page-adapters', '/adapters', 'nav.adapters', 'adapters.title', '平台连接 平台連線 adapter onebot milky websocket webhook http qq official discord kook 账号 帳號 回调 回呼 扫码 AppID AppSecret 高级选项 反向 主动 被动 适配器名称 適配器名稱 用户名 使用者名稱 loginName loginId BotID', 'adapters.official_help', true),
  e('adapters-webhook-https', '/adapters', 'nav.adapters', 'adapters.receive_mode', 'QQ Webhook HTTPS TLS 公网 公網 域名 網域 证书 憑證 localhost 回调 回呼', 'adapters.webhook_public_required', true),
  e('page-replies', '/replies', 'nav.custom_replies', 'replies.title', '高级回复 進階回覆 自定义回复 自訂回覆 回复 回覆 advanced custom reply template text markdown variables 自定义 自訂', 'replies.subtitle'),
  e('commands-global-search', '/commands', 'nav.commands', 'commands.global_search', '指令搜索 指令搜尋 日志名称 日誌名稱 ログ名 log_name log_id 全局搜索 全域搜尋 查找指令 找指令 command search find', 'commands.subtitle'),
  e('page-commands', '/commands', 'nav.commands', 'commands.title', '指令 命令 command alias enable disable reply text', 'commands.subtitle'),
  e('visual-template-editor', '/commands', 'nav.commands', 'visual_editor.components', '插入变量 插入變數 变量说明 變數說明 variable descriptions 高级视觉 高階視覺 文案 预设 預設 载入预设 載入預設 按钮 按鈕 公式 公式预设 公式預設 方框普通掷骰 技能检定 擲骰 技能檢定 插入表格 挿入 表格 table skill check roll TeX 哥特体 理智变化 数学 數學 状态条 狀態條 粗体 粗體 斜体 斜體 引用 列表 格式工具栏 格式工具列 TeX latex visual buttons template preset markdown toolbar bold', 'visual_editor.preset_hint', true),
  e('commands-convert-markdown', '/commands', 'nav.commands', 'visual_editor.convert_all', '转为 Markdown 轉為 Markdown 纯文本 純文字 迁移 遷移 旧文案 舊文案 一键 一鍵 批量 批次 格式 convert plain markdown migrate', 'commands.format_hint', true),
  e('page-modules', '/modules', 'nav.modules', 'modules.title', '插件 plugin js javascript lua module extension config', 'modules.subtitle'),
  e('page-rules', '/rules', 'nav.rules', 'rules.title', '规则 規則 rule coc dnd dice system bundle 分享码 分享碼 share code 默认规则 預設規則 房规 房規', 'rules.desc'),
  e('rules-coc7r', '/rules', 'nav.rules', 'coc7r_ui.title', 'coc7r Keeper Companion CHA23197-H 安抚 安撫 震惊 理智 SAN Changed 专长 專長', 'coc7r_ui.help'),
  e('dice-random-source', '/settings', 'nav.settings', 'dice.random_title', '随机数 隨機數 真随机 真隨機 随机源 硬件 硬體 RDSEED 安全 掷骰 擲骰 RNG CSPRNG entropy system OpenSSL hardware', 'dice.random_help'),
  e('commands-status-bar', '/commands', 'nav.commands', 'commands.insert_status_bar', 'sn 状态条 狀態條 HP SAN 血条 血條 人物卡 群名片 插入 擲骰文本 status bar character', 'commands.status_bar_help'),
  e('page-decks', '/decks', 'nav.decks', 'decks.title', '牌堆 deck draw 抽取 upload', 'decks.subtitle'),
  e('page-files', '/files', 'nav.data_mgmt', 'image_resources.title', '文件管理 檔案管理 图片 圖片 资源 資源 上传 上傳 预览 預覽 文件夹 資料夾 复制图片代码 複製圖片代碼 image resources files asset upload preview folder copy code move rename recycle bin deck plugin', 'image_resources.help'),
  e('files-official-host', '/files', 'nav.data_mgmt', 'image_resources.officialHost', '官机图床 官機圖床 QQ 官方 素材管理 图片素材 qqbot-media markdown 100 张 缓存 快取 LRU', 'image_resources.officialHostHint', false, 'official'),
  e('page-groups', '/groups', 'nav.groups', 'groups.title', '群组 群組 group settings bot on off welcome notice QQ 官方群管 群公告 入群须知 入群須知 机器人权限 機器人權限 撤回 announcements permissions recall お知らせ', 'groups.subtitle'),
  e('page-players', '/players', 'nav.players', 'players.title', '玩家 用户 用戶 player character card binding', 'players.subtitle'),
  e('page-permissions', '/permissions', 'nav.banlist', 'banlist.title', '权限 權限 permission black list ban trust admin master whitelist', 'banlist.desc'),
  e('page-schedules', '/schedules', 'nav.schedules', 'nav.schedules', '定时任务 定時任務 schedule cron timer plugin command lua 群 指令', 'schedules.subtitle', true),
  e('page-ai', '/ai', 'nav.ai', 'ai.title', 'ai 人工智能 artificial intelligence 大模型 llm', 'ai.desc'),
  e('ai-master', '/ai', 'nav.ai', 'ai.master', 'ai 总开关 總開關 master enable disable', 'ai.master_desc'),
  e('ai-providers', '/ai', 'nav.ai', 'ai.tab_providers', '提供商 服务商 服務商 接入 provider base url api key 密钥 金鑰 openai deepseek claude anthropic 火山引擎 volcengine siliconflow 硅基流动 預設 预设 preset ollama', 'ai.providers_desc', true),
  e('ai-models', '/ai', 'nav.ai', 'ai.tab_models', '模型 通用模型 嵌入模型 embedding vision 图片输入 圖片輸入 token 费用 費用 限额 限額 test qwen bge-m3 价格 價格 pricing preset 預設 预设 思考 thinking reasoning 峰谷 谷时 峰時 谷時 时区 時區 缓存命中 cache 输出额度 輸出額度', 'ai.models_desc', true),
  e('ai-usages', '/ai', 'nav.ai', 'ai.tab_usages', '用途分配 用途 负载均衡 負載均衡 随机 隨機 顺序优先 順序優先 权重 權重 决策 決策 strategy load balance fallback', 'ai.usages_desc', true),
  e('ai-params', '/ai', 'nav.ai', 'ai.params', '请求参数 請求參數 temperature top_p max_tokens penalty 温度 溫度', 'ai.params_desc'),
  e('ai-polish', '/ai/polish', 'nav.ai', 'ai.polish', '回复润色 回覆潤色 polish rewrite rp 人设 人設 风格 風格 提示词 提示詞', 'ai.polish_desc', true),
  e('ai-translate', '/ai/translate', 'nav.ai', 'ai.trans', '回复翻译 回覆翻譯 翻译 翻譯 translate translation lang 语言 語言 多语言 多語言 缓存 快取', 'ai.trans_desc', true),
  e('ai-chat-reaction', '/ai/chat', 'nav.ai', 'ai.chat_reaction', '点赞 按讚 表情 回应 いいね reaction thumbs up Milky Discord', 'ai.chat_desc'),
  e('ai-chat-follow', '/ai/chat', 'nav.ai', 'ai.chat_follow_seconds', '接着聊 接著聊 继续对话 繼續對話 不@ 免@ 时长 時長 轮数 輪數 会話の続き follow up continue mention window rounds', 'ai.chat_trigger_desc'),
  e('ai-chat', '/ai/chat', 'nav.ai', 'ai.chat', 'ai 对话 對話 聊天 chat 人设 人設 上下文 context 关键词 關鍵詞 at 待机 待機', 'ai.chat_desc'),
  e('ai-memory-short', '/ai/chat', 'nav.ai', 'ai.mem', '短期记忆 短期記憶 群历史 群歷史 摘要 summary rolling memory 上下文 思维导图 思維導圖 graph 编辑 記憶', 'ai.mem_desc'),
  e('ai-memory-long', '/ai/chat', 'nav.ai', 'ai.mlong', '长期记忆 長期記憶 向量 vector embedding embed 相似度 similarity 事实 事實 top-k 群称呼 群稱呼 群黑话 群黑話 纠错 修正 来源 glossary alias jargon correction', 'ai.mlong_desc'),
  e('ai-tools', '/ai/chat', 'nav.ai', 'ai.tools', '工具调用 工具調用 function calling tools 掷骰 擲骰 人物卡 牌堆 执行指令 執行指令', 'ai.tools_desc'),
  e('ai-whitelist', '/ai/chat', 'nav.ai', 'ai.wl', 'ai 白名单 白名單 whitelist access control 授权 授權 费用 費用', 'ai.wl_desc'),
  e('ai-speech', '/ai/chat', 'nav.ai', 'ai.speech', '语音识别 語音識別 语音 語音 转文字 轉文字 speech voice whisper sensevoice transcription', 'ai.speech_desc'),
  e('ai-vision', '/ai/chat', 'nav.ai', 'ai.vision', '图像识别 圖像識別 识图 識圖 图片 圖片 多模态 多模態 vision image base64 图片大小 圖片大小 上限 KB 大小限制 思考 thinking 超时 超時 timeout 输出上限 輸出上限 max_tokens', 'ai.vision_desc'),
  e('ai-knowledge', '/ai/knowledge', 'nav.ai', 'knowledge.enable', '知识库 知識庫 knowledge base faq 问答 問答 直答 资料 資料 文档 文檔 检索 檢索 bm25 rag', 'knowledge.enable_desc', true),
  e('ai-knowledge-test', '/ai/knowledge', 'nav.ai', 'knowledge.test_title', '检索测试 檢索測試 搜索 搜尋 命中 覆盖度 覆蓋度 search test', 'knowledge.test_desc'),
  e('ai-knowledge-entries', '/ai/knowledge', 'nav.ai', 'knowledge.entries', '知识库条目 知識庫條目 团规 團規 世界观 世界觀 faq 导入 匯入 import', 'knowledge.entries_desc'),
  e('ai-npc', '/ai/npc', 'nav.ai', 'ai.npc', 'npc 扮演 角色 人设 人設 背景知识 背景知識 触发词 觸發詞 情绪 情緒 好感度', 'ai.npc_desc'),
  e('page-backup', '/backup', 'nav.backup', 'backup.title', '备份 備份 backup restore export import database 导入 匯入 迁移 遷移 旧版 舊版 DiceData DiceQQ 海豹 SealDice ZIP archive upload 压缩包 壓縮檔 上传 上傳 移行 インポート OpenOPQ 内置登录 內建登入 内蔵ログイン device login', 'backup.subtitle'),
  e('page-about', '/about', 'nav.about', 'about.title', '关于 關於 about project info 项目 專案 技术栈 技術棧', 'about.subtitle'),
  e('about-update', '/about', 'nav.about', 'about.update_title', '更新 升级 升級 update upgrade updater release 新版本 版本检测 版本檢測 自动检测 自動檢測 检查更新 檢查更新 自动更新 自動更新 自动升级 自動升級 在线升级 線上升級 github mirror 镜像 鏡像 镜像升级 鏡像升級 镜像更新 鏡像更新 container docker podman kubernetes k8s 容器 コンテナ 拉取镜像 拉取鏡像 下载 下載 安装 安裝 回滚 回滾', 'about.update_desc', true),
  e('about-update-schedule', '/about', 'nav.about', 'about.update_scheduled_install', '定时安装 定時安裝 定时更新 定時更新 先下载 先下載 凌晨 4点 4點 04:00 schedule scheduled installation update night upgrade', 'about.update_scheduled_install_desc', true),
];

export const searchDestination = (entry: SettingsSearchEntry) => {
  const params = new URLSearchParams();
  if (!entry.id.startsWith('page-')) params.set('focus', entry.id);
  if (entry.tab) params.set('tab', entry.tab);
  const query = params.toString();
  return query ? `${entry.path}?${query}` : entry.path;
};
