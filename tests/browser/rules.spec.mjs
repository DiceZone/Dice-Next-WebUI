import { test, expect } from '@playwright/test';

const pack = {
  name: 'pocket', fullName: '口袋规则', author: '希亚', set: { keys: ['pocket'], diceSides: 20 },
  attributes: [{ name: '力量', alias: ['str'], value: 10 }, { name: '运动', value: '力量/2' }],
  check: { dice: '1d20', total: '出目 + 技能', levels: [{ name: '成功', when: '结果 >= 难度', grade: 'success' }, { name: '失败', grade: 'failure' }] },
  commands: { add: { 休息: { script: '{% 体力 = 体力 + 1d6 %}{nick}休息了一会儿', help: '恢复 1d6 体力' } } },
};
const listed = { name: 'pocket', fullName: '口袋规则', version: '1.0.0', file: 'pocket.json', author: '希亚', diceSides: 20, setKeys: ['pocket'],
  aliasGroups: 1, computedCount: 1, manualCount: 0, helpCount: 1, attributeCount: 2, customCheck: true, customCmds: ['休息'], cmdAlias: [], disableCmds: [], builtin: false, enabled: true };
const summary = { name: 'pocket', fullName: '口袋规则', version: '1.1.0', author: '希亚', description: '', keys: ['pocket'], diceSides: 20, check: '1d20',
  levels: ['成功', '失败'], attributes: ['力量', '运动'], commands: ['休息'], create: [], decks: [], entries: 0, help: 1, texts: 0, disabled: [], basedOnCoc: false };

test.beforeEach(async ({ page }, info) => {
  await page.addInitScript((theme) => {
    localStorage.setItem('dice-lang', 'zh-Hans');
    localStorage.setItem('dice-next:tour-mode', 'veteran');
    localStorage.setItem('dice-app-store', JSON.stringify({ state: { sidebarCollapsed: true, theme }, version: 0 }));
  }, info.project.name === 'dark' ? 'dark' : 'light');
});

/** 模拟规则接口；返回写入请求的记录。 */
async function mockRules(page, { exists = false, problems = [] } = {}) {
  const written = [];
  const reply = (route, data) => route.fulfill({ json: { code: 0, data } });
  await page.route('**/api/rulepacks', route => reply(route, { bundles: [] }));
  await page.route('**/api/rules**', route => {
    const { pathname } = new URL(route.request().url());
    const body = route.request().method() === 'GET' ? null : route.request().postDataJSON();
    if (pathname === '/api/rules') return reply(route, { packs: [listed], plugins: [], choices: [{ key: 'coc7', name: 'Call of Cthulhu 7' }, { key: 'pocket', name: '口袋规则' }], default: '' });
    if (pathname === '/api/rules/starters') return reply(route, { starters: [{ kind: 'd20', content: JSON.stringify({ ...pack, name: '', fullName: '' }) }, { kind: 'blank', content: '{}' }] });
    if (pathname === '/api/rules/share') return reply(route, { code: 'DNRULE1.example', filename: 'pocket.json', content: JSON.stringify(pack) });
    if (pathname === '/api/rules/file') return reply(route, { file: 'pocket.json', content: JSON.stringify(pack) });
    if (pathname === '/api/rules/inspect') return reply(route, { kind: 'rule', file: 'pocket.json', content: JSON.stringify(pack), exists, currentVersion: exists ? '1.0.0' : '', converted: false, keyOwners: [], rule: summary, problems });
    written.push({ path: pathname, body });
    if (pathname === '/api/rules/test') return reply(route, { matched: true, reply: '希亚进行运动检定：11[1d20] + 5=16 成功', status: '', error: '', changes: { 体力: 5 } });
    return reply(route, { loaded: 1 });
  });
  return written;
}

test('rules can be the default, shared and imported from a code', async ({ page }) => {
  const written = await mockRules(page, { exists: true });
  await page.goto('/#/rules');
  await expect(page.getByText('口袋规则', { exact: true }).first()).toBeVisible();
  await page.getByRole('combobox', { name: '默认规则' }).click();
  await page.getByRole('option', { name: '口袋规则（pocket）' }).click();
  await expect.poll(() => written.at(-1)).toEqual({ path: '/api/rules/default', body: { key: 'pocket' } });

  await page.getByRole('button', { name: '分享', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '分享码' })).toHaveValue('DNRULE1.example');
  await page.keyboard.press('Escape');

  const direct = page.getByRole('button', { name: '导入规则', exact: true });
  if (await direct.isVisible()) await direct.click();
  else { await page.getByRole('button', { name: /更多/ }).last().click(); await page.getByRole('menuitem', { name: '导入规则' }).click(); }
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('DNRULE1.example');
  await dialog.getByRole('button', { name: '查看内容' }).click();
  // 确认之前只显示内容，不写入。
  await expect(dialog.getByText('1.0.0')).toBeVisible();
  await expect(dialog.getByText('运动')).toBeVisible();
  expect(written.some((request) => request.path === '/api/rules/upload')).toBe(false);
  await dialog.getByRole('button', { name: '替换' }).click();
  await expect.poll(() => written.at(-1)?.path).toBe('/api/rules/upload');
  expect(JSON.parse(written.at(-1).body.content).name).toBe('pocket');
  await expect(dialog).toBeHidden();
});

test('a new rule starts from a starter, runs a command and saves its attributes', async ({ page }, info) => {
  const written = await mockRules(page);
  await page.goto('/#/rules');
  await page.getByRole('button', { name: '新建规则' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /d20/i }).click();
  await dialog.getByRole('textbox', { name: '名称', exact: true }).fill('demo');
  for (const tab of ['属性表', '检定', '指令', '资料', '高级', '源码', '基本']) {
    // 窄屏的页签是下拉选择。
    if (info.project.name === 'mobile') {
      await dialog.getByRole('combobox').first().click();
      await page.getByRole('option', { name: tab, exact: true }).click();
    } else await dialog.getByRole('tab', { name: tab, exact: true }).click();
    // 每个页签的内容都不超出对话框宽度。
    expect(await dialog.getByRole('tabpanel').evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
  }
  await dialog.getByRole('button', { name: /^\.ra 运动/ }).click();
  await expect(dialog.getByText('希亚进行运动检定：11[1d20] + 5=16 成功')).toBeVisible();
  const tested = written.find((request) => request.path === '/api/rules/test');
  expect(JSON.parse(tested.body.content).check.dice).toBe('1d20');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => written.at(-1)?.path).toBe('/api/rules/upload');
  const saved = JSON.parse(written.at(-1).body.content);
  expect(saved.name).toBe('demo');
  expect(saved.attributes).toEqual(pack.attributes);
  expect(saved.commands.add).toEqual(pack.commands.add);
});

test('the editor reports problems and asks before discarding changes', async ({ page }) => {
  await mockRules(page, { problems: [{ code: 'alias_used', where: 'str' }] });
  await page.goto('/#/rules');
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const dialog = page.getByRole('dialog').first();
  await dialog.getByRole('textbox', { name: '显示名称' }).fill('改名');
  await expect(dialog.getByText('名称或同义词「str」重复')).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(dialog.getByRole('textbox', { name: '显示名称' })).toHaveValue('改名');
});
