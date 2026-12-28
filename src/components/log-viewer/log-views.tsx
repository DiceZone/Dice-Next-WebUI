import * as React from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ImageKeys, RenderOptions } from '@/lib/log-render/message';
import { formatLogTime, type LogRow } from '@/lib/log-render/model';
import { LogAvatar } from './log-avatar';
import { LogText } from './log-text';
import { VirtualRows, type VirtualRowsHandle } from './virtual-rows';

export interface LogViewProps {
  rows: LogRow[];
  options: RenderOptions;
  offsetMinutes: number;
  colorOf: (who: string) => string;
  imageKeys: ImageKeys | null;
}

/** 正在聊天视图里编辑的消息。 */
export interface MessageDraft { id: number; text: string }

/** 角色颜色；深色模式下调亮，保证看得清。 */
const TINT = 'text-(--who) dark:text-[color-mix(in_srgb,var(--who)_65%,white)]';
const tint = (color: string) => ({ '--who': color }) as React.CSSProperties;
const BOX = 'h-full';

/** 预览：逐条排成「时间 <名字>：内容」，每个角色一种颜色。 */
export const PreviewView = React.forwardRef<VirtualRowsHandle, LogViewProps>(
  ({ rows, options, offsetMinutes, colorOf, imageKeys }, ref) => {
    const { t } = useTranslation();
    const rowKey = React.useCallback((index: number) => rows[index].item.id, [rows]);
    return <VirtualRows ref={ref} count={rows.length} estimate={28} rowKey={rowKey} label={t('common.preview')} className={BOX}
      renderRow={(index) => {
        const row = rows[index];
        const time = options.timeHide ? '' : formatLogTime(row.item, offsetMinutes, options.yearHide ? 'clock' : 'full');
        return <div className={cn('px-4 py-0.5 text-sm leading-relaxed', index === 0 && 'pt-4', index === rows.length - 1 && 'pb-4', options.textIndent && 'flex flex-wrap sm:flex-nowrap')}>
          <span className="shrink-0">
            {time && <span className="mr-1.5 tabular-nums text-muted-foreground">{time}</span>}
            <span className={TINT} style={tint(colorOf(row.who))}>{`<${row.name}${options.userIdHide || !row.account ? '' : `(${row.account})`}>：`}</span>
          </span>
          <span className={cn('min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]', TINT)} style={tint(colorOf(row.who))}>
            <LogText text={row.text} keys={imageKeys} />
          </span>
        </div>;
      }} />;
  },
);
PreviewView.displayName = 'PreviewView';

/** 同一个人在这段时间内的连续发言并成一组。 */
const GROUP_SECONDS = 5 * 60;

interface ChatViewProps extends LogViewProps {
  draft: MessageDraft | null;
  onDraft: (draft: MessageDraft | null) => void;
  onSave: (draft: MessageDraft) => void;
  onDelete: (id: number) => void;
}

/** 聊天：像群聊一样显示头像与气泡，骰娘的消息靠右；可以就地编辑或删除。 */
export const ChatView = React.forwardRef<VirtualRowsHandle, ChatViewProps>(
  ({ rows, options, offsetMinutes, colorOf, imageKeys, draft, onDraft, onSave, onDelete }, ref) => {
    const { t, i18n } = useTranslation();
    const rowKey = React.useCallback((index: number) => rows[index].item.id, [rows]);
    const weekday = React.useMemo(() => new Intl.DateTimeFormat(i18n.language, { weekday: 'long', timeZone: 'UTC' }), [i18n.language]);

    const renderRow = (index: number) => {
      const row = rows[index], before = rows[index - 1];
      const day = formatLogTime(row.item, offsetMinutes, 'date');
      const newDay = !!day && day !== (before ? formatLogTime(before.item, offsetMinutes, 'date') : '');
      const gap = before ? row.item.time - before.item.time : -1;
      const continued = !newDay && !!before && before.who === row.who && before.dice === row.dice && gap >= 0 && gap < GROUP_SECONDS;
      const time = options.timeHide ? '' : formatLogTime(row.item, offsetMinutes, 'clock');
      const editing = draft?.id === row.item.id ? draft : null;
      return <div className={cn('px-4', continued ? 'pt-1' : 'pt-4', index === rows.length - 1 && 'pb-4')}>
        {newDay && <div className="mb-4 text-center text-xs text-muted-foreground">
          {day} {weekday.format(new Date((row.item.time + offsetMinutes * 60) * 1000))}
        </div>}
        <div className={cn('group flex gap-3', row.dice && 'flex-row-reverse')} style={tint(colorOf(row.who))}>
          {continued ? <span className="w-9 shrink-0" /> : <LogAvatar account={row.account} name={row.name} color={colorOf(row.who)} />}
          <div className={cn('flex min-w-0 max-w-[85%] flex-col gap-1', row.dice ? 'items-end' : 'items-start', editing && 'w-full')}>
            {!continued && <div className={cn('flex max-w-full flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground', row.dice && 'justify-end')}>
              <span className={cn('break-all text-sm font-medium', TINT)}>{row.name}</span>
              {row.role === 'host' && <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">{t('log_viewer.role_host')}</span>}
              {!options.userIdHide && row.account && <span className="break-all">{row.account}</span>}
              {time && <span className="tabular-nums">{time}</span>}
            </div>}
            {editing
              ? <div className="w-full space-y-2">
                <Textarea autoFocus value={editing.text} aria-label={t('log_viewer.edit_message')} rows={Math.min(14, Math.max(3, editing.text.split('\n').length + 1))}
                  onChange={(event) => onDraft({ ...editing, text: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') onDraft(null);
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) onSave(editing);
                  }} />
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => onDraft(null)}><X className="h-4 w-4" />{t('common.cancel')}</Button>
                  <Button type="button" size="sm" onClick={() => onSave(editing)}><Check className="h-4 w-4" />{t('common.save')}</Button>
                </div>
              </div>
              : <div className={cn('flex max-w-full items-end gap-1', row.dice && 'flex-row-reverse')}>
                <div className={cn('min-w-0 rounded-xl px-3 py-2 text-sm leading-relaxed [overflow-wrap:anywhere]', row.dice ? 'bg-primary/10' : 'bg-muted')}>
                  <LogText text={row.text} keys={imageKeys} rich />
                </div>
                {!draft && <div className="flex shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={t('log_viewer.edit_message')} title={t('log_viewer.edit_message')}
                    onClick={() => onDraft({ id: row.item.id, text: row.item.message })}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" aria-label={t('log_viewer.delete_message')} title={t('log_viewer.delete_message')}
                    onClick={() => onDelete(row.item.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>}
              </div>}
          </div>
        </div>
      </div>;
    };
    return <VirtualRows ref={ref} count={rows.length} estimate={64} rowKey={rowKey} renderRow={renderRow} label={t('log_viewer.view_chat')} className={BOX} />;
  },
);
ChatView.displayName = 'ChatView';
