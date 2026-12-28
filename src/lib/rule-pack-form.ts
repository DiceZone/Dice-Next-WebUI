// 规则编辑器的表单内容，与规则 JSON 双向转换。没有对应栏位的内容保留在 original 与 extra 里。
type Json = Record<string, unknown>;

export interface KV { k: string; v: string; }
/** 属性表的一行；value 可以是数字或算式。 */
export interface AttributeRow {
  name: string; alias: string; group: string; value: string;
  max: string; create: string; show: string; hidden: boolean; extra: Json;
}
/** 成功等级，从上往下取第一个成立的；when 为空表示其余情况。 */
export interface LevelRow { name: string; when: string; grade: string; text: string; extra: Json; }
/** legacy 为真时使用旧版 {表达式} 模板。 */
export interface CommandRow { name: string; text: string; help: string; legacy: boolean; extra: Json; }
export interface CheckForm {
  custom: boolean; dice: string; bonus: string; penalty: string; total: string; dc: string;
  reply: string; commands: string; levels: LevelRow[]; extra: Json;
}
export interface PackForm {
  original: Json;
  mechanics: string;
  options: Record<string, boolean>;
  name: string; fullName: string; version: string; author: string; description: string;
  base: string;           // 继承的规则；空 = 自动
  setKeys: string; diceSides: string; tip: string;
  attributes: AttributeRow[];
  check: CheckForm;
  commands: CommandRow[]; cmdAlias: KV[]; disableCmds: string;
  entries: KV[]; help: KV[]; decks: KV[]; texts: KV[]; nameCards: KV[];
  script: string;
}

// Keeper Companion modules: each is a separate switch. A pack saved before a
// module existed has no key for it, and the server then applies these defaults.
export const COC7R_OPTIONS = [
  ['creation', true], ['skills', true], ['movement', true], ['sanity', true],
  ['bases', false], ['specialties', false], ['take5', false],
] as const;
export const GRADES = ['critical', 'extreme', 'hard', 'success', 'failure', 'fumble'] as const;
export const STARTERS = ['house', 'percentile', 'd20', 'pool', '2d6', '3d6', 'fate', 'blank'] as const;

export const emptyAttribute = (group = ''): AttributeRow => ({ name: '', alias: '', group, value: '', max: '', create: '', show: '', hidden: false, extra: {} });
export const emptyLevel = (): LevelRow => ({ name: '', when: '', grade: 'success', text: '', extra: {} });
export const emptyCommand = (): CommandRow => ({ name: '', text: '', help: '', legacy: false, extra: {} });
const emptyCheck = (): CheckForm => ({ custom: false, dice: '', bonus: '', penalty: '', total: '', dc: '', reply: '', commands: '', levels: [], extra: {} });

export const emptyForm = (): PackForm => ({
  original: {}, mechanics: '', options: {},
  name: '', fullName: '', version: '1.0.0', author: '', description: '', base: '', setKeys: '', diceSides: '100', tip: '',
  attributes: [], check: emptyCheck(), commands: [], cmdAlias: [], disableCmds: '',
  entries: [], help: [], decks: [], texts: [], nameCards: [], script: '',
});

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const object = (value: unknown): Json => isObject(value) ? value : {};
const text = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
const list = (value: unknown): string[] => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];
const rows = (value: unknown): KV[] => Object.entries(object(value)).map(([k, v]) => ({ k, v: Array.isArray(v) ? list(v).join('\n') : text(v) }));
const rest = (value: Json, known: readonly string[]): Json => Object.fromEntries(Object.entries(value).filter(([key]) => !known.includes(key)));
export const splitList = (value: string) => value.split(/[,，、\n]/).map((item) => item.trim()).filter(Boolean);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const ATTRIBUTE_FIELDS = ['name', 'alias', 'group', 'value', 'max', 'create', 'show', 'hidden'];
const VITALS = ['生命值', '生命', 'hp', '理智', 'san', '魔法值', '魔法', 'mp'];

/** 旧写法把同义词、默认值与算式分开存放，这里合并到属性表。 */
function foldLegacyAttributes(pack: Json, table: AttributeRow[]) {
  const stated = new Set(table.filter((row) => row.value));
  const find = (name: string) => table.find((row) => same(row.name, name)) ?? table.find((row) => splitList(row.alias).some((alias) => same(alias, name)));
  const row = (name: string) => {
    const found = find(name);
    if (found) return found;
    const created = { ...emptyAttribute(), name: name.trim() };
    table.push(created);
    return created;
  };
  for (const [name, names] of Object.entries(object(pack.alias))) {
    const target = row(name);
    const known = splitList(target.alias);
    target.alias = [...known, ...list(names).filter((alias) => !known.some((each) => same(each, alias)))].join(', ');
  }
  const put = (name: string, value: string) => { const target = row(name); if (!stated.has(target) && !target.value) target.value = value; };
  // 同时有默认值和算式时，算式优先。
  for (const field of ['derived', 'computed'] as const) for (const [name, formula] of Object.entries(object(pack[field]))) {
    if (field === 'computed' && VITALS.includes(name.toLowerCase())) { const target = row(name); target.max ||= text(formula); } else put(name, text(formula));
  }
  for (const [name, value] of Object.entries(object(pack.defaults))) put(name, text(value));
}

export function jsonToForm(pack: Json): PackForm {
  const form = emptyForm();
  form.original = structuredClone(pack);
  form.mechanics = text(pack.mechanics);
  for (const [key, value] of Object.entries(object(pack.options))) if (typeof value === 'boolean') form.options[key] = value;
  form.name = text(pack.name); form.fullName = text(pack.fullName); form.version = text(pack.version);
  form.author = text(pack.author); form.description = text(pack.description); form.base = text(pack.extends); form.script = text(pack.script);
  const set = object(pack.set);
  form.diceSides = text(set.diceSides) || '100'; form.setKeys = list(set.keys).join(', '); form.tip = text(set.tip);
  if (Array.isArray(pack.attributes)) form.attributes = pack.attributes.filter(isObject).map((item) => ({
    name: text(item.name), alias: list(item.alias).join(', '), group: text(item.group), value: text(item.value), max: text(item.max),
    create: text(item.create), show: text(item.show), hidden: item.hidden === true, extra: rest(item, ATTRIBUTE_FIELDS),
  }));
  foldLegacyAttributes(pack, form.attributes);
  if (isObject(pack.check)) {
    const check = pack.check;
    form.check = {
      custom: !!text(check.dice) || (Array.isArray(check.levels) && check.levels.length > 0),
      dice: text(check.dice), bonus: text(check.bonus), penalty: text(check.penalty), total: text(check.total), dc: text(check.dc),
      reply: text(check.reply), commands: list(check.commands).join(', '),
      levels: Array.isArray(check.levels) ? check.levels.filter(isObject).map((item) => ({ name: text(item.name), when: text(item.when), grade: text(item.grade), text: text(item.text), extra: rest(item, ['name', 'when', 'grade', 'text']) })) : [],
      extra: rest(check, ['dice', 'bonus', 'penalty', 'total', 'dc', 'reply', 'commands', 'levels']),
    };
  }
  const commands = object(pack.commands);
  form.disableCmds = list(commands.disable).join(', ');
  form.cmdAlias = rows(commands.alias);
  form.commands = Object.entries(object(commands.add)).map(([name, value]) => isObject(value)
    ? { name, text: text(value.script) || text(value.output), help: text(value.help), legacy: !text(value.script), extra: rest(value, ['script', 'output', 'help']) }
    : { name, text: text(value), help: '', legacy: true, extra: {} });
  form.entries = rows(pack.entries); form.help = rows(pack.help); form.decks = rows(pack.decks); form.texts = rows(pack.texts);
  form.nameCards = typeof pack.sn === 'string' ? (pack.sn ? [{ k: '', v: pack.sn }] : []) : rows(pack.sn);
  return form;
}

const number = (value: string): number | string => /^[+-]?\d+$/.test(value.trim()) ? Number(value) : value.trim();
/** 去掉没有填写的栏位。 */
const compact = (value: Json): Json => Object.fromEntries(Object.entries(value).filter(([, item]) =>
  item !== '' && item !== undefined && item !== false && !(Array.isArray(item) && !item.length) && !(isObject(item) && !Object.keys(item).length)));
const record = (items: KV[], convert: (value: string) => unknown = (value) => value): Json =>
  Object.fromEntries(items.filter((item) => item.k.trim() && item.v.trim()).map((item) => [item.k.trim(), convert(item.v)]));

export function attributeToJson(row: AttributeRow): Json {
  return { name: row.name.trim(), ...compact({ alias: splitList(row.alias), group: row.group.trim(), value: number(row.value), max: row.max.trim(),
    create: row.create.trim(), show: row.show, hidden: row.hidden }), ...row.extra };
}

export function formToJson(form: PackForm): Json {
  const original = structuredClone(form.original);
  const set = object(original.set), commands = object(original.commands);
  const check = form.check;
  const cards = form.nameCards.filter((card) => card.v.trim());
  const known = ['name', 'fullName', 'version', 'author', 'description', 'extends', 'set', 'mechanics', 'options', 'script', 'attributes', 'alias', 'defaults',
    'derived', 'computed', 'successLevels', 'check', 'sn', 'commands', 'entries', 'help', 'decks', 'texts'];
  return {
    ...compact({
      name: form.name.trim(), fullName: form.fullName.trim(), version: form.version.trim(), author: form.author.trim(), description: form.description.trim(),
      extends: form.base.trim(),
      set: { ...rest(set, ['keys', 'diceSides', 'tip']), keys: splitList(form.setKeys), diceSides: Number.parseInt(form.diceSides, 10) || 100, ...compact({ tip: form.tip.trim() }) },
      mechanics: form.mechanics,
      options: form.mechanics ? { ...object(original.options), ...form.options } : object(original.options),
      script: form.script.trim(),
      attributes: form.attributes.filter((row) => row.name.trim()).map(attributeToJson),
      check: check.custom || check.commands.trim() || Object.keys(check.extra).length ? compact({
        ...(check.custom ? { dice: check.dice.trim(), bonus: check.bonus.trim(), penalty: check.penalty.trim(), total: check.total.trim(), dc: check.dc.trim(),
          levels: check.levels.filter((level) => level.name.trim() || level.text.trim()).map((level) => ({ name: level.name.trim(), ...compact({ when: level.when.trim(), grade: level.grade, text: level.text }), ...level.extra })),
          reply: check.reply } : {}),
        commands: splitList(check.commands), ...check.extra,
      }) : {},
      sn: cards.length === 1 && !cards[0].k.trim() ? cards[0].v.trim() : Object.fromEntries(cards.map((card, index) => [card.k.trim() || String(index + 1), card.v.trim()])),
      commands: compact({
        ...rest(commands, ['add', 'alias', 'disable']),
        add: Object.fromEntries(form.commands.filter((row) => row.name.trim() && row.text.trim()).map((row) => {
          const extra = { ...compact({ help: row.help.trim() }), ...row.extra };
          return [row.name.trim(), !row.legacy ? { script: row.text, ...extra } : Object.keys(extra).length ? { output: row.text, ...extra } : row.text];
        })),
        alias: record(form.cmdAlias, (value) => value.trim()), disable: splitList(form.disableCmds),
      }),
      entries: record(form.entries), help: record(form.help), texts: record(form.texts),
      decks: record(form.decks, (value) => value.split('\n').map((line) => line.trim()).filter(Boolean)),
    }),
    ...rest(original, known),
  };
}

/** 属性表的文字写法：[分组] 一行，之后每行「名称 = 数值或算式 | 同义词」。 */
export function attributesToText(table: AttributeRow[]): string {
  const lines: string[] = [];
  let group = '';
  for (const row of table) {
    if (row.group.trim() !== group) { group = row.group.trim(); lines.push(...(lines.length ? [''] : []), `[${group}]`); }
    lines.push(row.name + (row.value.trim() ? ` = ${row.value.trim()}` : '') + (row.alias.trim() ? ` | ${splitList(row.alias).join(', ')}` : ''));
  }
  return lines.join('\n');
}
export function textToAttributes(source: string, previous: AttributeRow[]): AttributeRow[] {
  const table: AttributeRow[] = [];
  let group = '';
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^[[【](.*)[\]】]$/);
    if (heading) { group = heading[1].trim(); continue; }
    const [head, ...aliases] = line.split(/[|｜]/);
    const equals = head.search(/[=＝]/);
    const name = (equals < 0 ? head : head.slice(0, equals)).trim();
    if (!name || table.some((row) => same(row.name, name))) continue;
    table.push({ ...(previous.find((row) => same(row.name, name)) ?? emptyAttribute()), name, group,
      value: equals < 0 ? '' : head.slice(equals + 1).trim(), alias: splitList(aliases.join(',')).join(', ') });
  }
  return table;
}

/** 试运行时可以直接点选的指令。 */
export function sampleCommands(form: PackForm): string[] {
  // 有上限的多半是体力一类的资源，检定示例优先用其他属性。
  const usable = form.attributes.filter((row) => row.name.trim() && !row.hidden).reverse();
  const skill = (usable.find((row) => !row.max.trim()) ?? usable[0])?.name.trim();
  const commands: string[] = [];
  if (skill) commands.push(`.ra ${skill}${form.check.custom && /难度|難度|\bdc\b/i.test(form.check.levels.map((level) => level.when).join(' ')) && !form.check.dc.trim() ? ' 12' : ''}`);
  commands.push(...form.commands.filter((row) => row.name.trim()).slice(0, 4).map((row) => '.' + row.name.trim()));
  if (form.attributes.length) commands.push('.st show');
  if (form.attributes.some((row) => row.create.trim())) commands.push('.pc build');
  if (form.nameCards.some((card) => card.v.trim())) commands.push('.sn');
  return commands;
}
/** 「力量=50, 敏捷 60」→ 试运行用的人物卡。 */
export function parseTestAttributes(source: string): Record<string, number> {
  return Object.fromEntries([...source.matchAll(/([^\s\d,，;；=＝:：+-][^\s,，;；=＝:：]*?)\s*[=＝:：]?\s*(-?\d+)(?=$|[\s,，;；])/g)].map((match) => [match[1], Number(match[2])]));
}
