import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';

/**
 * Generic words (create, confirm, cancel…) live in `common.*` and are used from there.
 * A page must not reuse another page's word: editing it there would silently change this page.
 */
type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  );
const copy = (language: string) => new Map(flatten(i18n.getResourceBundle(language, 'translation') as Tree));

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'i18n' ? [] : files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

/** Same characters as a generic word, but a different meaning (other languages translate them differently). */
const DISTINCT = new Set([
  'about.phase_error', // one step of the update progress
  'adapters.status_off',
  'ai.npc_on', // state, not the action
  'ai.term_active',
  'global_search.move', // keyboard hint: move the selection
  'groups.bot_off',
  'groups.bot_on',
  'groups.status_locked',
  'image_resources.failed', // looked up by result code
  'image_resources.usages', // where an image is referenced
  'mcp.operation',
  'ruleed.success_builtin',
  'settings.scope_global', // one of the settings scopes
  'sso.field_enabled',
  'visual_editor.markdown.quote',
]);

describe('i18n keys', () => {
  const simplified = copy('zh-Hans');
  const generic = new Set(
    [...simplified].filter(([key]) => key.startsWith('common.')).map(([, text]) => text),
  );
  const sources = files('src').map((path) => [path, readFileSync(path, 'utf8')] as const);

  it('takes generic words from common.*', () => {
    const wrong = sources.flatMap(([path, text]) =>
      [...text.matchAll(/['"`]([a-z]\w*(?:\.\w+)+)['"`]/g)]
        .map((match) => match[1])
        .filter(
          (key) => !key.startsWith('common.') && !DISTINCT.has(key) && generic.has(simplified.get(key) ?? ''),
        )
        .map((key) => `${path}: ${key}`),
    );
    expect(wrong).toEqual([]);
  });

  it('has every key the pages ask for', () => {
    const missing = sources.flatMap(([path, text]) =>
      [...text.matchAll(/(?<![\w.])t\(\s*['"]([a-z]\w*(?:\.\w+)+)['"]\s*[,)]/g)]
        .map((match) => match[1])
        .filter((key) => !i18n.exists(key, { lng: 'zh-Hans', count: 1 }))
        .map((key) => `${path}: ${key}`),
    );
    expect(missing).toEqual([]);
  });

  it('does not name a particular OneBot implementation', () => {
    for (const language of ['zh-Hans', 'zh-Hant', 'en', 'ja']) {
      expect(
        [...copy(language)].filter(([, text]) => /napcat|llonebot|lagrange|go-cqhttp/i.test(text)),
      ).toEqual([]);
    }
  });
});
