import type { ImgHTMLAttributes } from 'react';
import i18n from 'i18next';
import { cn } from '@/lib/utils';

// Vite base 固定为 './'。这里写死相对路径，避免 Node 把组件当脚本执行时碰到 import.meta。
const platformIcon = (name: string) => `./platform-icons/${name}`;

const PLATFORM_META: Record<string, { label: string; icon: string; localized?: boolean }> = {
  onebot_v11: { label: 'QQ / OneBot', icon: platformIcon('onebot.svg') },
  milky: { label: 'Milky', icon: platformIcon('milky.svg') },
  qq_official: { label: 'platforms.qq_official', localized: true, icon: platformIcon('qq-official.svg') },
  discord: { label: 'Discord', icon: platformIcon('discord.svg') },
  kook: { label: 'KOOK', icon: platformIcon('kook.svg') },
  openopq: { label: 'platforms.openopq', localized: true, icon: platformIcon('onebot.svg') },
};

const PLATFORM_ALIASES: Record<string, string> = {
  qq: 'onebot_v11',
  onebot: 'onebot_v11',
  onebot11: 'onebot_v11',
  'onebot-v11': 'onebot_v11',
  qqofficial: 'qq_official',
  'qq-official': 'qq_official',
};

export function normalizePlatform(platform?: string | null): string {
  const value = String(platform || '').trim().toLowerCase();
  return PLATFORM_ALIASES[value] || value;
}

export function platformLabel(platform?: string | null): string {
  const normalized = normalizePlatform(platform);
  const known = PLATFORM_META[normalized];
  if (known) return known.localized ? i18n.t(known.label) : known.label;
  return platform || i18n.t('platforms.unknown');
}

type PlatformIconProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & {
  platform?: string | null;
  alt?: string;
};

export function PlatformIcon({ platform, className, alt, title, ...props }: PlatformIconProps) {
  const meta = PLATFORM_META[normalizePlatform(platform)];
  if (!meta) return null;
  return (
    <img
      src={meta.icon}
      alt={alt ?? ''}
      title={title ?? platformLabel(platform)}
      className={cn('inline-block h-4 w-4 shrink-0 object-contain', className)}
      draggable={false}
      {...props}
    />
  );
}

export function PlatformAccount({
  platform,
  account,
  className,
}: {
  platform?: string | null;
  account?: string | null;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <PlatformIcon platform={platform} />
      <span className="truncate">{account || '—'}</span>
    </span>
  );
}
