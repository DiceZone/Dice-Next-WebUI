import { useEffect, useState } from 'react';
import { applyDocumentTheme, prefersDarkScheme, subscribePreferredColorScheme } from '@/lib/document-theme';
import { zustandAppStore } from '@/store/app-store';

const NATIVE_UIMODE = 'dicenext-uimode';

export function useDocumentTheme(): void {
  const theme = zustandAppStore((state) => state.theme);
  const [hydrated, setHydrated] = useState(() => zustandAppStore.persist.hasHydrated());

  useEffect(() => {
    if (zustandAppStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return zustandAppStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const apply = (prefersDark?: boolean) => {
      applyDocumentTheme(theme, document.documentElement, prefersDark ?? prefersDarkScheme());
    };
    apply();
    const stopMedia = subscribePreferredColorScheme(() => apply());
    const onNative = (event: Event) => {
      const night = (event as CustomEvent<{ night?: boolean }>).detail?.night;
      apply(typeof night === 'boolean' ? night : undefined);
    };
    window.addEventListener(NATIVE_UIMODE, onNative);
    return () => {
      stopMedia();
      window.removeEventListener(NATIVE_UIMODE, onNative);
    };
  }, [hydrated, theme]);
}
