import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDocumentTheme, nextTheme, themeIsDark } from '../../src/lib/document-theme';

function mediaQuery(matches: boolean) {
  return (query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce') ? matches : false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  });
}

describe('document theme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-theme-ready');
    document.documentElement.classList.remove('dark', 'theme-transitioning');
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  it('inverts away from system, then returns to follow-system', () => {
    expect(nextTheme('system', true)).toBe('light');
    expect(nextTheme('system', false)).toBe('dark');
    expect(nextTheme('light', true)).toBe('dark');
    expect(nextTheme('dark', false)).toBe('system');
  });

  it('follows the OS only while the preference is system', () => {
    expect(themeIsDark('system', true)).toBe(true);
    expect(themeIsDark('system', false)).toBe(false);
    expect(themeIsDark('light', true)).toBe(false);
    expect(themeIsDark('dark', false)).toBe(true);
  });

  it('toggles the root dark class from the resolved preference', () => {
    const classList = {
      tokens: new Set<string>(),
      toggle(name: string, force?: boolean) {
        if (force) this.tokens.add(name);
        else this.tokens.delete(name);
      },
    };
    const root = { classList };
    applyDocumentTheme('system', root, true);
    expect(classList.tokens.has('dark')).toBe(true);
    applyDocumentTheme('light', root, true);
    expect(classList.tokens.has('dark')).toBe(false);
  });

  it('cross-fades after the first document paint', () => {
    const startViewTransition = vi.fn((update: () => void) => {
      update();
      return { finished: Promise.resolve() };
    });
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: startViewTransition,
    });
    vi.stubGlobal('matchMedia', mediaQuery(false));

    applyDocumentTheme('light', document.documentElement, false);
    expect(startViewTransition).not.toHaveBeenCalled();
    expect(document.documentElement.hasAttribute('data-theme-ready')).toBe(true);

    applyDocumentTheme('dark', document.documentElement, false);
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    applyDocumentTheme('dark', document.documentElement, false);
    expect(startViewTransition).toHaveBeenCalledTimes(1);
  });

  it('applies the class even if startViewTransition defers the update', () => {
    const startViewTransition = vi.fn(() => ({ ready: new Promise(() => {}) }));
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: startViewTransition,
    });
    vi.stubGlobal('matchMedia', mediaQuery(false));

    applyDocumentTheme('light', document.documentElement, false);
    applyDocumentTheme('dark', document.documentElement, false);
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('skips the cross-fade when the user prefers reduced motion', () => {
    const startViewTransition = vi.fn((update: () => void) => update());
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: startViewTransition,
    });
    vi.stubGlobal('matchMedia', mediaQuery(true));

    applyDocumentTheme('light', document.documentElement, false);
    applyDocumentTheme('dark', document.documentElement, false);
    expect(startViewTransition).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
