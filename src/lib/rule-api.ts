/** 规则与规则包接口的返回内容。 */
export interface RulePack {
  name: string; fullName: string; version: string; file: string; author: string; description?: string;
  diceSides: number; setKeys: string[]; mechanics?: string;
  aliasGroups: number; computedCount: number; manualCount: number; helpCount: number; attributeCount?: number; customCheck?: boolean;
  customCmds: string[]; cmdAlias: { from: string; to: string }[]; disableCmds: string[];
  builtin: boolean; enabled: boolean; ownerBundle?: string; ownerBundleFolder?: string;
}
export interface RuleBundle {
  name: string; folder: string; version: string; author: string; description: string;
  enabled: boolean; setKeys: string[];
  ruleFiles: number; cmdCount: number; helpdocEntries: number; luaMods: number; jsPlugins: number;
  ruleNames: string[]; helpdocFiles: string[]; luaNames: string[]; jsNames: string[];
  deckFiles?: string[]; cardFiles?: string[];
}
/** 由 JS 插件登记、可以用 .set 切换的规则。 */
export interface PluginRule { plugin: string; name: string; fullName: string; setKeys: string[]; }
export interface RuleChoice { key: string; name: string; }
export interface RuleSummary {
  name: string; fullName: string; version: string; author: string; description: string;
  keys: string[]; diceSides: number; check: string; levels: string[]; attributes: string[]; commands: string[]; create: string[]; decks: string[];
  entries: number; help: number; texts: number; disabled: string[]; basedOnCoc: boolean;
  file?: string; problems?: RuleProblem[];
}
export interface RuleProblem { code: string; where: string; }
export interface RuleInspection {
  kind: 'rule' | 'bundle'; exists: boolean; currentVersion: string; converted: boolean; keyOwners: { key: string; owner: string }[];
  // 单个规则
  content?: string; file?: string; builtin?: boolean; rule?: RuleSummary; problems?: RuleProblem[];
  // 规则包
  folder?: string; filename?: string; data?: string;
  bundle?: { name: string; version: string; author: string; description: string; keys: string[]; rules: RuleSummary[]; js: string[]; lua: string[]; decks: string[]; cards: string[]; help: string[] };
}
export interface RuleTestResult { matched: boolean; reply: string; status: string; error: string; changes: Record<string, number>; }

export async function ruleApi<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json();
  if (result.code !== 0) throw new Error(result.message);
  return result.data as T;
}
