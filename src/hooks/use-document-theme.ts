import { useEffect, useState } from 'react';
import { syncNativeTheme } from '@/lib/app-bridge';
import { applyDocumentTheme, prefersDarkScheme, subscribePreferredColorScheme, themeIsDark } from '@/lib/document-theme';
import { refreshActiveSkin, useLockedMode } from '@/skin/active';
import { syncSkinPulses } from '@/skin/motion';
import { trackPointer } from '@/skin/pointer';
import { zustandAppStore } from '@/store/app-store';

const NATIVE_UIMODE = 'dicenext-uimode';

export function useDocumentTheme(): void {
  const preference = zustandAppStore((state) => state.theme);
  const theme = useLockedMode() ?? preference;
  const [hydrated, setHydrated] = useState(() => zustandAppStore.persist.hasHydrated());

  useEffect(() => {
    if (zustandAppStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return zustandAppStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  useEffect(() => { void refreshActiveSkin(); }, []);
  useEffect(() => syncSkinPulses(document), []);
  useEffect(() => trackPointer(document), []);

  useEffect(() => {
    if (!hydrated) return;
    const apply = (prefersDark?: boolean) => {
      const resolved = prefersDark ?? prefersDarkScheme();
      applyDocumentTheme(theme, document.documentElement, resolved);
      syncNativeTheme(theme, themeIsDark(theme, resolved));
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
