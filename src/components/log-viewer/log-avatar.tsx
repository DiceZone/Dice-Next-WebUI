import { useState } from 'react';
import { create } from 'zustand';
import { cn } from '@/lib/utils';

const KEY = 'dn-log-avatars';
/** 保存的头像边长。 */
export const AVATAR_SIZE = 128;

function load(): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return saved && typeof saved === 'object' ? Object.fromEntries(Object.entries(saved)
      .filter(([, value]) => typeof value === 'string' && value.startsWith('data:image/'))) : {};
  } catch {
    return {};
  }
}

/** 自己上传的头像，按账号保存在当前浏览器，不会上传。 */
export const useCustomAvatars = create<{ avatars: Record<string, string>; save: (account: string, image: string | null) => boolean }>()(
  (set, get) => ({
    avatars: load(),
    save(account, image) {
      const { [account]: _old, ...rest } = get().avatars;
      const avatars = image ? { ...rest, [account]: image } : rest;
      try {
        localStorage.setItem(KEY, JSON.stringify(avatars));
      } catch {
        return false;
      }
      set({ avatars });
      return true;
    },
  }),
);

/** QQ 号；其他平台或认不出平台的账号为 null。 */
const qqNumber = (account: string) => /^(?:QQ:)?([1-9]\d{4,11})$/.exec(account.trim())?.[1] ?? null;

/** 名字里第一个字母、数字或文字，跳过开头的符号。 */
function initial(name: string): string {
  const chars = [...name.trim()];
  return chars.find((char) => /[\p{L}\p{N}]/u.test(char)) ?? chars[0] ?? '?';
}

/** 角色头像：自己上传的 → QQ 头像 → 名字首字配角色颜色。 */
export function LogAvatar({ account, name, color, className }: { account: string; name: string; color: string; className?: string }) {
  const custom = useCustomAvatars((state) => state.avatars[account]);
  const [failed, setFailed] = useState('');
  const qq = qqNumber(account);
  const source = custom ?? (qq ? `https://q1.qlogo.cn/g?b=qq&nk=${qq}&s=100` : '');
  return <span aria-hidden="true" className={cn('inline-flex size-9 shrink-0 select-none items-center justify-center overflow-hidden rounded-full text-sm font-semibold', className)}
    style={{ color, backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)` }}>
    {source && source !== failed
      ? <img key={source} src={source} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setFailed(source)} />
      : initial(name)}
  </span>;
}
