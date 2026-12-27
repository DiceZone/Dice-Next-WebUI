import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import vectors from '../../skins/vectors.json';
import shapes from '../../skins/shapes.json';
import {
  SKIN_STORAGE_KEY,
  SKIN_STYLE_ID,
  lockedMode,
  refreshActiveSkin,
  useActiveSkin,
} from '../../src/skin/active';
import { builtinSkins, compileBuiltin } from '../../src/skin/builtin';
import routes from '../../src/routes/route-manifest.json';
import { compileSkin, pageNameMarks, skinExtras } from '../../src/skin/compile';
import * as draw from '../../src/skin/draw';
import {
  BORDER_FIELDS,
  EFFECT_FIELDS,
  type EditablePart,
  type Field,
  frameFields,
  GRADIENT_FIELDS,
  LABEL_FIELDS,
  MARK_FIELDS,
  motionFields,
  partSpec,
  SHADOW_FIELDS,
  showState,
  SIGN_FIELDS,
  textureFields,
} from '../../src/skin/edit';
import { skinEditorCopy } from '../../src/i18n/skin-editor';
import { pageName, pageNameStyle } from '../../src/skin/page-name';
import { PAGE_NAMES } from '../../src/skin/product';
import { drawableText } from '../../src/skin/assets';
import { parseSkin } from '../../src/skin/parse';
import { skinPart } from '../../src/skin/part';
import {
  DEFAULT_COLORS,
  MOTION_OFF,
  SKIN_PAGES,
  SKIN_PARTS,
  SKIN_STATES,
  SPINNERS,
  effectsOf,
  FRAMES,
  motionsOf,
  type Skin,
  type SkinMotion,
} from '../../src/skin/spec';

/** 测试用的自带图形与字体。 */
const assets = {
  shapes: {
    plate: { width: 4000, path: 'M200 0L3800 0Q4000 0 4000 500L3800 1000L200 1000L0 500Z' },
    ring: { width: 1000, path: 'M50 500C50 0 950 0 950 500', line: 100 },
  },
  fonts: { mine: { A: '700 M0 1000L350 0L700 1000Z', 骰: '1000 M0 0L1000 0L1000 1000Z', ' ': '300' } },
};
const skinOf = (parts: unknown, colors: unknown = { light: {}, dark: {} }): Skin => {
  const { skin } = parseSkin({ format: 1, id: 'test', name: 'test', colors, parts, ...assets });
  if (!skin) throw new Error('skin rejected');
  return skin;
};
/** 取出含有某个选择器的规则正文。 */
const rulesFor = (css: string, selector: string) =>
  css
    .split('\n')
    .filter((line) => line.slice(0, line.indexOf('{')).includes(selector))
    .join('\n');

describe('skin manifest', () => {
  it.each(vectors.cases.map((item) => [item.name, item] as const))(
    'matches the shared vector: %s',
    (_name, item) => {
      expect(JSON.parse(JSON.stringify(parseSkin(item.input)))).toEqual(item.output);
    },
  );

  it('exports the current part list to the App', () => {
    expect(vectors.spec).toEqual(
      JSON.parse(JSON.stringify({ states: SKIN_STATES, colors: DEFAULT_COLORS, parts: SKIN_PARTS })),
    );
  });

  it('accepts every built-in skin without any warning', () => {
    const files = import.meta.glob<unknown>('../../skins/*/skin.json', { eager: true, import: 'default' });
    expect(Object.keys(files).length).toBeGreaterThan(0);
    for (const file of Object.values(files)) expect(parseSkin(file).issues).toEqual([]);
    expect(builtinSkins.map((skin) => skin.id).sort()).toEqual(
      Object.keys(files)
        .map((path) => path.split('/').at(-2))
        .sort(),
    );
    for (const skin of builtinSkins)
      expect(Object.keys(skin.name).sort()).toEqual(['en', 'ja', 'zh-Hans', 'zh-Hant']);
    // 字宽留给皮肤作者调整，内置皮肤保持字形原本的比例。
    expect(JSON.stringify([files, shapes])).not.toContain('"stretch"');
  });

  it('rests on the color of the effect when effects are stopped', () => {
    const css = compileBuiltin('street')!.css;
    const still = [...css.matchAll(/:where\(html\[data-skin-still\] \*\)\{([^}]*)\}/g)].map(
      (match) => match[1],
    );
    expect(still).toContain('background-color:#9BCD00FF');
    expect(still).toContain('--dn-face:#9BCD00FF');
    expect(still).toContain('--dn-rest:#9BCD00FF');
    // 播放时，按住的外圈仍从焦点色开始变化。
    expect(css.match(/--dn-rest/g)).toHaveLength(3);
    expect(still.some((body) => body.startsWith('outline:none;'))).toBe(true);
  });

  it('documents every part', () => {
    const spec = readFileSync('skins/SPEC.md', 'utf8');
    for (const part of Object.keys(SKIN_PARTS)) {
      const [group, item] = part.split('.');
      expect(
        spec.includes(`\`${part}\``) || (spec.includes(`\`${group}.`) && spec.includes(`\`.${item}\``)),
        part,
      ).toBe(true);
    }
  });

  it('rejects anything that is not an object', () => {
    for (const input of [null, 1, 'x', [], undefined]) expect(parseSkin(input).skin).toBeNull();
  });
});

describe('skin stylesheet', () => {
  it('keeps street interactions in sync across the panel, login and dialogs', () => {
    const street = compileBuiltin('street')!;
    expect(street.modes).toEqual(['dark']);
    expect(builtinSkins.find((skin) => skin.id === 'street')?.name).toMatchObject({
      'zh-Hans': '潮酷',
      'zh-Hant': '潮酷',
    });
    for (const part of ['page', 'login', 'dialog'] as const) {
      expect(street.effects?.[part]?.[0].kind).toBe('bands');
    }
    // 弹窗里的图形比页面大得多。
    const sizes = (['page', 'dialog'] as const).map((part) => {
      const effect = street.effects![part]![0];
      return effect.kind === 'bands' ? effect.size : 0;
    });
    expect(sizes[1]).toBeGreaterThan(sizes[0] * 2);
    expect(street.css).toContain('@keyframes dn-bands{');
    expect(street.css).toContain('dn-skin-tint');
    expect(street.css).toMatch(/\[data-skin="tabs"\]:not\(#_\)\[data-tabs-fit\]\{overflow:visible\}/);
    // 竖排选项卡与导航项只变色，不倾斜也不缩放；竖排的两端各有一个带三角形的圆头。
    expect(street.css).not.toContain('skewX(');
    const plates = street.css.split('}').filter((rule) => rule.includes('animation:dn-skin-tab'));
    expect(plates.length).toBeGreaterThan(0);
    for (const rule of plates) expect(rule).toContain('[data-skin="tabs.item"]');
    expect(street.css).not.toMatch(/\[data-skin="nav\.item"\][^{}]*::before\{[^}]*animation/);
    expect(street.css).toMatch(/\[aria-orientation="vertical"\]::before,[^{}]*::after\{[^}]*position:sticky/);
    // 横排的底板由一条轮廓画出，靠边的一侧为圆角；缩到最小时为原尺寸，不会小于轨道。
    expect(street.css).toContain('@keyframes dn-skin-tab{from{scale:var(--dn-grow)}to{scale:1 1;');
    expect(street.css).toContain('--dn-grow:1.06 1.1;');
    for (const name of ['middle', 'first', 'last', 'only']) {
      expect(street.css).toContain(`--dn-${name}:polygon(`);
      expect(street.css).toContain(`clip-path:var(--dn-${name})`);
    }
    expect(street.css).not.toContain(':first-child::before{border-top-left-radius:22px');
    expect(street.css).not.toContain(':last-child::before{border-top-right-radius:22px');
    expect(shapes.bands.groups).toHaveLength(2);
    expect(street.names?.[0].mark).toMatchObject({ kind: 'text', stretch: 1, color: '#CECECEFF' });
    expect(street.css).toContain('padding-right:calc(min(var(--skin-page-dark-0-width');
    expect(street.css).toContain('dn-skin-rim');
    expect(street.css).toContain('dn-skin-drive');
    // 过场、标记、按钮英文与弹窗内容区由元件绘制，按需启用。
    expect(street).toMatchObject({ sweep: 0.8, signs: ['new', 'alert'], words: true, dialogBody: true });
    for (const name of ['dn-sweep-in', 'dn-skin-hop', 'dn-skin-squash', 'dn-skin-march'])
      expect(street.css).toContain(`@keyframes ${name}{`);
    expect(street.css).toMatch(/\[data-skin="overlay"\][^{}]*\{[^}]*backdrop-filter:blur\(5px\)/);
    expect(street.effects?.page?.some((effect) => (effect.kind as string) === 'sweep')).toBe(false);
    const { sweep, signs, words, dialogBody } = compileBuiltin('industrial')!;
    expect([sweep, signs, words, dialogBody]).toEqual([undefined, undefined, undefined, undefined]);
    expect(street.css).toContain('prefers-reduced-motion:no-preference');
    expect(street.css).not.toContain('%MODE%');
    expect(compileBuiltin('industrial')!.css).not.toContain('dn-skin-tint');
  });
  it('never carries author text into the stylesheet', () => {
    const evil = 'red;}body{display:none}/*';
    const css = compileSkin(
      skinOf(
        {
          card: {
            fill: evil,
            text: evil,
            border: { color: evil, width: evil },
            shape: { style: 'cut', size: evil },
            image: { src: evil, slice: [1, 1, 1, 1] },
            texture: { kind: 'image', src: 'https://example.com/a.png' },
            marks: [{ kind: 'bar', side: evil, color: evil }],
          },
        },
        { light: { primary: evil } },
      ),
    );
    expect(css).not.toContain('display:none}/*');
    expect(css).not.toContain('example.com');
    expect(css).not.toContain(evil);
  });

  it('lets arbitrary skins style navigation independently and drops unsafe typefaces', () => {
    const skin = skinOf({
      brand: {
        text: '#AABBCC',
        accent: '$primary',
        iconSize: 36,
        iconColor: '#887766',
        font: { size: 20, face: 'serif' },
      },
      breadcrumb: { text: '#123456', accent: '#00CCFF', font: { size: 15, face: 'mono' } },
    });
    const css = compileSkin(skin);
    const brand = rulesFor(css, 'data-skin="brand"'),
      breadcrumb = rulesFor(css, 'data-skin="breadcrumb"');
    expect(brand).toContain('color:#AABBCCFF');
    expect(brand).toContain('--skin-logo-size:36px');
    expect(brand).toContain('--skin-logo-tint:#887766FF');
    expect(brand).toContain('font-family:Georgia,serif');
    expect(breadcrumb).toContain('font-size:15px');
    expect(breadcrumb).toContain('--skin-nav-accent:#00CCFFFF');
    expect(breadcrumb).not.toContain('--skin-logo');
    expect(compileSkin(skinOf({ brand: { font: { face: 'url(evil)' } } }))).not.toContain('evil');
    expect(compileSkin(skinOf({ topbar: { text: '#EEEEEE' } }))).not.toContain('data-skin="breadcrumb"');
  });

  it('keeps destructive navigation separate from ordinary navigation and actions', () => {
    const seal = builtinSkins.find((skin) => skin.id === 'seal-v1')!;
    const css = compileSkin(seal);
    expect(seal.colors.light.destructive).toBe('#DB2828FF');
    expect(seal.parts['nav.item']?.light.states.selected?.text).toBe('#FCD34DFF');
    const quit = rulesFor(css, 'data-skin="nav.destructive"');
    expect(quit).toContain('background-color:#BA3430FF');
    expect(quit).toContain('color:#FFFFFFFF');
    expect(rulesFor(css, 'data-skin="nav.item"')).not.toContain('#BA3430FF');
    expect(rulesFor(css, 'data-skin="button.destructive"')).toContain('background-color:#DB2828FF');
    const legacy = skinOf({ 'nav.item': { text: '#123456' } });
    expect(legacy.parts['nav.destructive']).toBeUndefined();
    expect(compileSkin(legacy)).not.toContain('data-skin="nav.destructive"');
  });

  it('keeps colors chosen by a page', () => {
    const css = compileSkin(
      skinOf({
        'button.ghost': {
          fill: '#111111',
          text: '#222222',
          border: { color: '#333333' },
          shape: { style: 'round', size: 3 },
        },
      }),
    );
    expect(rulesFor(css, 'button.ghost"]:not(#_):not([data-skin-own~="text"])')).toContain('color:#222222FF');
    expect(rulesFor(css, 'button.ghost"]:not(#_):not([data-skin-own~="bg"])')).toContain(
      'background-color:#111111FF',
    );
    expect(css).toMatch(/button\.ghost"\]:not\(#_\)\{border-radius:3px/);
  });

  it('writes one rule when light and dark agree, and two when they differ', () => {
    const css = compileSkin(
      skinOf({ card: { text: '#123456' }, dialog: { text: { light: '#111111', dark: '#EEEEEE' } } }),
    );
    expect(rulesFor(css, 'data-skin="card"')).not.toContain('html');
    expect(rulesFor(css, 'data-skin="dialog"').split('\n')).toHaveLength(2);
  });

  it('clears a gradient when a state uses a plain color', () => {
    const css = compileSkin(
      skinOf({
        'button.primary': {
          fill: { from: '#000000', to: '#FFFFFF' },
          states: { hover: { fill: '#FF0000' } },
        },
      }),
    );
    expect(rulesFor(css, ':hover')).toContain('background-image:none');
  });

  it('orders states from hover to disabled', () => {
    const states = Object.fromEntries(
      ['disabled', 'pressed', 'focus', 'hover'].map((state) => [state, { text: '#111111' }]),
    );
    const css = compileSkin(skinOf({ 'button.primary': { text: '#000000', states } }));
    const at = [':hover', ':active', ':focus-visible', ':disabled'].map((state) => css.lastIndexOf(state));
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('draws the focus outline inside a cut shape', () => {
    expect(compileSkin(skinOf({ button: { shape: { style: 'cut', size: 8 } } }))).toContain(
      'outline:2px solid currentColor',
    );
    expect(compileSkin(skinOf({ button: { shape: { style: 'round', size: 8 } } }))).not.toContain(
      'outline:2px',
    );
  });
});

describe('page names', () => {
  it('names every page with letters that can be drawn', () => {
    for (const { path } of routes) {
      const name = PAGE_NAMES[path];
      expect(name, path).toBeTruthy();
      expect(drawableText(name), path).toBe(name);
      // 页码取自这份清单，漏填时会没有编号。
      expect(SKIN_PAGES, path).toContain(name);
    }
  });

  it('falls back to the parent page', () => {
    expect(pageName('/ai/unknown')).toBe(PAGE_NAMES['/ai']);
    expect(pageName('/nowhere')).toBe(PAGE_NAMES['/']);
    expect(pageName('/')).toBe(PAGE_NAMES['/']);
  });

  it('leaves the image to the page header and only fixes its place', () => {
    const skin = skinOf({
      'page.header': { marks: [{ kind: 'text', text: '{page}', at: 'tr', size: 50, x: 4 }] },
    });
    const [light, dark] = pageNameMarks(skin);
    expect([light.variable, dark.variable]).toEqual(['--skin-page-light-0', '--skin-page-dark-0']);
    const css = compileSkin(skin);
    expect(css).toContain('var(--skin-page-light-0,none)');
    expect(css).toContain('var(--skin-page-dark-0-size,0 0)');
    expect(css).toContain('min-height:max(var(--skin-page-light-0-height,min(50px,10vw)))');
    // 位置与实际绘制时一致。
    expect(css).toContain(draw.textLayer(light.mark, 'OVERVIEW')[1]);
    expect(draw.textLayer(light.mark, 'STATISTICS')[2]).not.toBe(draw.textLayer(light.mark, 'HELP')[2]);
  });

  it('reserves as much height as the page name takes on a narrow screen', () => {
    const skin = skinOf({
      'page.header': { marks: [{ kind: 'text', text: '{page}', at: 'tr', size: 50 }] },
    });
    const height = (name: string) =>
      pageNameStyle(pageNameMarks(skin), name, draw)['--skin-page-light-0-height'];
    const vw = (name: string) => Number.parseFloat(height(name).split(',')[1]);
    expect(height('HELP')).toMatch(/^min\(50px,[\d.]+vw\)$/);
    // 较短的名称缩小得少，需要更多高度。
    expect(vw('HELP')).toBeGreaterThan(vw('PERMISSIONS'));
  });

  it('starts the description below the page number on a narrow screen', () => {
    const compiled = compileSkin(
      skinOf({ 'page.header': { marks: [{ kind: 'index', at: 'tr', size: 80 }] } }),
    );
    const narrow = compiled.split('@media (max-width:639px)').slice(1);
    expect(narrow).toHaveLength(2);
    for (const rule of narrow)
      expect(rule).toMatch(
        /^\{[^{]*>:first-child\{padding-right:[^;]+;min-height:var\(--skin-page-(light|dark)-0-height,/,
      );
    const left = compileSkin(skinOf({ 'page.header': { marks: [{ kind: 'index', at: 'tl', size: 80 }] } }));
    expect(left).not.toContain('>:first-child{padding-right');
  });

  it('draws nothing in the header without a page name', () => {
    expect(compileSkin(skinOf({ 'page.header': { fill: '#111111' } }))).not.toContain('min-height');
  });
});

describe('login page, loading and motion', () => {
  const login = { fill: '#101010', marks: [{ kind: 'index', at: 'bl', size: 100 }] };
  const moving = {
    page: { texture: { kind: 'grid', color: '#111111' }, effects: [{ kind: 'drift' }] },
    'button.primary': { motion: { kind: 'wipe' }, states: { hover: { fill: '#222222' } } },
  };

  it('reports whether there is anything to stop', () => {
    expect(skinExtras(skinOf({ card: { fill: '#111111' } }))).toEqual({
      names: [],
      effects: {},
      motion: false,
    });
    expect(skinExtras(skinOf(moving)).motion).toBe(true);
    // 没有可以移动的底纹时，drift 不起作用。
    expect(skinExtras(skinOf({ page: { effects: [{ kind: 'drift' }] } })).motion).toBe(false);
  });

  it('keeps the page color when none of its effects can play', () => {
    const css = compileSkin(skinOf({ page: { fill: '#101010', effects: [{ kind: 'drift' }] } }));
    expect(rulesFor(css, 'data-skin="page"')).toContain('#101010FF');
    expect(css).not.toContain('data-skin-backdrop="page"');
  });

  it('restyles scrollbars only when the skin asks for it', () => {
    expect(compileSkin(skinOf({ card: { fill: '#111111' } }))).not.toContain('scrollbar');
    const css = compileSkin(
      skinOf({
        scrollbar: {
          fill: '#112233',
          shape: { style: 'round', size: 3 },
          thickness: 8,
          states: { hover: { fill: '#445566' } },
        },
      }),
    );
    expect(css).toContain('::-webkit-scrollbar{width:8px;height:8px}');
    expect(css).toContain('::-webkit-scrollbar-thumb{background-color:#112233FF;border-radius:3px}');
    expect(css).toContain('::-webkit-scrollbar-thumb:hover{background-color:#445566FF;border-radius:3px}');
  });

  it('repeats the moving letters without a gap', () => {
    const css = compileSkin(skinOf({ page: { effects: [{ kind: 'marquee', text: 'GO', speed: 10 }] } }));
    const width = Number(/background-size:(\d+)px \d+px/.exec(css)?.[1]);
    expect(css).toContain(`{to{transform:translate(${-width}px,0px)}}`);
    expect(css).toContain(`dn-skin-marquee-page ${width / 10}s linear infinite`);
    expect(css).toContain(`inset:0 ${-width}px 0 0`);
    // 登录页没有顶栏，不会设置这个变量。
    expect(css).toContain('background-position:0 calc(100% + var(--topbar-under,0px)*0)');
  });

  it('draws the marks above the effects', () => {
    const css = compileSkin(skinOf({ login: { ...login, effects: [{ kind: 'figure' }] } }));
    expect(css).toMatch(/\[data-skin-backdrop="login"\][^{]*::after\{[^}]*--skin-login-index/);
    expect(rulesFor(css, 'data-skin="login"')).not.toContain('--skin-login-index,');
  });

  it('lets the page pass behind the top bar only when the skin asks for it', () => {
    const under = '--topbar-under:var(--topbar-height)';
    expect(compileSkin(skinOf({ topbar: { fill: '#111111' } }))).not.toContain(under);
    const glass = skinOf({ topbar: { states: { scrolled: { fill: '#11111180', blur: 9 } } } });
    expect(compileSkin(glass)).toContain(under);
    expect(compileSkin(glass)).toContain('backdrop-filter:blur(9px)');
    expect(skinExtras(glass).motion).toBe(true);
    expect(compileSkin(showState(glass, 'topbar', 'scrolled'))).toContain(under);
  });

  it('plays motion only while effects are allowed', () => {
    const css = compileSkin(skinOf(moving));
    expect(css).toContain(
      `html[${MOTION_OFF}] [data-skin-backdrop]>*{animation-play-state:paused!important}`,
    );
    for (const line of css.split('\n').filter((rule) => rule.includes('background-size:100% 100%')))
      expect(line).toContain(MOTION_OFF);
    expect(compileSkin(skinOf({ card: { fill: '#111111' } }))).not.toContain(MOTION_OFF);
  });

  it('leaves the stacking of text fields alone, so an icon placed before one stays visible', () => {
    const css = compileSkin(skinOf({ input: { motion: { kind: 'pop' } } }));
    expect(css).toContain(
      '[data-skin="input"]:where(:not(input,textarea)){position:relative;isolation:isolate}',
    );
    expect(css).not.toContain('[data-skin="input"]{position:relative');
  });

  it('sets the end of a progress bar apart and dims it only while effects are allowed', () => {
    const bar = (style: string) =>
      compileSkin(
        skinOf({
          progress: { thickness: 8 },
          'progress.bar': { shape: { style, size: 0 }, motion: { kind: 'tip' } },
        }),
      )
        .split('\n')
        .filter((line) => line.includes('"progress.bar"'));
    const mask = (style: string) => bar(style).find((line) => line.includes('mask:'));
    expect(mask('round')).toContain('linear-gradient(90deg,#000 calc(100% - 7px)');
    // 胶囊形的末端是一个与进度条同高的圆点。
    expect(mask('pill')).toContain('100% 0/8px 100%');
    for (const line of bar('round').filter((rule) => rule.includes('animation:')))
      expect(line).toContain(MOTION_OFF);
  });

  it('draws every kind of loading animation in the colors of the skin', () => {
    for (const spinner of SPINNERS) {
      const css = compileSkin(skinOf({ loading: { text: '#112233', spinner, label: 'LOADING' } }));
      const lines = css.split('\n').filter((line) => line.includes('"loading"'));
      expect(lines.some((line) => line.includes('color:#112233FF'))).toBe(true);
      // 逐字升起的文字由元件绘制，其余画在 ::after 上。
      const drawn = spinner === 'rise' ? '[data-loader]' : '::after{content:"";';
      expect(lines.some((line) => line.includes(drawn))).toBe(true);
      expect(lines.some((line) => line.includes('prefers-reduced-motion'))).toBe(true);
    }
  });

  it('raises the loading letters one by one and lets them leave in the same order', () => {
    const label = { text: 'NOW LOADING', face: 'bold', size: 24, italic: true };
    const skin = skinOf({ loading: { text: '#9BCD00', spinner: 'rise', label } }),
      css = compileSkin(skin);
    expect(skinExtras(skin).loader).toMatchObject({ text: 'NOW LOADING', size: 24 });
    expect(skinExtras(skinOf({ loading: { spinner: 'rise' } })).loader).toBeUndefined();
    // 空格不占一次升起的时间。
    const { paths, height } = draw.loaderLetters(skinExtras(skin).loader!);
    expect(paths).toHaveLength(10);
    // 从正下方升起、停住，再移到正上方；最后一个字母停住之后，第一个字母才开始退场。
    const [, stops] = css.match(/@keyframes dn-skin-rise\{(.*)\}/)!,
      seconds = Number(css.match(/dn-skin-rise ([\d.]+)s/)![1]);
    expect(stops).toContain(`,${height}px)`);
    expect(stops).toContain(`,-${height}px)`);
    const [enter, leave, gone] = [...stops.matchAll(/([\d.]+)%/g)]
      .slice(1)
      .map((match) => (Number(match[1]) / 100) * seconds);
    expect(leave).toBeGreaterThan(9 * 0.07 + enter);
    expect(seconds).toBeGreaterThan(9 * 0.07 + gone);
  });

  it('restyles the login page only when the skin asks for it', () => {
    expect(compileSkin(skinOf({ card: { fill: '#111111' } }))).not.toContain('data-skin="login"]:not(#_){');
    const css = compileSkin(skinOf({ login: { ...login, place: 'right' } }));
    expect(rulesFor(css, 'data-skin="login"')).toContain('#101010FF');
    expect(css).toMatch(/min-width:960px\)\{\[data-skin="login"\][^{]*\{align-items:flex-end/);
  });

  it('gives the login card the look of a card', () => {
    const { parts } = skinOf({
      card: { fill: '#111111', text: '#EEEEEE' },
      'login.card': { fill: '#222222' },
    });
    expect(parts['login.card']?.light.normal).toMatchObject({ fill: '#222222FF', text: '#EEEEEEFF' });
    expect(parts.card?.light.normal.fill).toBe('#111111FF');
  });
});

describe('skin options', () => {
  type Json = Record<string, unknown>;
  const keysOf = (fields: Field[]) => ['kind', ...fields.map(({ key }) => key)];
  const parts = Object.keys(SKIN_PARTS) as (keyof typeof SKIN_PARTS)[];

  it('lets the editor change everything a built-in skin uses', () => {
    const lists: Record<string, (item: Json, part: EditablePart) => string[]> = {
      effects: (item) => keysOf(EFFECT_FIELDS[String(item.kind)].fields),
      marks: (item) => keysOf(MARK_FIELDS[String(item.kind)].fields),
      texture: (item) => keysOf(textureFields(String(item.kind))),
      motion: (item, part) => keysOf(motionFields(part, item.kind as SkinMotion['kind'])),
      frame: (item) => keysOf(frameFields(String(item.kind))),
      label: (_, part) => keysOf(part === 'sign.new' ? SIGN_FIELDS : LABEL_FIELDS),
      fill: () => keysOf(GRADIENT_FIELDS),
      border: () => keysOf(BORDER_FIELDS),
      shadow: () => keysOf(SHADOW_FIELDS),
      shape: () => ['style', 'size'],
      image: () => ['src', 'slice', 'scale'],
      font: () => ['weight', 'spacing', 'upper', 'italic'],
    };
    for (const { id } of builtinSkins) {
      const source = JSON.parse(readFileSync(`skins/${id}/skin.json`, 'utf8')) as {
        parts: Record<EditablePart, Json>;
      };
      for (const [part, look] of Object.entries(source.parts) as [EditablePart, Json][]) {
        const { states, ...normal } = look;
        for (const box of [normal, ...Object.values((states ?? {}) as Record<string, Json>)])
          for (const [property, value] of Object.entries(box)) {
            expect(partSpec(part).allows, `${id} ${part}`).toContain(property);
            for (const item of [value].flat())
              if (item && typeof item === 'object' && !('light' in item || 'dark' in item))
                for (const key of Object.keys(item))
                  expect(lists[property](item as Json, part), `${id} ${part}.${property}`).toContain(key);
          }
      }
    }
  });

  it('offers a field for every option of the effects, motions and frames', () => {
    for (const [kind, { fields, initial }] of Object.entries(EFFECT_FIELDS)) {
      const { page } = skinOf({
        page: { effects: [{ ...initial, lines: ['A'], face: '@mine', shapes: ['@ring'] }] },
      }).parts;
      expect(keysOf(fields).sort(), kind).toEqual(Object.keys(page!.light.normal.effects![0]).sort());
    }
    for (const part of parts)
      for (const kind of SKIN_PARTS[part].allows.includes('motion') ? motionsOf(part) : []) {
        const options = { kind, seconds: 1, speed: 20, grow: 5, face: '@mine' },
          motion = skinOf({ [part]: { motion: options } }).parts[part]!.light.normal.motion!;
        const fields = keysOf(motionFields(part, kind as SkinMotion['kind']));
        for (const key of Object.keys(motion).filter((name) => name !== 'color'))
          expect(fields, `${part} ${kind}`).toContain(key);
        for (const key of fields) expect(Object.keys(motion), `${part} ${kind}`).toContain(key);
      }
    for (const kind of FRAMES) {
      const frame = skinOf({ 'login.card': { frame: { kind, src: 'images/a.png', face: '@mine' } } }).parts[
        'login.card'
      ]!.light.normal.frame!;
      for (const key of keysOf(frameFields(kind))) expect(Object.keys(frame), kind).toContain(key);
    }
  });

  it('names every option in all languages', () => {
    const fields = [...Object.values(EFFECT_FIELDS), ...Object.values(MARK_FIELDS)]
      .flatMap(({ fields }) => fields)
      .concat(
        FRAMES.flatMap(frameFields),
        SIGN_FIELDS,
        LABEL_FIELDS,
        parts.flatMap((part) =>
          motionsOf(part).flatMap((kind) => motionFields(part, kind as SkinMotion['kind'])),
        ),
      );
    for (const copy of Object.values(skinEditorCopy)) {
      for (const field of fields) {
        expect(copy[`field_${('label' in field && field.label) || field.key}`], field.key).toBeTruthy();
        if (field.kind === 'choice' && field.key !== 'rotate')
          for (const option of field.options) expect(copy[`opt_${option}`], option).toBeTruthy();
      }
      for (const name of [...FRAMES, ...parts.flatMap((part) => [...motionsOf(part), ...effectsOf(part)])])
        expect(copy[`opt_${name}`], name).toBeTruthy();
      for (const part of parts)
        for (const property of SKIN_PARTS[part].allows)
          expect(copy[`prop_${property}`], property).toBeTruthy();
    }
  });

  it('follows the options of the page transition', () => {
    const cssOf = (options: object) =>
      compileSkin(
        skinOf({
          page: {
            effects: [{ kind: 'sweep', color: '#112233', next: '#445566', last: '#778899', ...options }],
          },
        }),
      );
    expect(cssOf({})).not.toContain('repeating-linear-gradient');
    expect(
      cssOf({ stripes: 10, angle: 30 }).match(
        /repeating-linear-gradient\(30deg,#(?:112233|445566|778899)FF 0 4\.6px/g,
      ),
    ).toHaveLength(3);
    expect(cssOf({ edge: 'straight' })).toContain('clip-path:none');
    expect(cssOf({ to: 'right' })).toContain('scale:-1 1');
    expect(cssOf({ name: false })).toContain('display:none;animation:dn-sweep-open');
    expect(skinExtras(skinOf({ page: { effects: [{ kind: 'sweep', ink: '#112233' }] } }))).toMatchObject({
      sweep: 0.8,
      sweepInk: '#112233FF',
    });
  });

  it('follows the options of buttons, tabs and the new-version marker', () => {
    const css = compileSkin(
      skinOf({
        'button.primary': { motion: { kind: 'drive', words: false, speed: 16, grow: 0, seconds: 2 } },
        'tabs.item': {
          motion: { kind: 'pop', plate: false, caps: false },
          states: { selected: { fill: '#112233' } },
        },
        'sign.new': { label: 'beta', motion: { kind: 'hop', color: '#445566', next: '#778899', seconds: 3 } },
        'progress.bar': { motion: { kind: 'march', color: '#ABCDEF' } },
      }),
    );
    for (const text of [
      'var(--dn-words-t,2s)',
      '{scale:1 1;z-index:1}',
      'dn-skin-tint 2s ease-in-out',
      '--dn-flash:#445566FF;--dn-flash-next:#778899FF',
      'dn-skin-hop 3s linear',
      '%23ABCDEF',
    ])
      expect(css).toContain(text);
    expect(css).not.toContain('position:sticky');
    expect(css).not.toContain('--dn-middle');
    const extras = skinExtras(
      skinOf({
        'button.primary': { motion: { kind: 'drive', words: false } },
        'sign.new': { label: 'beta' },
      }),
    );
    expect(extras.words).toBeUndefined();
    expect(draw.newSign(extras.signLabel).letters).toHaveLength(4);
  });

  it('draws the login frame only when the skin asks for it', () => {
    const plain = skinOf({ 'login.card': { fill: '#112233' } });
    expect(compileSkin(plain)).not.toContain('data-login-frame');
    expect(skinExtras(plain).frame).toBeUndefined();
    const reel = skinOf({
        'login.card': { frame: { kind: 'reel', text: 'go', src: 'images/a.png', rotate: 12, width: 640 } },
      }),
      css = compileSkin(reel, (path) => `url(${path})`);
    for (const text of ['max-width:640px', 'url(images/a.png)', 'rotate:12deg']) expect(css).toContain(text);
    expect(skinExtras(reel).frame).toEqual({ text: 'GO' });
    expect(compileSkin(skinOf({ 'login.card': { frame: { kind: 'wide' } } }))).toContain(
      '[data-login-cap]{display:none}',
    );
  });
});

describe('skin slots', () => {
  it('records only colors that carry meaning', () => {
    expect(skinPart('card')).toEqual({ 'data-skin': 'card' });
    expect(skinPart(undefined, 'text-destructive')).toEqual({});
    expect(skinPart('input', 'h-9 w-44 text-sm bg-card border-input')).toEqual({ 'data-skin': 'input' });
    expect(skinPart('button.ghost', 'h-8 hover:text-destructive')).toEqual({
      'data-skin': 'button.ghost',
      'data-skin-own': 'text',
    });
    expect(skinPart('card', 'border-dashed bg-primary/5 text-left')).toEqual({
      'data-skin': 'card',
      'data-skin-own': 'bg border',
    });
  });
});

describe('active skin', () => {
  afterEach(() => {
    useActiveSkin.getState().set(null);
    document.documentElement.className = '';
  });

  it('adds one style element, remembers it, and removes both', () => {
    useActiveSkin.getState().set(compileBuiltin('industrial'));
    useActiveSkin.getState().set(compileBuiltin('industrial'));
    expect(document.querySelectorAll(`#${SKIN_STYLE_ID}`)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(SKIN_STORAGE_KEY) ?? 'null').id).toBe('industrial');
    useActiveSkin.getState().set(null);
    expect(document.getElementById(SKIN_STYLE_ID)).toBeNull();
    expect(localStorage.getItem(SKIN_STORAGE_KEY)).toBeNull();
  });

  it('replaces outdated styles and drops a skin that no longer exists', async () => {
    useActiveSkin.getState().set({ id: 'industrial', modes: ['light'], css: 'old{}' });
    await refreshActiveSkin();
    expect(useActiveSkin.getState().skin).toEqual(compileBuiltin('industrial'));
    useActiveSkin.getState().set({ id: 'gone', modes: ['light'], css: 'old{}' });
    await refreshActiveSkin();
    expect(useActiveSkin.getState().skin).toBeNull();
  });

  it('locks the mode only for a single-mode skin', () => {
    expect(lockedMode(null)).toBeNull();
    expect(lockedMode({ id: 'a', css: '', modes: ['light', 'dark'] })).toBeNull();
    expect(lockedMode({ id: 'a', css: '', modes: ['dark'] })).toBe('dark');
  });

  const boot = () => {
    const [, script] = /<script>([\s\S]*?)<\/script>/.exec(readFileSync('index.html', 'utf8')) ?? [];
    new Function(script)();
  };

  it('paints the saved skin before the app starts', () => {
    localStorage.setItem(
      SKIN_STORAGE_KEY,
      JSON.stringify({ id: 'a', modes: ['dark'], css: '.boot{color:red}' }),
    );
    boot();
    expect(document.getElementById(SKIN_STYLE_ID)?.textContent).toBe('.boot{color:red}');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it.each([
    ['/?skin=off', '/'],
    ['/?a=1&skin=off#/settings', '/?a=1#/settings'],
    ['/?skin=off&a=1', '/?a=1'],
    ['/#/settings?skin=off', '/#/settings'],
  ])('returns to the default skin at %s', (from, to) => {
    localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify({ id: 'a', modes: ['light'], css: '.boot{}' }));
    history.replaceState(null, '', from);
    boot();
    expect(document.getElementById(SKIN_STYLE_ID)).toBeNull();
    expect(localStorage.getItem(SKIN_STORAGE_KEY)).toBeNull();
    expect(location.href.slice(location.origin.length)).toBe(to);
    history.replaceState(null, '', '/');
  });
});
