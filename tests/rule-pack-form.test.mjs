import test from 'node:test';
import assert from 'node:assert/strict';
import { attributesToText, COC7R_OPTIONS, emptyAttribute, emptyCommand, emptyForm, emptyLevel, formToJson, jsonToForm, parseTestAttributes, sampleCommands, textToAttributes } from '../.test-dist/lib/rule-pack-form.js';

test('native profile, help and future metadata survive editing', () => {
  const source = { name: 'coc7r', mechanics: 'keeper-companion-2026', options: { bases: false, specialties: false, take5: false, future: 3 },
    set: { keys: ['coc7r'], diceSides: 100, future: 'keep' },
    help: { coc7r: 'Usage' }, source: { pages: [22,94] }, custom: { nested: true },
    commands: { add: { helpme: { output: 'text', help: 'help', future: 1 } }, future: true } };
  const form = jsonToForm(source);
  form.fullName = 'Test';
  form.options.take5 = true;
  const saved = formToJson(form);
  assert.equal(saved.mechanics, source.mechanics);
  assert.deepEqual(saved.help, source.help);
  assert.deepEqual(saved.source, source.source);
  assert.deepEqual(saved.custom, source.custom);
  assert.deepEqual(saved.options, { bases: false, specialties: false, take5: true, future: 3 });
  assert.equal(saved.set.future, 'keep');
  assert.equal(saved.commands.future, true);
  assert.deepEqual(saved.commands.add.helpme, { output: 'text', help: 'help', future: 1 });
  assert.equal(source.options.take5, false);
});
test('every field of the current format survives a round trip', () => {
  const source = { name: 'adv', fullName: '冒险', version: '1.2.0', author: '希亚', description: '说明', extends: 'none',
    set: { keys: ['adv', '冒险'], diceSides: 20, tip: '开始' }, script: 'func f(x) { return x }',
    attributes: [{ name: '力量', alias: ['str'], group: '六维', value: 10, create: '4d6kh3', future: 1 }, { name: '体力', value: '力量*2', max: '力量*2', show: '{体力}', hidden: true }],
    check: { dice: '1d20', bonus: '2d20kh1', penalty: '2d20kl1', total: '出目 + 技能', dc: '10', levels: [{ name: '成功', when: '结果 >= 难度', grade: 'success', text: '好' }, { name: '失败', grade: 'failure' }], reply: '{过程}', commands: ['检定'], future: 2 },
    sn: { a: '{nick}', b: 'HP{体力}' },
    commands: { add: { 冲刺: { script: '{敏捷}', help: '移动' }, 旧式: '{敏捷}' }, alias: { 攻击: 'ra 力量' }, disable: ['sc'] },
    entries: { 掩体: '+2' }, help: { 冒险: '说明' }, decks: { 签: ['上', '下'] }, texts: { 'dice.roll.result': '{res}' }, create: { hero: { 力量: '18' } } };
  assert.deepEqual(formToJson(jsonToForm(source)), source);
  assert.equal(formToJson(jsonToForm({ name: 'x', sn: '{nick}' })).sn, '{nick}');
});
test('legacy synonyms, defaults and formulas become one attribute table', () => {
  const form = jsonToForm({ name: 'old', alias: { 侦查: ['观察'], 力量: ['STR'] }, defaults: { 观察: 40, str: 50 }, computed: { 闪避: '敏捷/2', 生命值: '体质/10' }, successLevels: { builtin: 'coc7' } });
  assert.deepEqual(form.attributes.map(({ name, alias, value, max }) => [name, alias, value, max]), [['侦查', '观察', '40', ''], ['力量', 'STR', '50', ''], ['闪避', '', '敏捷/2', ''], ['生命值', '', '', '体质/10']]);
  const saved = formToJson(form);
  for (const key of ['alias', 'defaults', 'computed', 'successLevels']) assert.equal(saved[key], undefined);
  assert.deepEqual(saved.attributes[0], { name: '侦查', alias: ['观察'], value: 40 });
});
test('deleting editable fields remains possible without deleting unknown metadata', () => {
  const form = jsonToForm({ name: 'old', alias: { x: ['y'] }, defaults: { x: 12 }, commands: { disable: ['ra'], future: 1 }, help: { x: 'help' } });
  form.attributes = []; form.disableCmds = '';
  const saved = formToJson(form);
  assert.equal(saved.attributes, undefined);
  assert.equal(saved.alias, undefined);
  assert.deepEqual(saved.commands, { future: 1 });
  assert.deepEqual(saved.help, { x: 'help' });
});
test('new rows are written in the current syntax and empty rows are dropped', () => {
  const form = emptyForm();
  form.name = ' house '; form.setKeys = 'a，b、 c'; form.diceSides = 'x';
  form.attributes = [{ ...emptyAttribute('技能'), name: '侦查', value: '-5', alias: '观察， 瞭望' }, emptyAttribute()];
  form.commands = [{ ...emptyCommand(), name: '冲刺', text: '{敏捷}' }, emptyCommand()];
  form.check = { ...form.check, custom: true, dice: '1d20', levels: [{ ...emptyLevel(), name: '成功', when: '出目 > 10' }, emptyLevel()] };
  const saved = formToJson(form);
  assert.deepEqual(saved.set, { keys: ['a', 'b', 'c'], diceSides: 100 });
  assert.deepEqual(saved.attributes, [{ name: '侦查', alias: ['观察', '瞭望'], group: '技能', value: -5 }]);
  assert.deepEqual(saved.commands, { add: { 冲刺: { script: '{敏捷}' } } });
  assert.deepEqual(saved.check, { dice: '1d20', levels: [{ name: '成功', when: '出目 > 10', grade: 'success' }] });
  form.check.custom = false;
  assert.equal(formToJson(form).check, undefined);
});
test('the attribute table can be edited as text without losing other settings', () => {
  const rows = [{ ...emptyAttribute('属性'), name: '力量', value: '50', alias: 'STR', create: '3d6*5' }, { ...emptyAttribute('技能'), name: '侦查', value: '25' }];
  const text = attributesToText(rows);
  assert.equal(text, '[属性]\n力量 = 50 | STR\n\n[技能]\n侦查 = 25');
  assert.deepEqual(textToAttributes(text, rows), rows);
  const edited = textToAttributes('敏捷＝50\n【技能】\n力量 = 60 ｜ str，臂力\n力量 = 70\n闪避 = 敏捷/2', rows);
  assert.deepEqual(edited.map((row) => [row.name, row.group, row.value, row.alias, row.create]), [['敏捷', '', '50', '', ''], ['力量', '技能', '60', 'str, 臂力', '3d6*5'], ['闪避', '技能', '敏捷/2', '', '']]);
});
test('test input accepts the usual ways of writing a card', () => {
  assert.deepEqual(parseTestAttributes('力量50 敏捷=60, 体质：70；San -5 STR 40'), { 力量: 50, 敏捷: 60, 体质: 70, San: -5, STR: 40 });
  assert.deepEqual(parseTestAttributes(''), {});
  const form = jsonToForm({ name: 'x', attributes: [{ name: '力量', create: '3d6' }], check: { dice: '1d20', levels: [{ name: '成功', when: '结果 >= 难度' }] }, commands: { add: { 冲刺: '1' } }, sn: '{nick}' });
  assert.deepEqual(sampleCommands(form), ['.ra 力量 12', '.冲刺', '.st show', '.pc build', '.sn']);
});
test('every Keeper Companion module is a separate switch with the server defaults', () => {
  assert.deepEqual(Object.fromEntries(COC7R_OPTIONS), {
    creation: true, skills: true, movement: true, sanity: true, bases: false, specialties: false, take5: false });
  const form = jsonToForm({ name: 'coc7r', mechanics: 'keeper-companion-2026', options: { take5: true } });
  form.options.sanity = false;
  assert.deepEqual(formToJson(form).options, { take5: true, sanity: false });
});
