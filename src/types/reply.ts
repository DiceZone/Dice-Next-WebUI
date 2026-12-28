/**
 * Custom reply rule type definitions.
 *
 * Reply rules define keyword-triggered auto-responses for the bot.
 */

export const MATCH_TYPES = ['search', 'keyword', 'prefix', 'suffix', 'similar', 'regex', 'exclude', 'length'] as const;
export type MatchType = (typeof MATCH_TYPES)[number];
export type ReplyLogic = 'and' | 'or';

export interface ReplyCondition {
  type: MatchType;
  content: string;
}

/** 生效范围：'' 不限 | allow 仅指定群 | deny 排除指定群 */
export type ReplyScopeMode = '' | 'allow' | 'deny';
export type ReplyChannelScope = 'global' | 'adapter' | 'account';

export interface ReplyRule {
  id: string;
  channelScope?: ReplyChannelScope;
  channelTarget?: string;
  matchType: MatchType;
  matchContent: string;
  replyContent: string;
  // Enhanced engine (always present from the API):
  conditions?: ReplyCondition[];
  logic?: ReplyLogic;
  results?: string[];
  resultWeights?: number[];
  command?: string; // poke: legacy mapped-command compatibility
  enabled: boolean;
  priority: number;
  // 触发限制（对齐原版每条规则自带的限制项）：
  prob?: number;         // 0-100，默认 100
  cooldownSec?: number;  // 冷却秒，默认 0
  scopeMode?: ReplyScopeMode;
  scopeIds?: string;     // 逗号分隔群号
  cooldownNotice?: string;   // 冷却中回这句（空=沉默）
  dayLimit?: number;         // 每日上限（按 规则×窗口；0=不限）
  dayLimitNotice?: string;   // 达到日限回这句（空=沉默）
  scopeUsersMode?: ReplyScopeMode;
  scopeUsers?: string;       // 逗号分隔用户ID
  sealTemplate?: boolean;    // 内容按海豹模板求值
  createdAt: string;
  updatedAt: string;
  /** API-only hint: this save reused or merged an identical rule. */
  deduplicated?: boolean;
}

export interface ReplyFormData {
  channelScope?: ReplyChannelScope;
  channelTarget?: string;
  conditions: ReplyCondition[];
  logic: ReplyLogic;
  results: string[];
  resultWeights?: number[];
  enabled?: boolean;
  command?: string;
  priority: number;
  prob?: number;
  cooldownSec?: number;
  scopeMode?: ReplyScopeMode;
  scopeIds?: string;
  cooldownNotice?: string;
  dayLimit?: number;
  dayLimitNotice?: string;
  scopeUsersMode?: ReplyScopeMode;
  scopeUsers?: string;
  sealTemplate?: boolean;
  // legacy single fields kept for back-compat with any old callers
  matchType?: MatchType;
  matchContent?: string;
  replyContent?: string;
}

/** Default priority for new reply rules. */
export const DEFAULT_REPLY_PRIORITY = 100;
