export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_TRANSITION_MS = 450;
const THEME_READY_ATTR = 'data-theme-ready';
const THEME_TRANSITION_CLASS = 'theme-transitioning';

type ThemeRoot = {
  classList: {
    toggle(token: string, force?: boolean): unknown;
    contains?(token: string): boolean;
    add?(...tokens: string[]): void;
    remove?(...tokens: string[]): void;
  };
};

export function prefersDarkScheme(
  media: Pick<MediaQueryList, 'matches'> = window.matchMedia('(prefers-color-scheme: dark)'),
): boolean {
  return media.matches;
}

/** Header/menu cycle: invert away from system, then the other explicit theme, then back to follow-system. */
export function nextTheme(current: ThemePreference, prefersDark: boolean): ThemePreference {
  if (current === 'system') return prefersDark ? 'light' : 'dark';
  if (current === 'light') return 'dark';
  return 'system';
}

export function themeIsDark(theme: ThemePreference, prefersDark: boolean): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return prefersDark;
}

function allowThemeMotion(): boolean {
  try {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

let cssTransitionTimer = 0;

export function applyDocumentTheme(
  theme: ThemePreference,
  root: ThemeRoot = document.documentElement,
  prefersDark = prefersDarkScheme(),
): void {
  const dark = themeIsDark(theme, prefersDark);
  const apply = () => {
    root.classList.toggle('dark', dark);
  };

  if (typeof document === 'undefined' || root !== document.documentElement) {
    apply();
    return;
  }

  const html = document.documentElement;
  if (!html.hasAttribute(THEME_READY_ATTR)) {
    apply();
    html.setAttribute(THEME_READY_ATTR, '');
    return;
  }
  if (html.classList.contains('dark') === dark) return;
  if (!allowThemeMotion()) {
    apply();
    return;
  }

  const doc = document as Document & {
    startViewTransition?: (update: () => void) => { ready?: Promise<unknown> };
  };
  if (typeof doc.startViewTransition === 'function') {
    try {
      const transition = doc.startViewTransition(apply);
      transition?.ready?.catch(() => apply());
    } catch {
      apply();
      return;
    }
    // Apply immediately so the class is current even if the transition callback is deferred
    // (headless Chromium with color-scheme: dark can skip or delay it).
    apply();
    return;
  }

  html.classList.add(THEME_TRANSITION_CLASS);
  apply();
  window.clearTimeout(cssTransitionTimer);
  cssTransitionTimer = window.setTimeout(() => {
    html.classList.remove(THEME_TRANSITION_CLASS);
  }, THEME_TRANSITION_MS + 50);
}

export function subscribePreferredColorScheme(onChange: () => void): () => void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = () => onChange();
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }
  mq.addListener(handler);
  return () => mq.removeListener(handler);
}
