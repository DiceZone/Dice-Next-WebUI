/**
 * 附加样式表（web.css），只有 WebUI 使用。
 *
 * 由浏览器解析后逐条重新写出，只保留普通样式与动画；凡是可能向外部发出请求的内容
 * 都会去掉，因此皮肤无法借样式表把页面内容传出去。
 */
const REQUESTS = /url\(|image-set\(|image\(|cross-fade\(|element\(|src\(|paint\(/i;
const LOCAL_IMAGE = /url\(\s*(["']?)(images\/[A-Za-z0-9._-]+)\1\s*\)/g;

export function cleanCss(text: string, assetUrl: (path: string) => string): { css: string; removed: string[] } {
  if (!text.trim()) return { css: '', removed: [] };
  const removed: string[] = [];
  let sheet: CSSStyleSheet;
  // 较旧的浏览器没有这个构造函数；此时不使用附加样式。
  try { sheet = new CSSStyleSheet(); } catch { return { css: '', removed: ['web.css'] }; }
  if (/@import/i.test(text)) removed.push('@import');
  sheet.replaceSync(text.replace(/@import[^;]*;?/gi, ''));

  const declarations = (style: CSSStyleDeclaration): string => {
    const list: string[] = [];
    for (const name of style) {
      const raw = style.getPropertyValue(name).trim();
      const value = raw.replace(LOCAL_IMAGE, (_, _quote, path: string) => assetUrl(path));
      // 自订变量会保留作者写的原文，用反斜线可以拼出被禁止的写法。
      if (REQUESTS.test(value) || value.includes('\\')) { removed.push(`${name}: ${raw.slice(0, 80)}`); continue; }
      list.push(`${name}:${value}${style.getPropertyPriority(name) ? '!important' : ''}`);
    }
    return list.join(';');
  };
  const write = (rules: CSSRuleList): string => Array.from(rules).map((rule) => {
    if (rule instanceof CSSStyleRule) return `${rule.selectorText}{${declarations(rule.style)};${rule.cssRules?.length ? write(rule.cssRules) : ''}}`;
    if (rule instanceof CSSMediaRule) return `@media ${rule.conditionText}{${write(rule.cssRules)}}`;
    if (rule instanceof CSSSupportsRule) return `@supports ${rule.conditionText}{${write(rule.cssRules)}}`;
    if (rule instanceof CSSKeyframesRule) return `@keyframes ${CSS.escape(rule.name)}{${write(rule.cssRules)}}`;
    if (rule instanceof CSSKeyframeRule) return `${rule.keyText}{${declarations(rule.style)}}`;
    // 嵌套规则之后的普通声明。
    if (rule.constructor.name === 'CSSNestedDeclarations') return declarations((rule as CSSStyleRule).style);
    removed.push(rule.cssText.slice(0, 80));
    return '';
  }).filter(Boolean).join('\n');
  return { css: write(sheet.cssRules), removed };
}
