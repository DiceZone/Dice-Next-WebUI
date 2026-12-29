import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const manifest = JSON.parse(readFileSync(new URL('../../src/routes/route-manifest.json', import.meta.url)));
const fonts = JSON.parse(readFileSync(new URL('../fixtures/skin-fonts.json', import.meta.url)));

test('performance charts support range changes and incremental updates', async ({ page }) => {
  const cursors = [];
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname === '/api/system/sysinfo' && url.searchParams.has('performance'))
      cursors.push(Number(url.searchParams.get('since')));
  });
  await page.goto('/#/performance');
  await expect(page.getByRole('heading', { name: '性能统计', exact: true })).toBeVisible();
  await expect(page.locator('main svg[role="img"][tabindex]')).toHaveCount(7);
  const titles = await page.locator('main svg[role="img"][tabindex]').evaluateAll(
    charts => charts.map(chart => chart.getAttribute('aria-label').split(' · ')[0]));
  expect(titles).toEqual(['平均负载', 'CPU 使用率', '系统物理内存', '硬盘占用', '硬盘 I/O', '网络流量', '核心常驻内存']);
  const memory = page.getByRole('img', { name: /系统物理内存.*系统交换空间/ });
  await expect(memory.locator('[data-series]')).toHaveCount(2);
  const swap = page.getByRole('button', { name: '系统交换空间' });
  await swap.click();
  await expect(memory.locator('[data-series]')).toHaveCount(1);
  await expect(memory.locator('[data-series="swap_used_mb"]')).toHaveCount(1);
  await swap.click();
  await expect(memory.locator('[data-series]')).toHaveCount(2);
  await expect(page.getByRole('img', { name: '硬盘 I/O' }).locator('[data-series]')).toHaveCount(2);
  await expect(page.getByRole('img', { name: '网络流量' }).locator('[data-series]')).toHaveCount(2);
  await expect(page.getByRole('img', { name: '平均负载' }).locator('[data-series]')).toHaveCount(3);
  const range = page.getByRole('button', { name: '10 分钟' });
  await range.click();
  await expect(range).toHaveAttribute('aria-pressed', 'true');
  const rss = page.getByRole('img', { name: /核心常驻内存.*核心交换空间/ });
  await rss.press('ArrowLeft');
  await expect(page.locator('main output')).toContainText('MiB');
  await page.locator('main').getByRole('button', { name: '刷新', exact: true }).click();
  await expect.poll(() => cursors[1]).toBeGreaterThan(0);
  expect(cursors[0]).toBe(0);
  await page.getByRole('link', { name: '硬件信息' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '硬件信息' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Virtual CPU');
  await expect(page.locator('main')).toContainText('ext4');
  await expect(page.getByRole('heading', { name: '本机浏览器' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: '性能统计' }).click();
  await expect(range).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Android hides unavailable readings on both pages, then restores measured zero', async ({ page }) => {
  let restored = false;
  await page.route('**/api/system/sysinfo*', async route => {
    const body = await (await route.fetch()).json();
    const { data } = body;
    data.os = 'Android 14';
    data.os_id = 'android';
    if (!restored) {
      const restricted = { load_1: null, load_5: null, load_15: null,
        disk_read_bps: -1, disk_write_bps: null, net_tx_bps: null, net_rx_bps: null };
      Object.assign(data, restricted);
      for (const point of data.history?.resources ?? []) Object.assign(point, restricted);
    } else {
      data.net_rx_bps = 0;
    }
    await route.fulfill({ json: body });
  });
  await page.goto('/#/');
  const server = page.locator('[data-tour="dashboard-server"]');
  await expect(server).toContainText('Android 14');
  await expect(server.locator('dl')).toHaveCount(1);
  await expect(server.locator('dd')).toHaveCount(2);
  await expect(server).toContainText('数据所在分区');
  await expect(server).not.toContainText('此 Android 设备');
  await page.goto('/#/performance');
  const main = page.locator('main');
  await expect(main).toContainText('此 Android 设备');
  await expect(main.getByRole('img', { name: '硬盘占用' })).toBeVisible();
  await expect(main.getByRole('heading', { name: /平均负载|硬盘 I\/O|网络流量/ })).toHaveCount(0);
  await expect(main.locator('svg[role="img"][tabindex]')).toHaveCount(4);
  restored = true;
  await main.getByRole('button', { name: '刷新', exact: true }).click();
  await expect(main.getByRole('button', { name: '接收' })).toContainText('0 B/s');
  await expect(main).not.toContainText('此 Android 设备');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('about page reads release notes from the documentation static feed', async ({ page }) => {
  await page.route('https://docs.dice.zone/releases.json', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' }, json: { schema: 1, repository: 'DiceZone/Dice-Next', releases: [{
      tag_name: 'v3.0.0-beta.986', html_url: 'https://github.com/DiceZone/Dice-Next/releases/tag/v3.0.0-beta.986',
      published_at: '2026-11-23T06:00:00Z', body: '## 问题修复\n- 内置登录通知帐号可选',
    }] },
  }));
  await page.goto('/#/about');
  await expect(page.getByText('问题修复\n- 内置登录通知帐号可选', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'v3.0.0-beta.986', exact: true })).toBeVisible();
});

test('panel logout is reachable from desktop header and mobile more menu', async ({ page }, info) => {
  let logouts = 0;
  await page.route('**/api/auth/status', route => route.fulfill({ json: { code: 0, data: { required: true, authed: true } } }));
  await page.route('**/api/auth/logout', route => {
    expect(route.request().method()).toBe('POST');
    logouts++;
    return route.fulfill({ json: { code: 0 } });
  });
  await page.goto('/#/');
  if (info.project.name === 'mobile') {
    await page.getByTestId('header-more').click();
    await page.getByRole('menuitem', { name: '退出登录', exact: true }).click();
  } else {
    await page.locator('header').getByRole('button', { name: '退出登录', exact: true }).click();
  }
  await expect(page.getByLabel('密码', { exact: true })).toBeVisible();
  await expect(page.locator('main')).toHaveCount(0);
  expect(logouts).toBe(1);
});

test('boxed formulas keep their border and color in reply previews and the playground', async ({ page }, info) => {
  const formula = String.raw`\boxed{\overset{\huge\mathsf{d100=\textcolor{red}{48}/44}}{\text{失败}}}`;
  const rendered = '$' + formula + '$';
  const fallback = 'D100=48/44 失败';
  await page.route('**/api/commands?*', route => route.fulfill({ json: { code: 0, data: [{
    cmd: 'sc', title: '理智检定', category: '掷骰', sources: ['core'], example: '.sc 1/1d6', desc: '理智检定',
    replies: [{ key: 'card.sc.result', default: '[[math:' + formula + '|' + fallback + ']]', override: null,
      format: 'markdown', defaultFormat: 'markdown', vars: [] }],
  }] } }));
  await page.route('**/api/templates/markdown-source', route => route.fulfill({ json: { code: 0, data: { value: '[[math:' + formula + '|' + fallback + ']]' } } }));
  await page.route('**/api/templates/preview', route => {
    const plain = route.request().postDataJSON().forcePlain;
    return route.fulfill({ json: { code: 0, data: { templateVersion: 1,
      simulation: { version: 1, seed: 1, command: '.sc 1/1d6', family: 'coc', grade: 'failure', args: {}, unresolved: [], issues: [] },
      preview: { text: plain ? fallback : rendered, plain: fallback, markdown: !plain, payload: null, actions: [] },
    } } });
  });
  const assertBox = async scope => {
    const box = scope.locator('[data-math-preview] .katex-html .fbox').first();
    await expect(box).toBeVisible();
    await expect.poll(() => box.evaluate(el => parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThan(0);
    await expect.poll(() => box.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(50);
    await expect(scope.locator('.katex-html [style*="color:red"]').first()).toHaveCSS('color', 'rgb(255, 0, 0)');
    expect(await scope.locator('[data-math-preview]').first().evaluate(el => el.clientWidth <= el.parentElement.clientWidth + 1)).toBe(true);
  };
  await page.goto('/#/commands');
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  const dialog = page.getByRole('dialog').first();
  if (info.project.name === 'mobile') await dialog.getByRole('tab', { name: '预期回复示例', exact: true }).click();
  await assertBox(dialog);
  await page.screenshot({ path: info.outputPath('boxed-formula-preview.png'), fullPage: true });
  await dialog.getByRole('switch', { name: '模拟 .bot text plain' }).click();
  await expect(dialog.locator('[data-preview-message]')).toHaveText(fallback);
  await expect(dialog.locator('[data-math-preview]')).toHaveCount(0);

  await page.route('**/api/test/message', route => route.fulfill({ json: { reply: rendered, markdown: true } }));
  await page.goto('/#/playground');
  const input = page.locator('[data-tour="playground-composer"] input');
  await input.fill('.sc 1/1d6'); await input.press('Enter');
  await assertBox(page);
  await page.screenshot({ path: info.outputPath('boxed-formula-playground.png'), fullPage: true });
});

test('reason reply editor previews the inherited custom roll and can override it independently', async ({ page }) => {
  const previews = [];
  await page.route('**/api/commands?*', route => route.fulfill({ json: { code: 0, data: [{ cmd: 'r', title: '掷骰', category: '掷骰', sources: ['core'], example: '.r', desc: '掷骰', replies: [
    { key: 'dice.roll.result', default: 'DEFAULT {res}', override: '我的回复 {res}', format: 'plain', defaultFormat: 'plain', vars: [{ name: 'res', desc: '结果' }] },
    { key: 'dice.roll.result_reason', default: 'DEFAULT REASON {reason} {res}', override: null, format: 'plain', defaultFormat: 'plain', vars: [{ name: 'res', desc: '结果' }, { name: 'reason', desc: '理由' }] },
  ] }] } }));
  await page.route('**/api/templates/preview', route => { previews.push(route.request().postDataJSON()); return route.fulfill({ json: { code: 0, data: { templateVersion: 1, simulation: { version: 1, seed: 1, command: '.r d100 理由', family: '', grade: '', args: {}, facts: {}, unresolved: [], issues: [] }, preview: { text: '我的回复 D100=55', plain: '我的回复 D100=55', markdown: false, payload: null, actions: [] } } } }); });
  await page.route('**/api/templates/markdown-source', route => route.fulfill({ json: { code: 0, data: { value: '我的回复 {res}' } } }));
  await page.goto('/#/commands');
  await page.getByRole('button', { name: '编辑 (2)', exact: true }).click();
  await page.getByRole('button', { name: '编辑', exact: true }).nth(1).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('switch', { name: '单独设置此回复', exact: true })).not.toBeChecked();
  await expect(dialog.getByText(/当前继承：.*普通掷骰/)).toBeVisible();
  await expect.poll(() => previews.at(-1)?.variants?.[0]?.text).toBe('我的回复 {res}');
  await dialog.getByRole('switch', { name: '单独设置此回复', exact: true }).click();
  await expect(dialog.getByLabel('回复 1', { exact: true })).toHaveValue('我的回复 {res}');
  const field = dialog.getByLabel('回复 1', { exact: true });
  await field.evaluate(el => { el.focus(); el.setSelectionRange(0, 4); });
  await dialog.getByRole('button', { name: '插入变量', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: '插入变量', exact: true });
  await picker.getByRole('searchbox').fill('理由');
  await picker.getByRole('button', { name: /\{reason\}/ }).click();
  await expect(field).toHaveValue('{reason} {res}');
  await expect(field).toBeFocused();
});

test('expression engine priority follows drag and arrow order after saving and reloading', async ({ page }, info) => {
  let order = ['dicenext', 'onedice', 'dicescript'];
  await page.route('**/api/system/expression-engine*', async route => {
    if (route.request().method() === 'PUT') order = route.request().postDataJSON().values.expression_order;
    await route.fulfill({ json: { code: 0, data: { mode: 'custom', order, engines: order.map(id => ({ id, available: true })), overrides: {}, sources: {} } } });
  });
  await page.goto('/#/settings?focus=settings-expression');
  const list = page.getByTestId('expression-engine-order');
  const ids = () => list.locator('[data-engine-id]').evaluateAll(rows => rows.map(row => row.dataset.engineId));
  await expect(list.locator('[data-engine-id]')).toHaveCount(3);
  const one = list.locator('[data-engine-id="onedice"]');
  await one.getByRole('button', { name: '提高优先级', exact: true }).click();
  await expect.poll(ids).toEqual(['onedice', 'dicenext', 'dicescript']);
  const handle = one.getByRole('button', { name: /^拖动排序:/ });
  await handle.focus(); await page.keyboard.press('ArrowDown');
  await expect.poll(ids).toEqual(['dicenext', 'onedice', 'dicescript']);
  await list.scrollIntoViewIfNeeded();
  // Exercise actual pointer drag, including the narrow mobile layout.
  await expect(handle).toBeVisible();
  const from = await handle.boundingBox();
  const to = await list.locator('[data-engine-id="dicenext"]').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y + 5, { steps: 18 });
  await page.mouse.up();
  await expect.poll(ids).toEqual(['onedice', 'dicenext', 'dicescript']);
  await page.locator('[data-setting-anchor="settings-expression"]').getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => order).toEqual(['onedice', 'dicenext', 'dicescript']);
  await page.reload();
  await expect.poll(ids).toEqual(order);
  expect(await list.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('engine-order.png'), fullPage: true });
});

test('official materials show thumbnails on entry and upload, paginate and delete per account', async ({ page }, info) => {
  const calls = [], imageRequests = [];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZkAAAAASUVORK5CYII=', 'base64');
  await page.route('https://assets.example.test/**', route => { imageRequests.push(route.request().url()); return route.fulfill({ contentType: 'image/png', body: png }); });
  await page.route('**/api/adapters/*/qq-official-actions', async route => {
    const posted = route.request().postDataJSON(); calls.push(posted);
    const data = posted.action === 'qq_material_list' ? { images: [{ image_id: 'image-1', file_name: 'image.png', url: 'qqbot-media://image/v1/token', preview_url: 'https://assets.example.test/preview.png', expires_at: 1900000000 }], next_cursor: posted.params.cursor ? '' : 'page2', total: 2 }
      : posted.action === 'qq_material_upload' ? { image_id: 'new', url: 'qqbot-media://image/v1/new' } : {};
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/#/files?tab=official');
  const materials = page.locator('[data-setting-anchor="qq-materials"]');
  await expect(materials.getByText('image.png', { exact: true })).toBeVisible();
  await expect.poll(() => imageRequests.length).toBeGreaterThan(0);
  await expect(materials.getByRole("img", { name: "image.png" })).toBeVisible();
  await materials.getByRole('button', { name: '预览图片', exact: true }).click();
  await expect(page.getByRole('dialog').locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await materials.getByRole('button', { name: '下一页', exact: true }).click();
  await expect(materials.getByRole('button', { name: '下一页', exact: true })).toBeDisabled();
  expect(calls.some(call => call.params.cursor === 'page2')).toBe(true);
  await materials.getByLabel('上传图片素材', { exact: true }).setInputFiles({ name: 'upload.png', mimeType: 'image/png', buffer: png });
  await materials.locator('button').filter({ hasText: /^上传图片素材$/ }).click();
  await expect(materials.getByRole('status')).toContainText('图片上传成功');
  expect(calls.find(call => call.action === 'qq_material_upload').params.base64).toBe(png.toString('base64'));
  await materials.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '确定', exact: true }).click();
  await expect.poll(() => calls.filter(call => call.action === 'qq_material_delete').length).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('qq-materials.png'), fullPage: true });
});

test('official picture composer validates inputs and sends the selected native card payload', async ({ page }, info) => {
  const calls = [];
  await page.route('**/api/adapters/*/qq-official-actions', async route => { calls.push(route.request().postDataJSON()); await route.fulfill({ json: { code: 0, data: { id: 'sent' } } }); });
  await page.goto('/#/qq-official?focus=qq-messages');
  const composer = page.locator('[data-setting-anchor="qq-messages"]');
  await composer.getByLabel('卡片标题（1–50 字）').fill('调查员日报');
  await composer.getByLabel('卡片描述（1–200 字）').fill('本周团务');
  await composer.getByLabel('跳转链接（HTTPS）').fill('http://example.test/news');
  await composer.getByLabel('卡片封面图片链接（HTTPS）').fill('https://example.test/image.png');
  await composer.getByLabel('接收群或用户的 OpenID').fill('group-openid');
  await expect(composer.getByRole('button', { name: '发送', exact: true })).toBeDisabled();
  await composer.getByLabel('跳转链接（HTTPS）').fill('https://example.test/news');
  await composer.getByRole('button', { name: '发送', exact: true }).click();
  expect(calls.filter(call => call.action === 'qq_send_message')).toHaveLength(0);
  await page.getByRole('dialog').getByRole('button', { name: '确定', exact: true }).click();
  await expect(composer.getByRole('status')).toHaveText('平台已接受发送请求。');
  expect(calls.find(call => call.action === 'qq_send_message')).toMatchObject({ action: 'qq_send_message', params: { groupId: 'group-openid', body: { msg_type: 8, card: { type: 'tuwen', content: { title: '调查员日报', description: '本周团务', url: 'https://example.test/news', pic_url: 'https://example.test/image.png' } } } } });
  await composer.getByRole('combobox', { name: '类型', exact: true }).click();
  await page.getByRole('option', { name: 'Markdown', exact: true }).click();
  await composer.getByRole('button', { name: '插入 @全体成员', exact: true }).click();
  await expect(composer.getByLabel('Markdown', { exact: true })).toHaveValue('<qqbot-at-everyone />');
  const select = async (name, option) => {
    await composer.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const prompts = composer.locator('#qq-suggestions');
  await expect(prompts).toHaveCount(0);
  await select('类型', '纯文本');
  await expect(composer.getByRole('button', { name: '插入 @全体成员', exact: true })).toHaveCount(0);
  await expect(prompts).toHaveCount(0);
  await select('类型', 'Markdown');
  await select('生效场景', '单聊');
  await composer.getByLabel('接收群或用户的 OpenID').fill('user-openid');
  await prompts.fill('1\n2\n3\n4');
  const send = composer.getByRole('button', { name: '发送', exact: true });
  await expect(send).toBeDisabled();
  await prompts.fill('投'.repeat(21));
  await expect(send).toBeDisabled();
  await prompts.fill(' .r \n\n.help');
  await composer.getByLabel('Markdown', { exact: true }).fill('**骰点**');
  await expect(composer.locator('pre')).toContainText('suggest_prompt');
  await select('类型', '图文卡片');
  await expect(prompts).toHaveCount(0);
  await expect(composer.locator('pre')).not.toContainText('suggest_prompt');
  await select('类型', '纯文本');
  await composer.locator('#qq-message-text').fill('骰点');
  await send.click();
  await page.getByRole('dialog').getByRole('button', { name: '确定', exact: true }).click();
  await expect.poll(() => calls.filter(call => call.action === 'qq_send_message').length).toBe(2);
  const last = calls.filter(call => call.action === 'qq_send_message').at(-1);
  expect(last.params).toEqual({ userOpenId: 'user-openid', body: { msg_seq: 2, msg_type: 0, content: '骰点', suggest_prompt: [{ text: '.r' }, { text: '.help' }] } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('qq-message-composer.png'), fullPage: true });
});

test('formula picker inserts editable TeX and fallback without consuming ordinary braces', async ({ page }, info) => {
  await page.route('**/api/commands?*', route => route.fulfill({ json: { code: 0, data: [{
    cmd: 'sc', title: '理智检定', category: '掷骰', sources: ['core'], example: '.sc 1/1d6', desc: '理智检定', replies: [{
      key: 'card.sc.result', default: '{nick}', override: null, format: 'markdown', defaultFormat: 'markdown',
      vars: ['res', 'san', 'grade', 'loss', 'final'].map(name => ({ name, desc: name })),
    }],
  }] } }));
  await page.goto('/#/commands');
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  const parent = page.getByRole('dialog').first();
  if (info.project.name === 'mobile') await parent.getByRole('tab', { name: '编辑', exact: true }).click();
  await parent.getByRole('button', { name: '添加公式', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '公式预设', exact: true });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('button', { name: '边框理智检定', exact: true })).toBeEnabled();
  expect(await picker.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await picker.getByRole('button', { name: '边框理智检定', exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(parent.getByLabel('TeX 公式 1', { exact: true })).toHaveValue(/\\boxed.*\{\{res\}\}/);
  await expect(parent.getByLabel('普通文本替代文字 1', { exact: true })).toHaveValue('D100={res}/{san} {grade}');
});

for (const [cmd, key, title, vars, fallback] of [
  ['r', 'dice.roll.result', '方框普通掷骰', ['res'], '{res}'],
  ['ra', 'dice.check.result', '方框技能检定', ['attr', 'roll', 'rate', 'level'], '{attr} {roll}/{rate} {level}'],
]) {
  test('roll editor inserts table and preset: ' + title, async ({ page }, info) => {
    await page.route('**/api/commands?*', route => route.fulfill({ json: { code: 0, data: [{
      cmd, title, category: '掷骰', sources: ['core'], example: '.' + cmd, desc: title, replies: [{
        key, default: '{nick}', override: null, format: 'markdown', defaultFormat: 'markdown',
        vars: vars.map(name => ({ name, desc: name })),
      }],
    }] } }));
    await page.goto('/#/commands');
    await page.getByRole('button', { name: '编辑', exact: true }).first().click();
    const editor = page.getByRole('dialog').first();
    if (info.project.name === 'mobile') await editor.getByRole('tab', { name: '编辑', exact: true }).click();
    await editor.getByRole('button', { name: '插入表格', exact: true }).click();
    await expect(editor.locator('textarea').first()).toHaveValue(/\| 列 1 \| 列 2 \|/);
    await editor.getByRole('button', { name: '添加公式', exact: true }).click();
    const picker = page.getByRole('dialog', { name: '公式预设', exact: true });
    await expect(picker.getByRole('button', { name: '边框理智检定', exact: true })).toBeDisabled();
    await picker.getByRole('button', { name: title, exact: true }).click();
    await expect(editor.getByLabel('普通文本替代文字 1', { exact: true })).toHaveValue(fallback);
  });
}

test('visual templates keep edited buttons and formulas after saving and reopening', async ({ page }, info) => {
  test.skip(!process.env.DICENEXT_UI_PREVIEW_RENDERER, 'Production template renderer required');
  const preset = '**{nick}** 掷骰\n> `{res}`\n[[action:再掷一次|.r]]';
  let saved = null;
  let previewRequests = 0;
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/templates/preview') previewRequests++; });
  await page.route('**/api/commands?*', route => route.fulfill({ json: { code: 0, data: [{
    cmd: 'r', title: '掷骰', category: '掷骰', sources: ['core'], example: '.r', desc: '掷骰', replies: [{
      key: 'dice.roll.result', default: preset, override: saved?.value ?? null, format: saved?.format ?? 'markdown', defaultFormat: 'markdown',
      vars: [{ name: 'res', desc: '结果' }], presetStyle: 'visual',
      presets: { visual: { value: preset, format: 'markdown' }, standard: { value: '{nick} {res}', format: 'plain' }, traditional: { value: '{nick} {res}', format: 'plain' } },
    }],
  }] } }));
  await page.route('**/api/templates', async route => {
    saved = route.request().postDataJSON();
    await route.fulfill({ json: { code: 0, data: null } });
  });
  await page.goto('/#/commands');
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  let dialog = page.getByRole('dialog');
  // Narrow screens show one pane at a time; wide screens show editor and preview together.
  const narrow = (page.viewportSize()?.width ?? 1440) < 1024;
  const pane = async name => { if (narrow) await dialog.getByRole('tab', { name, exact: true }).click(); };
  await expect(dialog.getByLabel('按钮文字 1')).toHaveValue('再掷一次');
  await expect(dialog.getByTestId('markdown-toolbar')).toBeVisible();
  await dialog.getByRole('button', { name: '载入预设', exact: true }).click();
  await page.getByRole('menuitem', { name: '标准文案', exact: true }).click();
  await page.getByRole('dialog', { name: '载入预设', exact: true }).getByRole('button', { name: '确定', exact: true }).click();
  await expect(dialog.getByLabel('回复 1', { exact: true })).toHaveValue('{nick} {res}');
  await expect(dialog.getByLabel('按钮文字 1')).toHaveCount(0);
  await dialog.getByRole('button', { name: '载入预设', exact: true }).click();
  await page.getByRole('menuitem', { name: '高级视觉文案', exact: true }).click();
  await page.getByRole('dialog', { name: '载入预设', exact: true }).getByRole('button', { name: '确定', exact: true }).click();
  await expect(dialog.getByLabel('按钮文字 1')).toHaveValue('再掷一次');
  await dialog.getByLabel('回复 1', { exact: true }).fill('我的结果：' + preset);
  // Toolbar: select a word and make it bold; the source keeps the Markdown.
  const reply = dialog.getByLabel('回复 1', { exact: true });
  await reply.evaluate(el => el.setSelectionRange(0, 4));
  await dialog.getByRole('button', { name: '粗体', exact: true }).click();
  await expect(reply).toHaveValue('**我的结果**：' + preset);
  await dialog.getByLabel('按钮文字 1').fill('继续掷骰');
  await dialog.getByLabel('填入的指令 1').fill('/r 2d6');
  await dialog.getByRole('button', { name: '添加公式', exact: true }).click();
  const formulaPicker = page.getByRole('dialog', { name: '公式预设', exact: true });
  await formulaPicker.getByRole('button', { name: '红色文字', exact: true }).click();
  await expect(formulaPicker).toHaveCount(0);
  await pane('预期回复示例');
  await expect(dialog.locator('[data-math-preview]')).toBeVisible();
  await expect(dialog.getByText('继续掷骰 · /r 2d6', { exact: true })).toBeVisible();
  // A settled editor must not repeatedly request previews without any edits.
  await page.waitForTimeout(500);
  const settledRequests = previewRequests;
  await page.waitForTimeout(1200);
  expect(previewRequests).toBe(settledRequests);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await pane('编辑');
  await dialog.getByLabel('TeX 公式 2').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('visual-template-editor.png'), fullPage: true });
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(saved.value).toContain('**我的结果**：');
  expect(saved.format).toBe('markdown');
  expect(saved.value).toContain('[[action:继续掷骰|/r 2d6]]');
  expect(saved.value).toContain('[[math:');
  await page.reload();
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('填入的指令 1')).toHaveValue('/r 2d6');
  await pane('预期回复示例');
  await expect(dialog.locator('[data-math-preview]')).toBeVisible();
});

test('a saved plain reply offers one-click Markdown and keeps its toolbar off until then', async ({ page }) => {
  let saved = null;
  await page.route('**/api/commands?*', route => route.fulfill({ json: { code: 0, data: [{
    cmd: 'r', title: '掷骰', category: '掷骰', sources: ['core'], example: '.r', desc: '掷骰', replies: [{
      key: 'dice.roll.result', default: '**{nick}** {res}', override: '{nick} 掷出 2*3 {res}', format: 'plain', defaultFormat: 'markdown',
      vars: [{ name: 'res', desc: '结果' }],
    }],
  }] } }));
  await page.route('**/api/templates/markdown-source', route => route.fulfill({ json: { code: 0, data: { value: '{nick} 掷出 2*3 {res}' } } }));
  // CI has no production renderer: a fixed preview keeps the editor saveable.
  await page.route('**/api/templates/preview', route => route.fulfill({ json: { code: 0, data: { templateVersion: 1,
    preview: { text: '测试玩家 掷出 2*3 D100=42', plain: '测试玩家 掷出 2*3 D100=42', markdown: true, payload: { msg_type: 2 }, actions: [] },
    markdown: '测试玩家 掷出 2*3 D100=42', onebot: '测试玩家 掷出 2*3 D100=42',
    simulation: { version: 1, seed: 1, command: '.r', family: '', grade: '', args: {}, facts: {}, unresolved: [], issues: [] } } } }));
  await page.route('**/api/templates', async route => { saved = route.request().postDataJSON(); await route.fulfill({ json: { code: 0, data: null } }); });
  await page.goto('/#/commands');
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('plain-format-notice')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '粗体', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: '转为 Markdown', exact: true }).click();
  await expect(dialog.getByTestId('plain-format-notice')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '粗体', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(saved).toMatchObject({ format: 'markdown', value: '{nick} 掷出 2*3 {res}' });
});

test('migrated plain replies convert to Markdown in one step after a dry run', async ({ page }) => {
  const calls = [];
  await page.route('**/api/templates/convert-markdown', async route => {
    const body = route.request().postDataJSON();
    calls.push(body);
    await route.fulfill({ json: { code: 0, data: body.dryRun ? { total: 3, escaped: 1, converted: 0 } : { total: 3, escaped: 1, converted: 3 } } });
  });
  await page.goto('/#/commands');
  await page.locator('[data-tour="commands-toolbar"]').getByRole('button', { name: '更多操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '全部转为 Markdown', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: '全部转为 Markdown', exact: true });
  await expect(confirm).toContainText('3 条纯文本文案');
  await expect(confirm).toContainText('其中 1 条');
  await confirm.getByRole('button', { name: '全部转为 Markdown', exact: true }).click();
  await expect(page.getByText('已将 3 条文案转为 Markdown').first()).toBeVisible();
  expect(calls.map(call => call.dryRun)).toEqual([true, false]);
  expect(calls[0]).toMatchObject({ personaId: 0, locale: 'zh-Hans' });
});

test('official webhook warns on local HTTP access without blocking the editor', async ({ page }) => {
  await page.goto('/#/adapters');
  const card = page.getByTestId('adapter-card').first();
  await card.getByRole('button', { name: '更多操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '编辑', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '高级选项', exact: true }).click();
  await dialog.locator('#qqReceiveMode').click();
  await page.getByRole('option', { name: 'Webhook', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('公网 IP');
  await expect(dialog.getByRole('alert')).toContainText('TLS');
  await expect(dialog.getByRole('alert')).toContainText('WebSocket');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.locator('#qqReceiveMode').click();
  await page.getByRole('option', { name: 'WebSocket', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('official SN presets and custom format persist with scoped overrides', async ({ page }) => {
  const global = { qq_sn_banner: 'small_red', qq_sn_template: '> {sn}', qq_sn_color: '#E5484D' };
  const scoped = {};
  const writes = [];
  await page.route('**/api/system/global**', async route => {
    const body = route.request().method() === 'PUT' ? route.request().postDataJSON() : null;
    const query = new URL(route.request().url()).searchParams;
    const scope = body?.scope || query.get('scope') || 'global';
    const target = body?.target || query.get('target') || '';
    const key = `${scope}:${target}`;
    const overrides = scope === 'global' ? global : (scoped[key] ??= {});
    if (body) {
      writes.push(body);
      Object.assign(overrides, body.values);
      for (const clear of body.clear || []) delete overrides[clear];
    }
    await route.fulfill({ json: { code: 0, data: {
      values: { message_format: 'standard', ...global, ...overrides },
      overrides: scope === 'global' ? {} : overrides,
    } } });
  });
  await page.goto('/#/settings?focus=settings-qq-sn');
  const card = page.locator('[data-setting-anchor="settings-qq-sn"]');
  await expect(card).toBeVisible();
  // Edit only after the page's scope requests settle: the card is re-keyed (and reloads its
  // values) when the page resolves its scope, and its fieldset stays disabled until loaded.
  const loaded = async () => {
    await page.waitForLoadState('networkidle');
    await expect(card.locator('fieldset').first()).toBeEnabled();
  };
  await loaded();
  const choose = async label => {
    await card.getByRole('combobox').click();
    await page.getByRole('option', { name: label, exact: true }).click();
  };
  await expect(card.getByRole('combobox')).toContainText('彩色文字');
  const picker = card.getByTestId('sn-color-picker');
  await picker.getByRole('button', { name: '#0090FF' }).click();
  await expect(card.getByTestId('sn-banner-preview').locator('p').first()).toHaveCSS('color', 'rgb(0, 144, 255)');
  await picker.getByRole('textbox', { name: '颜色值（#RRGGBB）' }).fill('#30a46c');
  await expect(card.getByTestId('sn-banner-preview').locator('p').first()).toHaveCSS('color', 'rgb(48, 164, 108)');
  // Chromium exposes EyeDropper, but headless has no screen to sample; the stub returns what it would.
  await page.addInitScript(() => { window.EyeDropper = class { open() { return Promise.resolve({ sRGBHex: '#6e56cf' }); } }; });
  await page.reload();
  await loaded();
  await picker.getByRole('button', { name: '取色器' }).click();
  await expect(picker.getByRole('textbox', { name: '颜色值（#RRGGBB）' })).toHaveValue('#6E56CF');
  await picker.getByRole('textbox', { name: '颜色值（#RRGGBB）' }).fill('#30a46c');
  await choose('引用');
  await expect(card.getByTestId('sn-color-picker')).toHaveCount(0);
  await expect(card.locator('blockquote')).toContainText('SAN50');
  await choose('自定义格式');
  const input = card.getByRole('textbox');
  await input.fill('**{sn}**');
  await expect(card.getByTestId('sn-banner-preview').locator('strong')).toContainText('SAN50');
  await choose('普通文字');
  await choose('自定义格式');
  await expect(input).toHaveValue('**{sn}**');
  expect(writes).toHaveLength(0);
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].values.qq_sn_color).toBe('#30A46C');
  await page.reload();
  await loaded();
  await expect(input).toHaveValue('**{sn}**');
  await input.fill('没有变量');
  await expect(card.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await card.getByRole('button', { name: '插入公式示例' }).click();
  await expect(card.getByRole('math')).toBeVisible();
  const scope = page.locator('[data-setting-anchor="settings-scope"]');
  await scope.getByRole('button', { name: '分适配器', exact: true }).click();
  await scope.getByRole('combobox').click();
  await page.getByRole('option', { name: /QQ 官方/ }).click();
  await choose('关闭状态行');
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toMatchObject({ scope: 'adapter', target: 'qq_official', values: { qq_sn_banner: 'off' } });
  await card.getByRole('button', { name: /恢复继承|恢复为继承|恢复上级/ }).click();
  await expect(card.getByRole('combobox')).toContainText('自定义格式');
  await expect(input).toHaveValue('**{sn}**');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('settings scope switches never duplicate reply or media cards', async ({ page }) => {
  const errors = [];
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()); });
  await page.goto('/#/settings?focus=settings-message-format');
  const scope = page.locator('[data-setting-anchor="settings-scope"]');
  const format = page.locator('[data-setting-anchor="settings-message-format"]');
  await expect(format).toBeVisible();
  for (let cycle = 0; cycle < 4; cycle++) {
    for (const name of ['分适配器', '分账号', '全局']) {
      await scope.getByRole('button', { name, exact: true }).click();
      await expect(scope.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(format).toHaveCount(1);
      await expect(page.locator('[data-setting-anchor="settings-bot-message"]')).toHaveCount(1);
    }
  }
  expect(errors.filter(text => /same key|Encountered two children/.test(text))).toEqual([]);
  await expect(format).toBeVisible();
});

test('server information loads visibly and keeps actual curve samples across navigation', async ({ page }) => {
  let release;
  const held = new Promise(done => { release = done; });
  let count = 0;
  const historyStart = Math.floor(Date.now() / 5000) * 5 - 3600;
  await page.route('**/api/system/sysinfo*', async route => {   // polls carry ?since=
    const response = await route.fetch();
    const body = await response.json();
    body.data.cpu_load = 20 + (++count);
    body.data.history = { interval: 5, window: 3600, samples: Array.from({ length: 720 }, (_, i) =>
      [historyStart + (i + count) * 5, (i % 30) * 3, 30 + i % 10]) };
    if (count === 1) await held;
    await route.fulfill({ json: body });
  });
  await page.goto('/#/');
  const server = page.locator('[data-tour="dashboard-server"]');
  await expect(server.getByRole('status')).toBeVisible();
  release();
  const curve = server.locator('svg[viewBox="0 0 100 20"] polyline').first();
  await expect.poll(async () => (await curve.getAttribute('points'))?.split(' ').length).toBe(120);
  await expect(server.locator('[title="最近 10 分钟的 CPU 与内存使用率，每 5 秒更新。"]')).toHaveCount(2);
  const oldPoints = await curve.getAttribute('points');
  await page.evaluate(() => { location.hash = '/settings'; });
  await expect(page.locator('[data-setting-anchor="settings-scope"]')).toBeVisible();
  await page.evaluate(() => { location.hash = '/'; });
  await expect(curve).toBeVisible();
  expect((await curve.getAttribute('points')).split(' ').length).toBeGreaterThanOrEqual(oldPoints.split(' ').length);
  await expect(server.getByRole('status')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('random source selection saves explicitly and survives a page reload', async ({ page }) => {
  let source = 'system', saves = 0;
  await page.route('**/api/system/random-source', async route => {
    if (route.request().method() === 'PUT') { source = route.request().postDataJSON().source; saves++; }
    await route.fulfill({ json: { code: 0, data: { source, active: source, fallbacks: 0, hardware_available: false } } });
  });
  // The retired /dice-rules URL redirects to the card's new home in basic settings.
  await page.goto('/#/dice-rules?focus=dice-random-source');
  await expect(page).toHaveURL(/#\/settings\?focus=dice-random-source/);
  const card = page.locator('[data-setting-anchor="dice-random-source"]');
  await expect(card.getByRole('combobox')).toContainText('操作系统安全随机');
  await card.getByRole('combobox').click();
  await page.getByRole('option', { name: 'OpenSSL 安全随机', exact: true }).click();
  expect(saves).toBe(0);
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => saves).toBe(1);
  await page.reload();
  await expect(card.getByRole('combobox')).toContainText('OpenSSL');
  await card.getByRole('combobox').click();
  await expect(page.getByRole('option', { name: /CPU 硬件熵源/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('mobile top bar keeps theme, languages and page tour in the more menu', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/#/');
  await page.getByTestId('header-more').click();
  const wasDark = await page.locator('html').evaluate(el => el.classList.contains('dark'));
  for (let i = 0; i < 3; i++) {
    if (i > 0) await page.getByTestId('header-more').click();
    await page.getByTestId('header-theme-menu').click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    const nowDark = await page.locator('html').evaluate(el => el.classList.contains('dark'));
    if (nowDark !== wasDark) break;
  }
  await expect.poll(() => page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(!wasDark);
  await page.getByTestId('header-more').click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('dice-lang'))).toBe('en');
  await page.getByTestId('header-more').click();
  await expect(page.getByRole('menuitemradio', { name: 'English', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('menuitem', { name: 'Replay this page tour' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('wordmark matches V1 at 18px with only a purple exclamation mark', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/');
  await page.locator('aside').getByRole('button', { name: '展开或收起导航菜单' }).click();
  const brand = page.locator('aside .v2-wordmark');
  await expect(brand).toBeVisible();
  await expect(brand).toHaveRole('img');
  await expect(brand).toHaveAccessibleName('Dice!Next');
  await expect(brand).toHaveText('Dice!Next');
  expect(await brand.evaluate(async el => {
    const faces = await document.fonts.load('700 18px Inter', 'Dice!Next');
    const style = getComputedStyle(el);
    return { loaded: faces.length > 0, family: style.fontFamily.split(',')[0].replaceAll('"', '').trim(), size: style.fontSize, weight: style.fontWeight, style: style.fontStyle, spacing: style.letterSpacing, lineHeight: style.lineHeight };
  })).toEqual({ loaded: true, family: 'Inter', size: '18px', weight: '700', style: 'normal', spacing: '-0.45px', lineHeight: '28px' });
  expect(await brand.evaluate(el => {
    const style = getComputedStyle(el), punctuation = getComputedStyle(el.querySelector('span'));
    return { foreground: style.color === getComputedStyle(document.body).color, accented: punctuation.color !== style.color };
  })).toEqual({ foreground: true, accented: true });
  // The sidebar expands with a width transition; validate its settled layout.
  await expect.poll(() => brand.evaluate(el => {
    const box = el.getBoundingClientRect(), parent = el.parentElement.getBoundingClientRect();
    return getComputedStyle(el).transform === 'none' && box.left >= parent.left && box.right <= parent.right;
  })).toBe(true);
});

test('adapter list has one add action in the empty state or page header', async ({ page }) => {
  const list = page.locator('[data-tour="adapters-list"]');
  const add = page.getByRole('button', { name: '添加连接', exact: true });
  await page.goto('/#/adapters');
  await expect(page.getByTestId('adapter-card').first()).toBeVisible();
  await expect(add).toHaveCount(1);
  await expect(list.getByRole('button', { name: '添加连接', exact: true })).toHaveCount(0);

  await page.route('**/api/adapters', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.reload();
  await expect(list.getByRole('button', { name: '添加连接', exact: true })).toBeVisible();
  await expect(add).toHaveCount(1);
  await add.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('adapter creation accepts an omitted name and cards respect the account name fallback', async ({ page }) => {
  const adapters = [];
  let submitted;
  await page.route('**/api/adapters', route => {
    if (route.request().method() === 'POST') {
      submitted = route.request().postDataJSON();
      const adapter = { ...submitted, id: '7', status: 'connected', loginId: '123456', loginName: '账号昵称' };
      adapters.push(adapter, { ...adapter, id: '8', loginName: '' }, { ...adapter, id: '9', name: '自定义名称' });
      return route.fulfill({ json: { code: 0, data: adapter } });
    }
    return route.fulfill({ json: { code: 0, data: adapters } });
  });
  await page.goto('/#/adapters');
  await page.getByRole('button', { name: '添加连接', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#type').click();
  await page.getByRole('option', { name: /Discord/ }).click();
  await dialog.locator('#botToken').fill('test-token');
  await dialog.getByRole('button', { name: '添加连接', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(submitted).toMatchObject({ type: 'discord', name: '' });
  await page.reload();
  for (const [id, title] of [['7', '账号昵称'], ['8', '123456'], ['9', '自定义名称']]) {
    await expect(page.locator(`[data-adapter-id="${id}"] h3`)).toHaveText(title);
  }
});

test('adapter cards flow into multiple columns while preserving details and edit actions', async ({ page }) => {
  for (const [width, columns] of [[1600, 3], [1100, 2], [390, 1]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/adapters');
    const cards = page.getByTestId('adapter-card');
    await expect(cards).toHaveCount(3);
    expect(await cards.evaluateAll(els => {
      const boxes = els.map(el => el.getBoundingClientRect());
      return boxes.filter(box => Math.abs(box.top - boxes[0].top) < 1).length;
    })).toBe(columns);
    expect(await cards.evaluateAll(els => els.every(el => {
      const card = el.getBoundingClientRect();
      return [...el.querySelectorAll('button')].every(button => {
        const box = button.getBoundingClientRect();
        return box.left >= card.left && box.right <= card.right && box.bottom <= card.bottom;
      });
    }))).toBe(true);
    await cards.first().getByRole('button', { name: '详情', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('preview');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await cards.first().getByRole('button', { name: '更多操作', exact: true }).click();
    await page.getByRole('menuitem', { name: '编辑', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('first mobile visit never opens navigation over onboarding or persists mobile state', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => localStorage.setItem('dice-lang', 'zh-Hans'));
    await page.goto('/#/notice-settings');
    await page.getByRole('button', { name: /我用过 DiceNext/ }).click();
    await expect(page.locator('.v2-mobile-menu')).toHaveCount(0);
    await page.locator('#mobile-navigation-trigger').click();
    await expect(page.locator('.v2-mobile-menu')).toBeVisible();
    await page.reload();
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('.v2-mobile-menu')).toHaveCount(0);
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(page.locator('aside')).toContainText('Dice!Next');
  } finally { await context.close(); }
});

test('about groups project details and updates into responsive columns', async ({ page }, info) => {
  await page.goto('/#/about');
  const cards = page.locator('main .v2-card');
  await expect(cards.locator('.v2-card-header > h3, .v2-card-header > div > h3')).toHaveText([
    '项目介绍', '版本信息', '技术栈', '测试人员致谢', /检测与自动更新/, '更新日志',
  ]);
  for (const name of ['MaiBot', 'CatOfficial']) {
    await expect(cards.first().getByRole('link', { name, exact: true })).toBeVisible();
  }
  const [intro, testers, update, changelog] = await Promise.all([0, 3, 4, 5].map(i => cards.nth(i).boundingBox()));
  if (info.project.name === 'mobile') {
    expect(update.y).toBeGreaterThan(testers.y + testers.height);
    expect(update.x).toBe(intro.x);
  } else {
    expect(update.x).toBeGreaterThan(intro.x + intro.width);
    expect(update.y).toBe(intro.y);
  }
  expect(changelog.x).toBe(update.x);
  expect(changelog.y).toBeGreaterThan(update.y + update.height);
});

test('settings pages use the full modern workspace width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of ['/settings', '/cloud-services', '/notice-settings', '/webui-settings', '/schedules', '/backup', '/about']) {
    await page.goto('/#' + route);
    await expect(page.locator('main h1')).toBeVisible();
    expect(await page.locator('.v2-workspace').evaluate(el =>
      Math.abs(el.getBoundingClientRect().width - el.firstElementChild.getBoundingClientRect().width))).toBeLessThan(2);
  }
});

test('global search opens hardware details and the live dashboard readings', async ({ page }) => {
  await page.goto('/#/');
  const search = async (query, label) => {
    await page.getByRole('button', { name: '打开全局搜索' }).click();
    await page.getByRole('dialog').locator('input').fill(query);
    await page.getByRole('option').filter({ hasText: label }).first().click();
  };
  await search('硬件信息', '硬件信息');
  await expect(page.getByRole('heading', { level: 1, name: '硬件信息' })).toBeVisible();
  await page.reload();
  await expect(page.locator('main')).toContainText('Virtual CPU');
  await search('虚拟内存', '服务器信息');
  await expect(page.locator('[data-setting-anchor="dashboard-resources"]')).toBeVisible();
});

test('dashboard keeps three two-line readings together above the data volume', async ({ page }) => {
  await page.goto('/#/');
  const strip = page.locator('[data-setting-anchor="dashboard-resources"]');
  await expect(strip.locator('dl')).toHaveCount(3);
  await expect(strip.locator('dd')).toHaveCount(6);
  expect(await strip.evaluate(el => {
    const rows = [...el.querySelectorAll('dl')].map(group => group.getBoundingClientRect());
    const volume = el.parentElement.querySelector('[data-disk-path]').getBoundingClientRect();
    return rows.every((row, i) => row.top === rows[0].top && row.bottom < volume.top &&
      (!i || row.left > rows[i - 1].right)) && el.scrollWidth <= el.clientWidth + 1;
  })).toBe(true);
});

test('dashboard keeps separate metrics and server/actions left of internally scrolling logs', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/#/');
  await page.evaluate(() => localStorage.setItem('dice-next:dashboard-shortcuts', JSON.stringify(['/playground', '/replies', '/settings', '/help', '/decks', '/groups'])));
  await page.reload();
  await expect(page.locator('[data-tour="dashboard-server"] img')).toBeVisible();
  await expect(page.locator('[data-tour="dashboard-summary"] .v2-metric')).toHaveCount(6);
  await expect(page.getByTestId('dashboard-shortcuts').getByRole('button')).toHaveCount(6);
  expect(await page.locator('main').evaluate(main => {
    const server = main.querySelector('[data-tour="dashboard-server"]').getBoundingClientRect();
    const actions = main.querySelector('[data-setting-anchor="dashboard-shortcuts"]').getBoundingClientRect();
    const logs = main.querySelector('[data-tour="dashboard-logs"]').getBoundingClientRect();
    return server.right < logs.left && actions.top > server.bottom && main.scrollHeight <= main.clientHeight + 2;
  })).toBe(true);
});

test('mobile menu is a fixed-width drawer, two-column and keyboard accessible with enter/exit animation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/settings');
  const trigger = page.locator('#mobile-navigation-trigger');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger.locator('svg.lucide-chevron-right')).toBeVisible();
  await page.locator('#mobile-navigation-trigger').click();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => menu.evaluate(el => {
    const box = el.getBoundingClientRect();
    return { width: Math.round(box.width), x: Math.round(box.x) };
  })).toEqual({ width: 320, x: 0 });
  await expect(menu.getByRole('button', { name: '基础设置', exact: true })).toHaveAttribute('aria-current', 'page');
  expect(await menu.locator('section').first().locator('button').evaluateAll(buttons => {
    const a = buttons[0].getBoundingClientRect(), b = buttons[1].getBoundingClientRect();
    return a.top === b.top && a.right < b.left;
  })).toBe(true);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#mobile-navigation-trigger')).toBeFocused();
  await page.locator('#mobile-navigation-trigger').click();
  await expect(menu).toBeVisible();
  await page.getByTestId('mobile-nav-dismiss').click();
  await expect(menu).toHaveCount(0);
  await page.mouse.move(72, 420);
  await page.mouse.down();
  await page.mouse.move(280, 420, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(() => page.getByRole('dialog').evaluate(el => {
    const box = el.getBoundingClientRect();
    return { width: Math.round(box.width), x: Math.round(box.x) };
  })).toEqual({ width: 320, x: 0 });
  await page.mouse.move(240, 520);
  await page.mouse.down();
  await page.mouse.move(20, 520, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 844 });
  await page.locator('#mobile-navigation-trigger').click();
  await expect.poll(() => page.getByRole('dialog').evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(320);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#mobile-navigation-trigger').click();
  await page.getByRole('dialog').getByRole('button', { name: '通知设置', exact: true }).click();
  await expect(page).toHaveURL(/#\/notice-settings$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('dialog enters from above without moving horizontally; reduced motion is honored', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: '自定义常用操作', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => {
    const animation = el.getAnimations().find(value => value.effect instanceof KeyframeEffect);
    return { name: getComputedStyle(el).animationName,
      horizontalShift: animation?.effect.getKeyframes().some(frame => /translateX|translate\(/.test(frame.transform || '')) ?? false };
  })).toEqual({ name: 'v2-dialog-enter', horizontalShift: false });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '自定义常用操作', exact: true }).click();
  expect(await page.getByRole('dialog').evaluate(el => parseFloat(getComputedStyle(el).animationDuration))).toBeLessThan(0.001);
});

test('cleanup settings separate retention from platform actions and persist group inactivity', async ({ page }) => {
  let settings = { days: 0, groupDays: 0, userRecordDays: 0, groupRecordDays: 0, groupLimit: 20, maxGroupSize: 0 }, saves = 0;
  await page.route('**/api/system/friend-clean', async route => {
    if (route.request().method() === 'PUT') { settings = route.request().postDataJSON(); saves++; }
    await route.fulfill({ json: { code: 0, data: settings } });
  });
  await page.goto('/#/settings?tab=advanced&focus=settings-friend-clean');
  const card = page.locator('[data-setting-anchor="settings-friend-clean"]');
  await expect(card.getByText('自动清理本地记录', { exact: true })).toBeVisible();
  await expect(card.getByText('自动删除好友与退出群聊', { exact: true })).toBeVisible();
  await card.locator('#cleanup-groupDays').fill('45');
  await card.locator('#cleanup-userRecordDays').fill('180');
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => saves).toBe(1);
  await page.reload();
  await expect(card.locator('#cleanup-groupDays')).toHaveValue('45');
  await expect(card.locator('#cleanup-userRecordDays')).toHaveValue('180');
  await expect(card.locator('#cleanup-days')).toHaveValue('0');
});

test('custom reply inserts variables and images into the selected reply only', async ({ page }) => {
  await page.goto('/#/replies');
  await page.getByRole('button', { name: '添加回复', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').first().click();
  await page.getByRole('option', { name: '前缀匹配', exact: true }).click();
  await dialog.getByRole('button', { name: '添加随机回复', exact: true }).click();
  const editors = dialog.getByTestId('presentation-template-editor');
  for (const editor of await editors.all()) {
    const fieldTop = (await editor.locator('textarea').boundingBox()).y;
    let last = null;
    for (const name of ['插入图片', '插入变量', '添加按钮', '添加状态条']) {
      const bounds = await editor.getByRole('button', { name, exact: true }).boundingBox();
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(fieldTop);
      if (last) expect(bounds.y > last.y || bounds.x > last.x).toBe(true);
      last = bounds;
    }
  }
  const inputs = dialog.locator('textarea');
  await inputs.nth(0).fill('first');
  await inputs.nth(1).fill('aXb');
  await inputs.nth(1).evaluate(el => el.setSelectionRange(1, 2));
  await dialog.getByRole('button', { name: '插入变量', exact: true }).nth(1).click();
  const picker = page.getByRole('dialog', { name: '插入变量', exact: true });
  await picker.getByRole('button', { name: /^\{\$1\}\s/ }).click();
  await expect(inputs.nth(0)).toHaveValue('first');
  await expect(inputs.nth(1)).toHaveValue('a{$1}b');
  await expect(inputs.nth(1)).toBeFocused();
  await inputs.nth(1).evaluate(el => el.setSelectionRange(1, 5));
  await editors.nth(1).getByRole('button', { name: '插入图片', exact: true }).click();
  const images = page.getByRole('dialog', { name: '选择图片资源' });
  await images.getByRole('button', { name: '使用这张图片', exact: true }).first().click();
  await expect(inputs.nth(1)).toHaveValue(/^a\[img,file=data\/images\/reply\/[^\]]+\]b$/);
  await expect(inputs.nth(0)).toHaveValue('first');
});

test('dialog and editable inputs use a white light surface and retain a dark surface', async ({ page }, info) => {
  await page.goto('/#/replies');
  await page.getByRole('button', { name: '添加回复', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const input = dialog.locator('textarea').first();
  await expect(input).toBeEditable();
  const surfaces = await dialog.evaluate(el => [getComputedStyle(el).backgroundColor,
    getComputedStyle(el.querySelector('textarea')).backgroundColor]);
  if (info.project.name === 'dark') {
    expect(surfaces[0]).not.toBe('rgb(255, 255, 255)');
    expect(surfaces[1]).toBe(surfaces[0]);
  } else expect(surfaces).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
});
test.beforeEach(async ({ page }, info) => {
  await page.addInitScript((theme) => {
    localStorage.setItem('dice-lang', 'zh-Hans');
    localStorage.setItem('dice-next:tour-mode', 'veteran');
    localStorage.setItem('dice-app-store', JSON.stringify({ state: { sidebarCollapsed: true, theme }, version: 0 }));
  }, info.project.name === 'dark' ? 'dark' : 'light');
});
for (const route of manifest.filter((entry) => entry.path !== '/banlist')) {
  test(`page ${route.path} remains usable`, async ({ page }, info) => {
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/#' + route.path);
    if (route.path === '/playground') await expect(page.locator('[data-tour="playground-composer"]')).toBeVisible();
    else {
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('main h1').first()).not.toHaveText('');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await expect(page.locator('header [aria-label="V2 预览版"]')).toHaveCount(0);
    if (route.path === '/') {
      await expect(page.locator('[data-tour="dashboard-server"]')).not.toBeEmpty();
      await expect(page.locator('main').getByRole('button', { name: '平台连接', exact: true })).toHaveCount(0);
    }
    if (['/', '/statistics', '/notice-settings', '/replies'].includes(route.path))
      await page.screenshot({ path: `test-results/v2/${info.project.name}-${route.file}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}
test('statistics preserves all dates, online history and both active rankings', async ({ page, request }) => {
  const payload = await (await request.get('/api/statistics/overview?days=7&granularity=1h')).json();
  await page.goto('/#/statistics');
  const chart = page.getByTestId('v2-daily-trend');
  await expect(chart.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value')).toHaveCount(payload.data.daily_usage.length);
  expect(await chart.locator('.recharts-cartesian-axis-tick-value').evaluateAll((labels) => labels.every((label) => {
    const bounds = label.getBoundingClientRect(), svg = label.closest('svg').getBoundingClientRect();
    return bounds.left >= svg.left && bounds.right <= svg.right;
  }))).toBe(true);
  await expect(page.locator('[data-setting-anchor="statistics-online"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: /最常使用的玩家|活跃用户/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /活跃群组/ })).toBeVisible();
});

test('statistics range uses one selector and keeps yesterday distinct from today', async ({ page }) => {
  await page.goto('/#/statistics');
  const filter = page.getByRole('combobox', { name: '统计日期范围' });
  await expect(filter).toContainText('7');
  for (const label of ['今天', '昨天', '自定义日期范围']) {
    await filter.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(filter).toContainText(label);
    if (label !== '自定义日期范围')
      await expect(page.getByTestId('v2-daily-trend').locator('.recharts-xAxis .recharts-cartesian-axis-tick-value')).toHaveCount(1);
  }
  await expect(page.getByRole('button', { name: '开始日期' })).toBeVisible();
  await expect(page.getByRole('button', { name: '结束日期' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('compact header keeps navigation, search and account controls separate', async ({ page }) => {
  for (const width of [320, 360, 640, 768]) {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/#/');
    const header = page.locator('header');
    await expect(page.locator('aside')).toBeHidden();
    await expect(header.locator('[aria-label="V2 预览版"]')).toHaveCount(0);
    const logo = header.getByTestId('header-logo');
    await expect(logo).toBeVisible();
    const trigger = header.locator('#mobile-navigation-trigger');
    await expect(trigger.locator('svg.lucide-chevron-right')).toBeVisible();
    expect(await trigger.evaluate(el => {
      const logo = document.querySelector('[data-testid="header-logo"]').getBoundingClientRect();
      return el.getBoundingClientRect().left >= logo.right;
    })).toBe(true);
    expect(await logo.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
    expect(await header.evaluate((element) => {
      const buttons = [...element.querySelectorAll('button')].filter(button => button.getClientRects().length).map(button => button.getBoundingClientRect());
      const center = buttons[0].top + buttons[0].height / 2;
      return element.getBoundingClientRect().height <= 64 && buttons.every((a, i) =>
        Math.abs(a.top + a.height / 2 - center) < 2 && a.left >= 0 && a.right <= innerWidth &&
        buttons.slice(i + 1).every(b => a.right <= b.left + 1 || b.right <= a.left + 1));
    })).toBe(true);
    const version = header.locator('[data-testid="header-version"]:visible span').first();
    await expect(version).toHaveText('beta-3.0.0(123)');
    expect(await version.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});
test('hash search links keep literal query values and Back works', async ({ page }) => {
  await page.goto('/#/settings?tab=cloud&focus=cloud-cards');
  await expect(page).toHaveURL(/#\/cloud-services/);
  await page.goto('/#/webui-settings?focus=webui-api-key');
  await expect(page.locator('[data-setting-anchor="webui-api-key"]')).toBeVisible();
  await page.goBack(); await expect(page).toHaveURL(/#\/cloud-services/);
});
test('opening WebUI settings with saved credentials does not create an unsaved draft', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dice-api-key', 'stored-test-key'));
  await page.route('**/api/system/server-config', route => route.fulfill({
    json: { code: 0, data: { host: '127.0.0.1', port: 19876 } },
  }));
  await page.goto('/#/webui-settings');
  await expect(page.locator('#srv-port')).toHaveValue('19876');
  await expect(page.locator('#api-key')).toHaveValue('stored-test-key');
  // Simulate a credential manager dispatching input without the user editing either field.
  for (const selector of ['#api-key', '[data-setting-anchor="webui-password"] input']) {
    await page.locator(selector).evaluate(input => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'autofilled-test-value');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  await expect(page.locator('#api-key')).toHaveValue('stored-test-key');
  await expect(page.locator('[data-setting-anchor="webui-password"] input')).toHaveValue('');
  await page.evaluate(async () => (await import('/src/lib/panel-navigation.ts')).navigatePanel('/help'));
  await expect(page).toHaveURL(/#\/help$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('group license switches are independently opt-in and saved with approval settings', async ({ page }) => {
  const policy = { group_invite_policy: 'manual' };
  let saved;
  await page.route('**/api/system/events*', async route => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      saved = body.values ?? body;
      Object.assign(policy, saved);
    }
    await route.fulfill({ json: { code: 0, data: policy } });
  });
  await page.goto('/#/settings?focus=settings-approval');
  const card = page.locator('[data-setting-anchor="settings-approval"]');
  await expect(card.locator('#group-license-command')).toBeEnabled();
  for (const key of ['command', 'admin', 'inviter']) await expect(card.locator('#group-license-' + key)).not.toBeChecked();
  await card.locator('#group-license-inviter').click();
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => saved).toMatchObject({ group_license_command: false, group_license_admin: false, group_license_inviter: true, group_invite_policy: 'manual' });
  await page.reload();
  await expect(card.locator('#group-license-inviter')).toBeChecked();
});

test('server address draft prompts on navigation but reverting the edit clears the guard', async ({ page }) => {
  await page.goto('/#/webui-settings');
  const host = page.locator('#srv-host');
  await expect(host).toBeVisible();
  const original = await host.inputValue();
  const openHelp = () => page.evaluate(async () => {
    const { navigatePanel } = await import('/src/lib/panel-navigation.ts'); navigatePanel('/help');
  });
  await host.fill('example.test');
  await openHelp();
  await page.getByRole('dialog').getByRole('button', { name: '继续编辑' }).click();
  await expect(host).toHaveValue('example.test');
  await host.fill(original);
  await openHelp();
  await expect(page).toHaveURL(/#\/help$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('an intentional credential edit still prompts until reverted or saved', async ({ page }) => {
  await page.goto('/#/webui-settings');
  const password = page.locator('[data-setting-anchor="webui-password"] input');
  const key = page.locator('#api-key');
  const openHelp = () => page.evaluate(async () => (await import('/src/lib/panel-navigation.ts')).navigatePanel('/help'));
  await password.click();
  await password.fill('only-a-test-password');
  await openHelp();
  await page.getByRole('dialog').getByRole('button', { name: '继续编辑' }).click();
  await password.click();
  await password.fill('');
  await key.click();
  await key.fill('edited-test-key');
  await openHelp();
  await page.getByRole('dialog').getByRole('button', { name: '继续编辑' }).click();
  await page.locator('[data-setting-anchor="webui-api-key"]').getByRole('button', { name: /保存/ }).click();
  await openHelp();
  await expect(page).toHaveURL(/#\/help$/);
  expect(await page.evaluate(() => localStorage.getItem('dice-api-key'))).toBe('edited-test-key');
});

test('browser Back does not discard a draft until its async guard approves', async ({ page }) => {
  await page.goto('/#/help');
  await expect(page.locator('main h1')).toBeVisible();
  await page.evaluate(async () => { const { navigatePanel } = await import('/src/lib/panel-navigation.ts'); navigatePanel('/decks'); });
  await expect(page).toHaveURL(/#\/decks$/);
  await expect(page.locator('main h1')).toContainText('牌堆');
  await page.evaluate(async () => {
    const { registerNavigationGuard } = await import('/src/lib/navigation-guard.ts');
    window.removeTestGuard = registerNavigationGuard(() => new Promise((resolve) => { window.resolveTestGuard = resolve; }));
  });
  await page.evaluate(() => history.back());
  await expect.poll(() => page.evaluate(() => typeof window.resolveTestGuard)).toBe('function');
  await expect(page.locator('main h1')).toContainText('牌堆');
  await page.evaluate(() => window.resolveTestGuard(false));
  await expect(page).toHaveURL(/#\/decks$/);
  await page.evaluate(() => { window.resolveTestGuard = undefined; history.back(); });
  await expect.poll(() => page.evaluate(() => typeof window.resolveTestGuard)).toBe('function');
  await page.evaluate(() => window.resolveTestGuard(true));
  await expect(page).toHaveURL(/#\/help$/);
  await expect(page.locator('main h1')).not.toContainText('牌堆');
});

test('expanded navigation uses color without an inset rail and exposes the active settings group', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/#/settings');
  await page.locator('aside').getByRole('button', { name: '展开或收起导航菜单' }).click();
  const active = page.locator('aside [aria-current="page"]');
  await expect(active).toHaveText('基础设置');
  await expect(active).toBeVisible();
  expect(await active.evaluate((element) => ({ shadow: getComputedStyle(element).boxShadow, border: getComputedStyle(element).borderLeftWidth })))
    .toEqual({ shadow: 'none', border: '0px' });
});

test('standalone panels and filter controls retain top padding across the tablet breakpoint', async ({ page }) => {
  for (const width of [390, 720, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/#/adapters');
    const content = page.locator('[data-tour="adapters-list"] .v2-card-content').first();
    await expect(content).toBeVisible();
    expect(await content.evaluate((element) => parseFloat(getComputedStyle(element).paddingTop))).toBeGreaterThanOrEqual(16);
    await page.goto('/#/statistics');
    const filters = page.locator('[data-tour="statistics-filters"]');
    await expect(filters).toBeVisible();
    expect(await filters.evaluate((element) => {
      const frame = element.getBoundingClientRect();
      return [...element.querySelectorAll('button')].every((button) => {
        const box = button.getBoundingClientRect();
        return box.top >= frame.top + 16 && box.left >= frame.left && box.right <= frame.right;
      });
    })).toBe(true);
  }
});

test('help library selection and editing work inside the new reading workspace', async ({ page }) => {
  await page.goto('/#/help');
  const catalog = page.getByRole('region', { name: '文档目录' });
  await expect(catalog).toBeVisible();
  await catalog.getByRole('button', { name: /跑团入门/ }).click();
  await expect(page.locator('article h2')).toHaveText('跑团入门');
  await page.locator('article').getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').locator('textarea')).not.toHaveValue('');
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('command categories and secondary actions remain reachable after the workspace redesign', async ({ page }) => {
  await page.goto('/#/commands');
  await expect(page.locator('main h1')).toContainText('指令');
  const tabs = page.locator('[data-tour="commands-filters"]');
  if (await tabs.getByRole('combobox').isVisible()) {
    await tabs.getByRole('combobox').click();
    await page.getByRole('option', { name: 'COC', exact: true }).click();
  } else await tabs.getByRole('tab', { name: 'COC', exact: true }).click();
  await expect(page.locator('[data-tour="commands-list"]')).toContainText('.ra');
  await page.locator('[data-tour="commands-toolbar"]').getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '人格管理' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('seven blacklist and leave rules save independently and preserve other settings', async ({ page }) => {
  const keys = ['listen_group_kick', 'listen_other_dice_kick', 'kicked_ban_inviter',
    'listen_group_ban', 'leave_on_mute', 'banned_ban_inviter', 'leave_black_qq'];
  const values = Object.fromEntries(keys.map(key => [key, false]));
  const overrides = {};
  const writes = [];
  await page.route('**/api/system/global*', async route => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      writes.push(body);
      Object.assign(body.scope === 'global' ? values : overrides, body.values);
      for (const key of body.clear ?? []) delete overrides[key];
    }
    const local = route.request().postDataJSON()?.scope ?? new URL(route.request().url()).searchParams.get('scope');
    const active = local === 'adapter' ? overrides : {};
    await route.fulfill({ json: { code: 0, data: { values: { ...values, ...active }, overrides: active, sources: {} } } });
  });
  await page.goto('/#/settings?focus=settings-event-response');
  const panel = page.locator('[data-setting-anchor="settings-event-response"]');
  await expect(panel).toBeVisible();
  for (const key of keys) await expect(panel.locator(`#g-${key}`)).not.toBeChecked();
  for (const key of ['leave_on_mute', 'listen_other_dice_kick', 'kicked_ban_inviter', 'banned_ban_inviter']) {
    await panel.locator(`#g-${key}`).click();
    await expect.poll(() => writes.at(-1)?.values).toEqual({ [key]: true });
  }
  await page.reload();
  for (const key of keys) await expect(panel.locator(`#g-${key}`)).toBeChecked({ checked: values[key] });
  expect(writes).toHaveLength(4);
  await page.locator('[data-setting-anchor="settings-scope"]').getByRole('button', { name: '分适配器', exact: true }).click();
  await panel.locator('#g-leave_on_mute').click();
  await expect.poll(() => writes.at(-1)).toMatchObject({ scope: 'adapter', values: { leave_on_mute: false } });
  await panel.getByRole('button', { name: '恢复继承全局 · 本骰娘被禁言时自动退群' }).click();
  await expect.poll(() => writes.at(-1)?.clear).toEqual(['leave_on_mute']);
  await expect(panel.locator('#g-leave_on_mute')).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  delete values.listen_other_dice_kick;
  delete values.leave_on_mute;
  await page.reload();
  await expect(panel).toContainText('升级核心后可分别设置');
  await expect(panel.locator('#g-leave_on_mute')).toHaveCount(0);
});

test('image hosting selects providers, persists QQ source and shows panel bandwidth warning', async ({ page }, info) => {
  let host = {};
  const writes = [];
  await page.route('**/api/system/global*', async route => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      if (body.values?.image_host) { host = body.values.image_host; writes.push(host); }
      if (body.image_host) { host = body.image_host; writes.push(host); }
    }
    await route.fulfill({ json: { code: 0, data: { values: { image_host: host }, overrides: {}, sources: {} } } });
  });
  await page.goto('/#/settings?focus=settings-image-host');
  const card = page.locator('[data-setting-anchor="settings-image-host"]');
  const mode = card.getByRole('combobox', { name: '图床（稳定图片链接）', exact: true });
  await expect(mode).toContainText('QQ 图床');
  await mode.click();
  await page.getByRole('option', { name: '第三方图床（通用上传）', exact: true }).click();
  const url = card.getByRole('textbox', { name: '上传网址', exact: true });
  await expect(url).toBeDisabled();
  await card.getByRole('combobox', { name: '服务提供方', exact: true }).click();
  await page.getByRole('option', { name: 'ImgBB', exact: true }).click();
  await expect(url).toBeEnabled();
  await expect(url).toHaveValue('https://api.imgbb.com/1/upload');
  await card.getByLabel('API Key / Token', { exact: true }).fill('fixture-key');
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => writes.at(-1)?.provider).toBe('imgbb');
  expect(writes.at(-1)).toMatchObject({ mode: 'generic', file_field: 'image', result_path: 'data.url', api_key: 'fixture-key' });
  await page.reload();
  await expect(card.getByRole('combobox', { name: '服务提供方', exact: true })).toContainText('ImgBB');
  await card.getByRole('combobox', { name: '服务提供方', exact: true }).click();
  await page.getByRole('option', { name: 'Lsky Pro', exact: true }).click();
  await expect(url).toHaveValue('');
  await expect(card.getByLabel('API Key / Token', { exact: true })).toHaveValue('');
  await mode.click();
  await page.getByRole('option', { name: '面板图链（自托管）', exact: true }).click();
  const warning = card.getByText('（不建议，被访问时会大量占用服务器带宽）', { exact: true });
  await expect(warning).toBeVisible();
  await expect(warning).toHaveClass(/text-destructive/);
  await card.screenshot({ path: info.outputPath('image-host-panel.png') });
  await mode.click();
  await page.getByRole('option', { name: 'QQ 图床（默认，原始链接）', exact: true }).click();
  await card.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => writes.at(-1)?.mode).toBe('qq');
});

test('a skin restyles shared parts, survives a reload and can always be turned off', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  const card = page.locator('[data-setting-anchor="webui-skin"]');
  const save = page.getByRole('button', { name: '保存 API Key' });
  const look = () => save.evaluate((node) => { const s = getComputedStyle(node); return { background: s.backgroundColor, clip: s.clipPath, height: node.offsetHeight, width: Math.round(node.offsetWidth / 20) }; });
  const before = await look();
  expect(before.clip).toBe('none');
  await expect(page.locator('#dn-skin')).toHaveCount(0);

  await card.getByRole('radio', { name: /^工业/ }).click();
  await expect(card.getByRole('radio', { name: /^工业/ })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await look()).background).toBe('rgb(255, 230, 0)');
  const after = await look();
  expect(after.clip).toContain('polygon');
  expect([after.height, after.width]).toEqual([before.height, before.width]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.reload();
  await expect.poll(async () => (await look()).background).toBe('rgb(255, 230, 0)');
  await page.goto('/?skin=off#/webui-settings');
  await expect(save).toBeVisible();
  expect(await look()).toEqual(before);
  await expect(card.getByRole('radio', { name: /^默认/ })).toHaveAttribute('aria-checked', 'true');
  expect(new URL(page.url()).search).toBe('');
  expect(errors).toEqual([]);
});

test('a dark-only skin keeps the dark mode and explains why it cannot be switched', async ({ page }, testInfo) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  const card = page.locator('[data-setting-anchor="webui-skin"]'), theme = page.locator('[data-setting-anchor="webui-theme"]');
  const note = '当前皮肤只提供深色模式，不能切换为浅色。更换皮肤后可以切换。';
  await theme.getByRole('button', { name: '浅色' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await card.getByRole('radio', { name: /^潮酷/ }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(theme.getByText(note)).toBeVisible();
  await expect(theme.getByRole('button', { name: '浅色' })).toBeDisabled();

  if (testInfo.project.name === 'mobile') {
    await page.getByTestId('header-more').click();
    await page.getByTestId('header-theme-menu').click();
  } else await page.getByTestId('header-theme').click({ force: true });
  await expect(page.locator('[data-sonner-toast]').getByText(note)).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await card.getByRole('radio', { name: /^默认/ }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('skin effects can be stopped at once and stay stopped', async ({ page }, testInfo) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  const root = page.locator('html'), card = page.locator('[data-setting-anchor="webui-skin"]');
  // 背景大字的位置是否随时间改变；停止后仍然显示，但不再移动。
  const letters = page.locator('[data-skin-backdrop="page"] [data-effect="marquee"]');
  const running = () => letters.evaluate(async (node) => {
    const read = () => getComputedStyle(node).transform, first = read();
    await new Promise((resolve) => setTimeout(resolve, 300));
    return first !== read();
  });
  const drawn = () => letters.evaluate((node) => getComputedStyle(node).display !== 'none' && getComputedStyle(node).backgroundImage.startsWith('url('));
  await expect(page.locator('[data-skin-backdrop]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '停止特效' })).toHaveCount(0);
  await card.getByRole('radio', { name: /^终端/ }).click();
  await expect.poll(running).toBe(true);

  if (testInfo.project.name === 'mobile') {
    await page.getByTestId('header-more').click();
    await page.getByRole('menuitem', { name: '停止特效' }).click();
  } else await page.locator('header').getByRole('button', { name: '停止特效' }).click();
  await expect(root).toHaveAttribute('data-skin-still', '');
  await expect.poll(running).toBe(false);
  expect(await drawn()).toBe(true);
  await page.reload();
  await expect(card.getByRole('button', { name: '播放特效' })).toBeVisible();
  await expect(root).toHaveAttribute('data-skin-still', '');
  await expect.poll(drawn).toBe(true);
  expect(await running()).toBe(false);
  await card.getByRole('button', { name: '播放特效' }).click();
  await expect.poll(running).toBe(true);

  // 系统要求减少动态效果时，不播放也不需要按钮，大字保持不动。
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(card.getByRole('radio', { name: /^终端/ })).toBeVisible();
  await expect(card.getByRole('button', { name: /特效/ })).toHaveCount(0);
  await expect.poll(drawn).toBe(true);
  expect(await running()).toBe(false);
});

test('selected sidebar items and vertical tabs change color together without moving', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'the sidebar and vertical tabs need a wide screen');
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  await page.goto('/#/commands');
  const list = page.locator('[role="tablist"][aria-orientation="vertical"]');
  await expect(list.locator('[data-state="active"]')).toBeVisible();
  const items = () => page.evaluate(() => ['aside [aria-current="page"]', '[role="tablist"][aria-orientation="vertical"] [data-state="active"]'].map((selector) => {
    const { backgroundColor, scale, transform } = getComputedStyle(document.querySelector(selector));
    return { color: backgroundColor, still: scale === 'none' && transform === 'none' };
  }));
  // 动画途中取色时，两处的舍入可能相差 1。
  const apart = (a, b) => { const [x, y] = [a, b].map(({ color }) => color.match(/[\d.]+/g).map(Number)); return Math.max(...x.map((value, index) => Math.abs(value - y[index]))); };
  // 动画开始后的下一帧才校正到同一时钟。
  await expect.poll(async () => apart(...await items())).toBeLessThanOrEqual(1);
  const seen = new Set();
  await expect.poll(async () => {
    const [a, b] = await items();
    expect(apart(a, b)).toBeLessThanOrEqual(1);
    expect([a.still, b.still]).toEqual([true, true]);
    seen.add(a.color);
    return seen.size;
  }, { intervals: [90] }).toBeGreaterThan(3);
  // 上下两端各有一个圆头，选项之间不重叠。
  const caps = await list.evaluate((node) => ['::before', '::after'].map((edge) => { const style = getComputedStyle(node, edge); return [style.height, style.backgroundImage.startsWith('url(')]; }));
  expect(caps).toEqual([['20px', true], ['20px', true]]);

  await page.locator('header').getByRole('button', { name: '停止特效' }).click();
  // 停在 color 的颜色，而不是平时的底色。
  await expect.poll(async () => (await items()).map(({ color }) => color)).toEqual(['rgb(155, 205, 0)', 'rgb(155, 205, 0)']);
});

test('page changes are covered by color blocks that never stay on screen', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran');
    // 记录过场出现过的阶段，以及当时显示的页面。
    window.__stages = [];
    new MutationObserver(() => {
      const stage = document.querySelector('[data-skin-sweep]')?.getAttribute('data-skin-sweep'), last = window.__stages.at(-1);
      if (stage && last?.stage !== stage) window.__stages.push({ stage, hash: location.hash });
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-skin-sweep'] });
  });
  await page.goto('/#/webui-settings');
  const card = page.locator('[data-setting-anchor="webui-skin"]'), sweep = page.locator('[data-skin-sweep]');
  const visit = (path) => page.evaluate((next) => { window.__stages = []; window.dispatchEvent(new CustomEvent('panel:navigate', { detail: next })); }, path);
  const stages = () => page.evaluate(() => window.__stages);
  await expect(card).toBeVisible();
  await visit('/statistics');
  await expect(page).toHaveURL(/#\/statistics$/);
  expect(await stages()).toEqual([]);

  await visit('/webui-settings');
  await card.getByRole('radio', { name: /^潮酷/ }).click();
  // 皮肤载入需要时间，套用后才有过场。
  await expect(page.locator('#dn-skin')).toHaveCount(1);
  await visit('/statistics');
  await expect(page).toHaveURL(/#\/statistics$/);
  await expect.poll(stages).toEqual([{ stage: 'in', hash: '#/webui-settings' }, { stage: 'out', hash: '#/statistics' }]);
  await expect(sweep).toHaveCount(0);

  // 停止特效后直接切换。
  if (testInfo.project.name === 'mobile') {
    await page.getByTestId('header-more').click();
    await page.getByRole('menuitem', { name: '停止特效' }).click();
  } else await page.locator('header').getByRole('button', { name: '停止特效' }).click();
  await visit('/commands');
  await expect(page).toHaveURL(/#\/commands$/);
  expect(await stages()).toEqual([]);
});

test('skinned dialogs blur the page and keep their content on a dark panel', async ({ page }, testInfo) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  await page.goto('/#/adapters');
  const add = page.locator('main').getByRole('button', { name: '添加连接' }).first();
  // 主按钮流动的是对应的英文，通用按钮沿用箭头。
  await expect.poll(() => add.evaluate((node) => node.style.getPropertyValue('--dn-words').startsWith('url('))).toBe(true);
  await add.click();
  const dialog = page.getByRole('dialog'), panel = dialog.locator('[data-skin="dialog.body"]');
  await expect(panel).toBeVisible();
  await expect(page.locator('[data-skin="overlay"]')).toHaveCSS('backdrop-filter', 'blur(5px)');
  await expect.poll(() => dialog.evaluate((node) => {
    const box = (selector) => node.querySelector(selector).getBoundingClientRect(), panel = box('[data-skin="dialog.body"]');
    return panel.top > box('[data-dialog-title]').bottom && panel.bottom < box('[data-dialog-footer]').top && panel.height > 100;
  })).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // 编辑器的预览使用编辑中的皮肤，示例对话框的内容区也从标题下方开始。
  await page.goto('/#/skin-editor?base=street');
  if (testInfo.project.name === 'mobile') await page.getByRole('tab', { name: '预览' }).click();
  const sample = page.frameLocator('[data-testid="skin-preview"] iframe').locator('[data-dialog-sample]');
  await expect(sample.locator('[data-skin="dialog.body"]')).toBeAttached();
  await expect.poll(() => sample.evaluate((node) => {
    const box = (selector) => node.querySelector(selector).getBoundingClientRect(), panel = box('[data-skin="dialog.body"]');
    return panel.top > box('[data-dialog-title]').bottom && panel.bottom < box('[data-dialog-footer]').top;
  })).toBe(true);
});

test('the loading letters rise and leave one by one inside their own box', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  // 玩家列表不返回时，页面停在载入中。
  await page.route((url) => url.pathname.startsWith('/api/') && url.pathname.includes('players'), () => {});
  await page.goto('/#/players');
  const loader = page.locator('main [data-loader]').first();
  await expect(loader).toBeVisible();
  await expect(loader).toHaveCSS('overflow', 'hidden');
  // 停在指定的时间，读取每个字母露出的比例。
  const shown = (seconds) => loader.evaluate((svg, at) => {
    for (const animation of svg.getAnimations({ subtree: true })) { animation.pause(); animation.currentTime = at * 1000; }
    const box = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('path')].map((path) => {
      const letter = path.getBoundingClientRect();
      return Math.max(0, Math.min(letter.bottom, box.bottom) - Math.max(letter.top, box.top)) / letter.height > 0.95;
    });
  }, seconds);
  expect(await shown(0)).toEqual(Array(10).fill(false));
  const rising = await shown(0.6), full = await shown(1.1), leaving = await shown(1.8);
  expect([rising[0], rising[9]]).toEqual([true, false]);
  expect(full).toEqual(Array(10).fill(true));
  expect([leaving[0], leaving[9]]).toEqual([false, true]);
});

test('the NEW mark lies on the version text and the switch thumb looks the same on and off', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  const button = page.locator('[data-testid="header-version"]:visible').first(), sign = button.locator('[data-skin="sign.new"]');
  await expect(sign).toBeVisible();
  // 不占宽度：按钮只比文字宽出左右各 4 像素的留白；底边水平，没有旋转。
  const [box, text, mark] = await Promise.all([button, button.locator('span').first(), sign].map((item) => item.boundingBox()));
  expect(box.width - text.width).toBeLessThanOrEqual(8.5);
  expect(mark.y + mark.height).toBeLessThan(text.y + text.height / 2 + 2);
  expect(mark.x).toBeGreaterThanOrEqual(0);
  await expect(sign).toHaveCSS('position', 'absolute');
  expect(await sign.evaluate((node) => [getComputedStyle(node).rotate, getComputedStyle(node).transform])).toEqual(['none', 'none']);

  // 预览里并排放着开启与关闭的开关。
  await page.goto('/#/skin-editor?base=street');
  const shown = page.getByRole('tab', { name: '预览', exact: true });
  if (await shown.isVisible()) await shown.click();
  const switches = page.frameLocator('[data-testid="skin-preview"] iframe').locator('[data-skin="switch"]');
  await expect(switches.first()).toHaveCSS('background-color', 'rgb(85, 173, 0)');
  const looks = await switches.evaluateAll((nodes) => nodes.slice(0, 2).map((node) => {
    const view = node.ownerDocument.defaultView, thumb = view.getComputedStyle(node.querySelector('[data-skin="switch.thumb"]'));
    return { track: view.getComputedStyle(node).backgroundColor, thumb: [thumb.backgroundImage, thumb.backgroundColor, thumb.boxShadow, thumb.width] };
  }));
  expect(looks.map(({ track }) => track)).toEqual(['rgb(85, 173, 0)', 'rgb(56, 56, 56)']);
  expect(looks[1].thumb).toEqual(looks[0].thumb);
  expect(looks[0].thumb[0]).toContain('gradient');
});

test('a clicked tab shows no focus ring until the keyboard moves it', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  await page.goto('/#/modules');
  const tab = page.locator('main [role="tab"]').nth(1);
  await tab.click();
  // 点按之后按任意键，浏览器会显示焦点框。
  await page.keyboard.press('Shift');
  const ring = (item) => item.evaluate((node) => { const { outlineStyle, outlineColor, boxShadow } = getComputedStyle(node); return { visible: outlineStyle !== 'none' && outlineColor !== 'rgba(0, 0, 0, 0)', boxShadow }; });
  expect((await ring(tab)).visible).toBe(false);
  expect((await ring(tab)).boxShadow).not.toMatch(/ [24]px(?:,|$)/);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await ring(page.locator('main [role="tab"]').first())).visible).toBe(true);
});

test('the login card opens between two housings and the artwork stays inside it', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  // 皮肤编译完成后才会保存，套用后再刷新。
  await expect(page.locator('#dn-skin')).toHaveCount(1);
  await page.route('**/api/auth/status', (route) => route.fulfill({ json: { code: 0, data: { required: true, authed: false } } }));
  await page.reload();
  const card = page.locator('[data-skin="login.card"]'), title = card.getByRole('heading', { name: '登录 D.N', exact: true });
  await expect(title).toBeVisible();
  await expect(card).toHaveCSS('overflow', 'hidden');
  await expect(card.locator('[data-login-art]')).toHaveCSS('background-image', /logo-spray|^url\("data:image\/webp/);
  const [top, bottom, body, heading, password] = await Promise.all([page.locator('[data-login-cap="top"]'), page.locator('[data-login-cap="bottom"]'), card, title, page.getByLabel('密码', { exact: true })].map((item) => item.boundingBox()));
  expect(top.x).toBeLessThan(body.x);
  expect(top.y).toBeLessThan(body.y);
  expect(top.y + top.height).toBeGreaterThan(body.y);
  expect(bottom.y).toBeLessThan(body.y + body.height);
  expect(bottom.y + bottom.height).toBeGreaterThan(body.y + body.height);
  // 标题在图案右侧；宽屏上表单也在右侧，窄屏上占满卡片。
  expect(heading.x).toBeGreaterThan(body.x + body.width * 0.3);
  const wide = page.viewportSize().width >= 700;
  expect(password.x > body.x + body.width * 0.3).toBe(wide);
  expect(body.width > 600).toBe(wide);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('horizontal tabs cover the track at every size and keep its rounded ends', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^潮酷/ }).click();
  await page.goto('/#/modules');
  const list = page.locator('main [role="tablist"]').first();
  await expect(list).toHaveAttribute('data-tabs-fit', '');
  // 底板相对轨道外框的位置，不含缩放；负数表示伸到外面。
  const plate = (index) => list.evaluate((node, i) => {
    const item = node.children[i], style = getComputedStyle(item, '::before'), track = node.getBoundingClientRect(), box = item.getBoundingClientRect();
    return {
      top: box.top + parseFloat(style.top) - track.top, bottom: track.bottom - box.bottom + parseFloat(style.bottom),
      left: box.left + parseFloat(style.left) - track.left, right: track.right - box.right + parseFloat(style.right),
      scale: style.scale === 'none' ? [1] : style.scale.split(' ').map(Number), clip: style.clipPath,
    };
  }, index);
  const clips = [];
  for (const [index, side] of ['left', 'right'].entries()) {
    await list.getByRole('tab').nth(index).click();
    await expect.poll(async () => (await plate(index)).scale[0]).toBeGreaterThan(1);
    const seen = [];
    await expect.poll(async () => {
      const now = await plate(index);
      expect(Math.max(now.top, now.bottom, now[side])).toBeLessThanOrEqual(0);
      seen.push(...now.scale);
      return Math.max(...seen) - Math.min(...seen);
    }, { intervals: [90] }).toBeGreaterThan(0.07);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(1);
    const { clip } = await plate(index);
    expect(clip).toContain('polygon(');
    clips.push(clip);
  }
  expect(clips[0]).not.toBe(clips[1]);
  await expect(list).toHaveCSS('overflow', 'visible');

  // 放不下时可以左右滚动，底板不超出轨道。
  await list.evaluate((node) => { node.style.width = '180px'; });
  await expect(list).not.toHaveAttribute('data-tabs-fit', '');
  await expect(list).toHaveCSS('overflow-x', 'auto');
  await expect(list).toHaveCSS('border-top-left-radius', '7px');
});

test('the top bar turns translucent once the page is scrolled', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  const main = page.locator('main'), card = page.locator('[data-setting-anchor="webui-skin"]');
  const bar = () => page.locator('header[data-skin="topbar"]').evaluate((node) => {
    const style = getComputedStyle(node), color = style.backgroundColor, [bar, area] = [node.getBoundingClientRect(), document.querySelector('main').getBoundingClientRect()];
    return { solid: !/rgba|\/ 0?\./.test(color), blurred: style.backdropFilter !== 'none', behind: Math.round(bar.bottom - area.top) };
  });
  const top = () => main.evaluate((node) => { node.scrollTo(0, 0); return Math.round(node.querySelector('h1').getBoundingClientRect().top); });
  await expect(main.locator('h1')).toBeVisible();
  const before = await top();
  expect(await bar()).toEqual({ solid: true, blurred: false, behind: 0 });
  await main.evaluate((node) => node.scrollTo(0, 200));
  expect(await bar()).toEqual({ solid: true, blurred: false, behind: 0 });

  await card.getByRole('radio', { name: /^旷野/ }).click();
  await expect.poll(async () => (await bar()).behind).toBeGreaterThan(50);
  // 内容经过顶栏下方，但没有滚动时仍从原来的位置开始。
  expect(await top()).toBe(before);
  await expect.poll(bar).toMatchObject({ solid: true, blurred: false });
  await main.evaluate((node) => node.scrollTo(0, 200));
  await expect.poll(bar).toMatchObject({ solid: false, blurred: true });
  // 停止特效后不再模糊。
  await card.getByRole('button', { name: '停止特效' }).click();
  await expect.poll(bar).toMatchObject({ solid: true, blurred: false });
});

test('the login page follows the skin and offers to stop its effects', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('radio', { name: /^终端/ }).click();
  await expect(page.locator('#dn-skin')).toHaveCount(1);
  await page.route('**/api/auth/status', (route) => route.fulfill({ json: { code: 0, data: { required: true, authed: false } } }));
  await page.reload();
  const login = page.locator('[data-skin="login"]'), form = page.locator('[data-skin="login.card"]');
  await expect(form).toBeVisible();
  const [frame, box] = [await login.boundingBox(), await form.boundingBox()];
  const wide = page.viewportSize().width >= 960;
  expect(Math.abs(box.x + box.width / 2 - (frame.x + frame.width / 2)) > 100).toBe(wide);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // 粒子骰子播放时不断变化；停止后仍然显示，但不再变化。
  const dice = page.locator('canvas[data-effect="figure"]');
  const running = () => dice.evaluate(async (canvas) => {
    const first = canvas.toDataURL();
    await new Promise((resolve) => setTimeout(resolve, 300));
    return first !== canvas.toDataURL();
  });
  await expect.poll(running).toBe(true);
  await page.getByRole('button', { name: '停止特效' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-skin-still', '');
  await expect(page.getByRole('button', { name: '播放特效' })).toBeVisible();
  await expect.poll(running).toBe(false);
  expect(await dice.evaluate((canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value > 0))).toBe(true);
  expect(errors).toEqual([]);
});

test('the skin editor previews quit navigation separately from destructive actions', async ({ page }, testInfo) => {
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/skin-editor?base=seal-v1');
  const mobile = testInfo.project.name === 'mobile';
  if (mobile) {
    await page.getByRole('tab', { name: '预览' }).click();
    await page.getByRole('tab', { name: '桌面宽度' }).click();
  }
  const preview = page.frameLocator('[data-testid="skin-preview"] iframe');
  const quit = preview.locator('[data-skin="nav.destructive"]');
  const checkQuit = async (background) => {
    await expect(quit).toHaveCSS('background-color', background);
    await expect(quit).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(quit.locator('svg')).toHaveCSS('color', 'rgb(255, 255, 255)');
  };
  await expect(preview.locator('.v2-wordmark')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(preview.locator('[data-skin="breadcrumb"]')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(preview.locator('[data-skin="breadcrumb"]')).toContainText('系统设置');
  if (!mobile) await expect(page.locator('header [data-skin="breadcrumb"]')).toContainText('皮肤编辑器');
  await checkQuit('rgb(186, 52, 48)');
  await quit.hover();
  await checkQuit('rgb(207, 61, 53)');
  await quit.click();
  await checkQuit('rgb(169, 43, 40)');
  if (mobile) await page.getByRole('tab', { name: '编辑' }).click();
  await expect(page.getByRole('combobox', { name: '元件' })).toContainText('危险导航项');
});

test('a skin can be made, exported, deleted and imported again', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/skin-editor?base=industrial');
  const mobile = testInfo.project.name === 'mobile';
  const preview = page.frameLocator('[data-testid="skin-preview"] iframe'), saveButton = page.getByRole('button', { name: '保存并使用' });
  const fill = () => preview.locator('[data-skin="button.primary"]').first().evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect.poll(fill).toBe('rgb(255, 230, 0)');

  // 编辑只影响预览；保存后才用于面板。
  const theme = page.getByRole('textbox', { name: '主题色 · 颜色值', exact: true });
  await theme.fill('#00C853');
  await expect.poll(fill).toBe('rgb(0, 200, 83)');
  await expect(page.locator('#dn-skin')).toHaveCount(0);
  await page.getByRole('button', { name: '撤销' }).click();
  await expect.poll(fill).toBe('rgb(255, 230, 0)');
  await page.getByRole('button', { name: '重做' }).click();

  // 点选预览里的元件。
  if (mobile) await page.getByRole('tab', { name: '预览' }).click();
  await preview.locator('[data-skin="section.title"]').first().click();
  if (mobile) await page.getByRole('tab', { name: '编辑' }).click();
  await expect(page.getByRole('combobox', { name: '元件' })).toContainText('卡片标题');

  if (!mobile) {
    const choose = async (name, option) => {
      await page.getByRole('combobox', { name, exact: true }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    };
    const word = preview.locator('.v2-wordmark'), trail = preview.locator('[data-skin="breadcrumb"]');
    await word.click();
    await expect(page.getByRole('combobox', { name: '元件' })).toContainText('Logo');
    await choose('字体', '衬线');
    await choose('图标大小 (px)', '自定义');
    await page.getByRole('spinbutton', { name: '图标大小 (px)' }).fill('32');
    await choose('字号 (px)', '自定义');
    await page.getByRole('spinbutton', { name: '字号 (px)' }).fill('19');
    await choose('感叹号颜色', '自定义');
    await choose('感叹号颜色 · 颜色', '自定义颜色');
    await page.getByRole('textbox', { name: '感叹号颜色 · 颜色 · 颜色值' }).fill('#FAB123');
    await expect(word).toHaveCSS('font-family', /Georgia/);
    await expect(word.locator('span')).toHaveCSS('color', 'rgb(250, 177, 35)');
    await expect(preview.locator('aside img[src="./favicon.svg"]')).toHaveCSS('width', '32px');
    await trail.click();
    await expect(page.getByRole('combobox', { name: '元件' })).toContainText('面包屑');
    await choose('字体', '等宽');
    await choose('字号 (px)', '自定义');
    await page.getByRole('spinbutton', { name: '字号 (px)' }).fill('15');
    await expect(trail).toHaveCSS('font-size', '15px');
    await expect(word).toHaveCSS('font-size', '19px');
  }

  await page.getByRole('tab', { name: '资料' }).click();
  await page.locator('#skin-name-zh-Hans').fill('希亚的皮肤');
  await page.locator('#skin-id').fill('shia');
  await saveButton.click();
  await expect(page).toHaveURL(/skin-editor\?id=shia$/);
  await expect.poll(() => saveButton.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(0, 200, 83)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto('/#/webui-settings');
  const card = page.locator('[data-setting-anchor="webui-skin"]'), mine = card.getByRole('radio', { name: /^希亚的皮肤/ });
  await expect(mine).toHaveAttribute('aria-checked', 'true');
  const more = card.getByRole('button', { name: '希亚的皮肤 · 更多操作' });
  await more.click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: '导出' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('shia-1.0.0.zip');
  const path = testInfo.outputPath('shia.zip');
  await file.saveAs(path);

  await more.click();
  await page.getByRole('menuitem', { name: '删除' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
  await expect(mine).toHaveCount(0);
  await expect(page.locator('#dn-skin')).toHaveCount(0);

  await card.locator('input[type="file"]').setInputFiles(path);
  await expect(page.getByRole('dialog')).toContainText('导入皮肤“希亚的皮肤”？');
  await page.getByRole('button', { name: '导入并使用' }).click();
  await expect(mine).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary'))).toBe('rgb(0, 200, 83)');
  if (!mobile) {
    await page.setViewportSize({ width: 1600, height: 960 });
    const trail = page.locator('header [data-skin="breadcrumb"]');
    await expect(trail).toBeVisible();
    await expect(trail).toHaveCSS('font-size', '15px');
    await expect(trail).toHaveCSS('font-family', /monospace/);
    const word = page.locator('aside .v2-wordmark');
    if (!await word.isVisible()) await page.locator('aside').getByRole('button', { name: '展开或收起导航菜单' }).click();
    await expect(word).toHaveCSS('font-size', '19px');
    await expect(word.locator('span')).toHaveCSS('color', 'rgb(250, 177, 35)');
  }
  expect(errors).toEqual([]);
});

test('an imported skin can use partial navigation fonts and separate icon and path colors', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Checks the wide navigation trail.');
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.setViewportSize({ width: 1600, height: 920 });
  await page.goto('/#/webui-settings');
  const glyph = '900 M0 0L800 500L0 1000Z';
  const input = {
    format: 1, id: 'nav-type', name: 'Nav Type', colors: { light: {} },
    fonts: { title: { D: glyph, W: glyph } },
    parts: {
      brand: { text: '#123456', accent: '#AB4512', iconSize: 40, iconColor: '#009988', font: { face: '@title', size: 28, spacing: 0.2 } },
      breadcrumb: { text: '#322110', accent: '#AB33EE', font: { face: '@title', size: 18 } },
    },
  };
  const card = page.locator('[data-setting-anchor="webui-skin"]');
  await expect(card.getByRole('button', { name: '导入' })).toBeEnabled();
  await card.locator('input[type="file"]').setInputFiles({
    name: 'skin.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(input)),
  });
  await page.getByRole('button', { name: '导入并使用' }).click();
  const word = page.locator('aside .v2-wordmark'), trail = page.locator('header [data-skin="breadcrumb"]');
  if (!await word.isVisible()) await page.locator('aside').getByRole('button', { name: '展开或收起导航菜单' }).click();
  await expect(word).toHaveAccessibleName('Dice!Next');
  await expect(word.locator('svg path')).toHaveCount(1);
  await expect(word).toContainText('ice!Next');
  await expect.poll(() => word.evaluate((el) => el.getBoundingClientRect().width <= el.parentElement.clientWidth + 1)).toBe(true);
  await expect(word).toHaveCSS('color', 'rgb(18, 52, 86)');
  await expect(trail).toContainText('系统设置');
  await expect(trail.locator('svg path')).toHaveCount(1);
  await expect(trail.locator('span[aria-hidden]')).toHaveCSS('color', 'rgb(171, 51, 238)');
  await expect(trail).toHaveCSS('color', 'rgb(50, 33, 16)');
  await page.setViewportSize({ width: 360, height: 780 });
  const icon = page.getByTestId('header-logo');
  await expect(icon).toHaveCSS('width', '40px');
  await expect(page.locator('header [data-skin="brand"] > span[aria-hidden]')).toHaveCSS('background-color', 'rgb(0, 153, 136)');
  await expect(trail).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('shapes and fonts can be added in the skin editor and used by components', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/skin-editor');
  await page.getByRole('tab', { name: '素材' }).click();
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><path d="M8 0H72L80 20L72 40H8L0 20Z"/></svg>';
  await page.locator('input[type="file"][accept*="svg"]').setInputFiles({ name: '六角 底板.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.getByText('六角-底板', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: '另外收录的文字' }).fill('骰夜');
  await page.locator('input[type="file"][accept*="ttf"]').setInputFiles({ name: 'Mine.ttf', mimeType: 'font/ttf', buffer: Buffer.from(fonts.ttf, 'base64') });
  await expect(page.getByText('Mine', { exact: true })).toBeVisible();
  await expect(page.getByText('字体里没有这些字：夜', { exact: true })).toBeVisible();
  await page.locator('input[type="file"][accept*="svg"]').setInputFiles({ name: '说明.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('text') });
  await expect(page.getByText('说明.svg 不是可以读取的 SVG 文件。', { exact: true })).toBeVisible();

  // 点选预览里的主要按钮，外形改用添加的图形。
  const mobile = testInfo.project.name === 'mobile';
  const preview = page.frameLocator('[data-testid="skin-preview"] iframe'), button = preview.locator('[data-skin="button.primary"]').first();
  if (mobile) await page.getByRole('tab', { name: '预览' }).click();
  await button.click();
  if (mobile) await page.getByRole('tab', { name: '编辑' }).click();
  await page.getByRole('combobox', { name: '外形', exact: true }).click();
  await page.getByRole('option', { name: '自定义图形' }).click();
  await expect.poll(() => button.evaluate((node) => getComputedStyle(node).clipPath)).toMatch(/^polygon\(/);

  // 代码里不显示轮廓，改动代码后图形仍在。
  await page.getByRole('tab', { name: '代码' }).click();
  const code = page.locator('#skin-json'), text = await code.inputValue();
  expect(text).toContain('"@六角-底板"');
  expect(text).not.toContain('"shapes"');
  await code.fill(JSON.stringify({ ...JSON.parse(text), author: '希亚' }));
  await page.getByRole('tab', { name: '素材' }).click();
  await expect(page.getByText('使用中', { exact: true })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // 删除使用中的图形前会询问，删除后恢复默认外形。
  await page.getByRole('button', { name: '删除 六角-底板' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
  await expect(page.getByText('六角-底板', { exact: true })).toHaveCount(0);
  await expect.poll(() => button.evaluate((node) => getComputedStyle(node).clipPath)).toBe('none');
  expect(errors).toEqual([]);
});

test('extra style sheets cannot request anything outside the skin', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Same code at every width.');
  const outside = [];
  await page.route(/skin-probe\.invalid/, (route) => { outside.push(route.request().url()); return route.abort(); });
  await page.addInitScript(() => { localStorage.setItem('dice-lang', 'zh-Hans'); localStorage.setItem('dice-next:tour-mode', 'veteran'); });
  await page.goto('/#/webui-settings');
  const at = 'https://skin-probe.invalid';
  const css = `@import "${at}/import"; @import url(${at}/import2);
    @font-face { font-family: probe; src: url(${at}/font); }
    @namespace x url(${at}/ns);
    body { background-image: url(${at}/plain); font-family: probe; --a: url(${at}/variable); --b: u\\72l(${at}/escaped); --c: "${at}"; cursor: url(${at}/cursor), auto; }
    #root { background: var(--a); border-image-source: var(--b); list-style-image: image-set("${at}/set" 1x); mask-image: -webkit-image-set(url(${at}/webkit) 1x); }
    #root::before { content: url(${at}/content); }
    @media all { body { background: \\75 rl(${at}/media); } }
    @supports (color: red) { body { filter: url(${at}/filter#a); } }
    @layer extra { body { background: url(${at}/layer) !important; } }
    main { background: url(${at}/parent); & h1 { background: url(${at}/nested); } outline: 3px solid rgb(1, 2, 3) !important; }
    @keyframes probe { to { opacity: .5; } }
    header { outline: 2px dashed rgb(4, 5, 6) !important; animation: probe 9s infinite; }`;
  const skin = JSON.stringify({ format: 1, id: 'probe', name: '附加样式', colors: { light: {}, dark: {} }, parts: {} });
  const zip = await page.evaluate(async ([skin, css]) => {
    const { buildPack } = await import('/src/skin/pack.ts');
    return Array.from(new Uint8Array(await buildPack({ manifest: JSON.parse(skin), images: {}, css }).arrayBuffer()));
  }, [skin, css]).catch(() => null);
  test.skip(!zip, 'Needs the source modules of the development server.');
  await expect(page.locator('[data-setting-anchor="webui-skin"]').getByRole('button', { name: '导入' })).toBeEnabled();
  await page.locator('[data-setting-anchor="webui-skin"] input[type="file"]').setInputFiles({ name: 'probe.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  await expect(page.getByRole('dialog')).toContainText('请只导入来源可信的皮肤');
  await page.getByRole('button', { name: '导入并使用' }).click();
  const style = page.locator('#dn-skin');
  await expect(style).toHaveCount(1);
  // 正常样式照常生效。
  await expect.poll(() => page.locator('header').first().evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('dashed');
  // 附加样式表里的动画也会随“停止特效”停止。
  const playing = () => page.locator('header').first().evaluate((node) => getComputedStyle(node).animationName);
  expect(await playing()).toBe('probe');
  await page.locator('[data-setting-anchor="webui-skin"]').getByRole('button', { name: '停止特效' }).click();
  await expect.poll(playing).toBe('none');
  const written = await style.evaluate((node) => node.textContent);
  expect(written).not.toMatch(/skin-probe\.invalid\/|@import|@font-face|@layer/);
  await page.reload();
  await page.waitForTimeout(500);
  // 最后主动发出一次，确认上面的拦截确实有效。
  await page.evaluate((url) => fetch(url).catch(() => {}), `${at}/control`);
  expect(outside).toEqual([`${at}/control`]);
});

test('log preview shows, edits and imports logs without changing the saved one', async ({ page }) => {
  const writes = [];
  page.on('request', (request) => { if (request.method() !== 'GET' && request.url().includes('/api/')) writes.push(request.url()); });
  await page.goto('/#/logs');
  await page.locator('main').getByRole('button', { name: '预览', exact: true }).first().click();
  await expect(page).toHaveURL(/#\/log-viewer\?id=1$/);
  const main = page.locator('main'), log = page.getByRole('log');
  await expect(page.getByRole('heading', { level: 1, name: '雾港来信 · 第一幕' })).toBeVisible();
  await expect(log).toContainText('<希亚>：雾从港口漫上来');
  await expect(log).not.toContainText('前排围观');
  // 记录中的日志会自己加入新消息。
  await expect(log).toContainText('新的消息来了。', { timeout: 8000 });
  await main.getByRole('button', { name: '暂停更新' }).click();
  await expect(main.getByRole('button', { name: '继续更新' })).toBeVisible();

  await main.getByRole('button', { name: '显示选项' }).click();
  await page.getByRole('dialog', { name: '显示选项' }).getByRole('switch', { name: '隐藏骰子指令' }).click();
  await page.keyboard.press('Escape');
  await expect(log).not.toContainText('.ra侦查');

  await main.getByRole('tab', { name: '聊天' }).click();
  // 玩家发的 HTML 只是文字。
  await expect(log).toContainText('<img src=x onerror=alert(1)>');
  await expect(log.locator('img[src="x"]')).toHaveCount(0);
  await expect(log.locator('.katex').first()).toBeVisible();
  await expect(log.getByRole('img', { name: '图片' })).toBeVisible();
  await expect(log).toContainText('阿澈（换号）');
  await main.getByRole('button', { name: '角色' }).click();
  const characters = page.getByRole('dialog', { name: '角色' });
  await characters.getByRole('button', { name: '关联相同账号' }).click();
  // 改名先确认；确认框叠在角色弹窗之上，关掉后仍回到角色弹窗。
  const name = characters.getByRole('textbox', { name: '角色名字' }).nth(3);
  await expect(name).toHaveValue('小满');
  await name.fill('小满（新）');
  await name.press('Enter');
  await page.getByRole('dialog', { name: '改名为' }).getByRole('button', { name: '确定' }).click();
  await expect(name).toHaveValue('小满（新）');
  // 隐藏后关掉弹窗再打开，仍能还原为原来的类型。
  await characters.getByRole('button', { name: '骰娘：隐藏发言' }).click();
  await page.keyboard.press('Escape');
  await expect(log).not.toContainText('阿澈（换号）');
  await expect(log).toContainText('小满（新）');
  await expect(log.locator('.katex')).toHaveCount(0);
  await main.getByRole('button', { name: '角色' }).click();
  await characters.getByRole('button', { name: '骰娘：显示发言' }).click();
  await expect(characters.getByRole('combobox', { name: '骰娘：类型' })).toHaveText('骰子');
  await page.keyboard.press('Escape');

  const bubble = log.locator('[data-index]').filter({ hasText: '第二天，雾散了。' });
  await bubble.hover();
  await bubble.getByRole('button', { name: '编辑消息' }).click();
  await log.getByRole('textbox', { name: '编辑消息' }).fill('第二天，**雾**散了。');
  await log.getByRole('button', { name: '保存' }).click();
  await expect(log.locator('strong', { hasText: '雾' })).toBeVisible();

  await main.getByRole('tab', { name: '编辑' }).click();
  await expect(main.getByRole('textbox', { name: '日志文本' })).toHaveValue(/希亚\(QQ:demo-host\) 2026\/12\/29 00:00:00\n第二天，\*\*雾\*\*散了。/);
  await page.getByTestId('log-import-file').setInputFiles({ name: '旧日志.txt', mimeType: 'text/plain',
    buffer: Buffer.from('希亚(10001) 2026/12/27 20:00:00\n上一次的结尾\n\n骰娘(10002) 2026/12/27 20:00:05\n今日人品 88\n') });
  await expect(page.getByRole('heading', { level: 1, name: '旧日志' })).toBeVisible();
  await main.getByRole('tab', { name: '预览' }).click();
  await expect(log).toContainText('今日人品 88');
  expect(writes).toEqual([]);
});

test('OpenOPQ login data has independent manual and automatic backup controls', async ({ page }) => {
  let available = true;
  let saved;
  let manual;
  await page.route('**/api/backup/list', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/backup/config', route => {
    if (route.request().method() === 'POST') saved = route.request().postDataJSON().selection;
    return route.fulfill({ json: { code: 0, data: {
      openopqAvailable: available, enabled: true, schedule: 'interval', intervalHours: 24,
      dailyTime: '04:00', keepDays: 7, selection: saved ?? { config: true },
    } } });
  });
  await page.route('**/api/backup/create', route => {
    manual = route.request().postDataJSON().selection;
    return route.fulfill({ json: { code: 0, data: { name: 'backup.zip' } } });
  });
  await page.goto('/#/backup');
  const boxes = page.getByRole('checkbox', { name: /内置登录数据/ });
  await expect(boxes).toHaveCount(2);
  await expect(boxes.first()).toBeChecked();
  await expect(boxes.last()).not.toBeChecked();
  await boxes.last().check();
  await page.getByRole('button', { name: '保存自动备份设置' }).click();
  await expect.poll(() => saved?.openopq).toBe(true);
  await boxes.first().uncheck();
  await page.getByRole('button', { name: '立即备份到服务器' }).click();
  await expect.poll(() => manual?.openopq).toBe(false);
  expect(manual.coreDatabase).toBe(true);
  await expect(boxes.last()).toBeChecked();
  available = false;
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /核心数据库/ }).first()).toBeVisible();
  await expect(boxes).toHaveCount(0);
});
