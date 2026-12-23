import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import type { ThemePreference } from '@/lib/document-theme';

const FILES: Record<ThemePreference, { dark: string; light: string }> = {
  dark: { light: './theme-icons/dark.svg', dark: './theme-icons/dark-white.svg' },
  light: { light: './theme-icons/light.svg', dark: './theme-icons/light-white.svg' },
  system: { light: './theme-icons/system.svg', dark: './theme-icons/system-white.svg' },
};

export function ThemeIcon({ mode, className }: { mode: ThemePreference; className?: string }) {
  const files = FILES[mode];
  return (
    <span data-skin-icon style={{ '--skin-icon': `url(${files.light})` } as CSSProperties} className={cn('relative inline-flex h-4 w-4 shrink-0', className)}>
      <img src={files.light} alt="" draggable={false} className="h-full w-full object-contain dark:hidden in-[.bg-primary]:hidden" />
      <img src={files.dark} alt="" draggable={false} className="hidden h-full w-full object-contain dark:block in-[.bg-primary]:block" />
    </span>
  );
}
