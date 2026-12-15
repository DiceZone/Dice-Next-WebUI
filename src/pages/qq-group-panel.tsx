import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/state';
import { apiClient, ApiError } from '@/lib/api-client';
import { useCoreTime } from '@/lib/core-time';

interface Scope { path: string; adapterId: string; endpointId: string }
interface BotState {
  member_role?: string; recv_msg_setting?: string; allow_proactive_msg?: boolean;
  admin_permissions?: { permission: string; group_authorized: boolean }[];
}
interface Announcement {
  type: string; content: string; pinned: boolean; publish_time: string;
  publisher_name?: string; publisher_openid?: string; images?: string[]; read_count?: number;
}
interface Page { announces: Announcement[]; next_cursor?: string }

export function qqGroupError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 404 || error.message.includes('unknown section')) return 'unsupported';
    if ([11253, 11254, 40012010].includes(error.code)) return 'denied';
    if (error.code === 40062003) return 'no_recall';
    if (error.code === 40064004) return 'expired';
    if ([40064009, 40064010].includes(error.code)) return 'recalled';
  }
  return 'failed';
}

export async function readQQ<T>({ path, adapterId, endpointId }: Scope, section: string, args: Record<string, string> = {}) {
  const q = new URLSearchParams({ adapterId, endpointId, section, ...args });
  return (await apiClient.get<T>(path + '?' + q, { timeoutMs: 12000 })).data;
}

export function useBotState(scope: Scope, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['qq-group', scope, 'botState'],
    queryFn: () => readQQ<BotState>(scope, 'botState'),
    refetchInterval: (q) => {
      if (!q.state.error) return 15000;
      return qqGroupError(q.state.error) === 'failed' ? 60000 : false;
    },
    retry: false,
  });
}

export function qqGrant(state: BotState | undefined, permission: string) {
  if (state?.member_role === 'member') return false;
  return state?.admin_permissions?.find(item => item.permission === permission)?.group_authorized;
}

export function QQGroupStatus({ scope }: { scope: Scope }) {
  const { t } = useTranslation();
  const bot = useBotState(scope);
  const info = useQuery({
    queryKey: ['qq-group', scope, 'info'],
    queryFn: () => readQQ<{ owner_openid?: string; owner_union_openid?: string }>(scope, 'info'),
  });
  const text = (key: string) => t('qq_group.' + key);
  const flag = (value?: boolean, grant = false) => typeof value !== 'boolean' ? t('common.unknown')
    : grant ? text(value ? 'yes' : 'no') : t(value ? 'common.on' : 'common.off');
  const choice = (value: string | undefined, known: string[]) => value && known.includes(value) ? text(value) : t('common.unknown');
  const row = (label: string, value: string) => (
    <div key={label} className="flex flex-wrap justify-between gap-2 px-4 py-3">
      <dt>{text(label)}</dt><dd className="break-all text-muted-foreground">{value}</dd>
    </div>
  );
  const state = bot.data;
  return <div className="space-y-3 text-sm">
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{text('tips')}</span>
      <Button variant="outline" size="sm" disabled={bot.isFetching || info.isFetching}
        onClick={() => { void bot.refetch(); void info.refetch(); }}>{t('common.refresh')}</Button>
    </div>
    {bot.isPending && <LoadingState className="py-12" />}
    {bot.error ? <p role="alert">{text(qqGroupError(bot.error))}</p> : state && <>
      <dl className="divide-y rounded-lg border">
        {row('role', choice(state.member_role, ['member', 'admin', 'owner']))}
        {row('proactive', flag(state.allow_proactive_msg))}
        {row('scope', choice(state.recv_msg_setting, ['all', 'only_mention', 'mention_and_context']))}
      </dl>
      <h4 className="font-medium">{text('grants')}</h4>
      <dl className="divide-y rounded-lg border">
        {['remove_member','recall_others_message','at_all_members'].map(key =>
          row(key, flag(state.admin_permissions?.find(item => item.permission === key)?.group_authorized, true)))}
      </dl>
    </>}
    <h4 className="font-medium">{text('owner')}</h4>
    {info.error ? <p role="alert">{text(qqGroupError(info.error))}</p> : info.data &&
      <dl className="divide-y rounded-lg border">
        {row('owner_id', info.data.owner_openid || t('common.unknown'))}
        {info.data.owner_union_openid && row('owner_union', info.data.owner_union_openid)}
      </dl>}
  </div>;
}

export function QQAnnouncements({ scope }: { scope: Scope }) {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const feed = useInfiniteQuery({
    queryKey: ['qq-group', scope, 'announces'],
    initialPageParam: '',
    queryFn: async ({ pageParam }) => {
      const page = await readQQ<Page>(scope, 'announces', { cursor: pageParam });
      if (!Array.isArray(page?.announces)) throw new Error('Invalid QQ announcements');
      return page;
    },
    getNextPageParam: (page, _, __, used) => page.next_cursor && !used.includes(page.next_cursor) ? page.next_cursor : undefined,
    retry: false,
  });
  const rows = feed.data?.pages.flatMap((page, index) => page.announces.filter(a => !index || a.type !== 'instruction')) ?? [];
  return <div className="space-y-3 text-sm">
    <div className="flex justify-end">
      <Button variant="outline" size="sm" disabled={feed.isFetching} onClick={() => void feed.refetch()}>{t('common.refresh')}</Button>
    </div>
    {feed.isPending && <LoadingState className="py-12" />}
    {rows.map((a,index) => <article key={index} className="space-y-2 rounded-lg border p-4">
      <header className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        {a.type === 'instruction' ? <strong>{t('qq_group.instruction')}</strong> : a.pinned && <strong>{t('qq_group.pinned')}</strong>}
        <span className="break-all">{a.publisher_name || a.publisher_openid}</span>
        {a.publish_time && <time dateTime={a.publish_time}>{coreTime(a.publish_time)}</time>}
      </header>
      <p className="whitespace-pre-wrap break-words">{a.content}</p>
      {a.images?.filter(url => /^https:\/\//i.test(url)).map((url,i) =>
        <img key={i} src={url} loading="lazy" alt={t('qq_group.image')} referrerPolicy="no-referrer" className="max-h-72 max-w-full rounded-md object-contain" />)}
      {a.type !== 'instruction' && a.read_count != null && <p className="text-xs text-muted-foreground">{t('qq_group.reads')} · {a.read_count}</p>}
    </article>)}
    {feed.error ? <p role="alert">{t('qq_group.' + qqGroupError(feed.error))}</p> :
      !feed.isPending && !rows.length && <p className="py-8 text-center">{t('qq_group.empty')}</p>}
    {feed.hasNextPage && <Button variant="outline" disabled={feed.isFetching} onClick={() => void feed.fetchNextPage()}>{t('common.load_more')}</Button>}
  </div>;
}
