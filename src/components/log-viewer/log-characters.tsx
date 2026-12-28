import { useRef, useState } from 'react';
import { Eye, EyeOff, Link2, MoreHorizontal, Unlink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuSeparator, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { useDialogs } from '@/hooks/use-dialogs';
import { useToast } from '@/hooks/use-toast';
import type { LogRole } from '@/lib/log-render/message';
import { characterKey, link, linkSameAccount, type LogCharacter, PALETTE, removeCharacter, rename, unlink } from '@/lib/log-render/model';
import { cn } from '@/lib/utils';
import { AvatarCropper } from './avatar-cropper';
import { LogAvatar, useCustomAvatars } from './log-avatar';
import type { LogDocumentState } from './use-log-document';

const ROLES: LogRole[] = ['host', 'player', 'dice', 'hidden'];

/** 名字输入框：离开或按 Enter 时才改名。 */
function NameInput({ name, onRename }: { name: string; onRename: (name: string) => Promise<boolean> }) {
  const { t } = useTranslation();
  const [text, setText] = useState(name);
  const apply = async () => {
    const next = text.trim();
    if (!next || next === name || !(await onRename(next))) setText(name);
  };
  return <Input value={text} aria-label={t('log_viewer.character_name')} className="h-8 px-2" onChange={(event) => setText(event.target.value)}
    onBlur={() => void apply()} onKeyDown={(event) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      // 不拦下的话，同一次按键会顺带按下刚出现的确认框里的“取消”。
      event.preventDefault();
      event.currentTarget.blur();
    }} />;
}

/** 角色设置弹窗；更改立即生效。 */
export function LogCharacters({ log, dialogs, open, onOpenChange }: {
  log: LogDocumentState; dialogs: ReturnType<typeof useDialogs>; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const { doc, update, setColor, setRole, toggleHidden } = log;
  const { characters, links } = doc;
  const { avatars, save } = useCustomAvatars();
  const [cropping, setCropping] = useState<{ account: string; image: HTMLImageElement } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const pickedFor = useRef('');
  const byKey = new Map(characters.map((who) => [characterKey(who), who]));
  const linkedCount = Object.keys(links).length;
  const accounts = characters.map((who) => who.IMUserId).filter(Boolean);
  const hasSameAccount = new Set(accounts).size < accounts.length;

  const fail = (title: string) => toast({ title, variant: 'destructive' });
  const openImage = (file: File) => {
    const image = new Image();
    image.onload = () => setCropping({ account: pickedFor.current, image });
    image.onerror = () => { URL.revokeObjectURL(image.src); fail(t('log_viewer.avatar_invalid')); };
    image.src = URL.createObjectURL(file);
  };
  const closeCropper = () => { if (cropping) URL.revokeObjectURL(cropping.image.src); setCropping(null); };

  const renameCharacter = async (who: LogCharacter, name: string) => {
    const ok = await dialogs.confirm({ title: t('log_viewer.rename_title', { old: who.name, name }), description: t('log_viewer.rename_desc', { old: who.name, name }) });
    if (ok) update((current) => rename(current, characterKey(who), name));
    return ok;
  };
  const deleteCharacter = async (who: LogCharacter) => {
    const key = characterKey(who);
    if (await dialogs.confirm({ title: t('log_viewer.delete_title', { name: who.name }), description: t('log_viewer.delete_desc'), confirmText: t('common.delete'), destructive: true }))
      update((current) => removeCharacter(current, key));
  };

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-2xl">
    <DialogHeader>
      <DialogTitle>{t('log_viewer.characters')}</DialogTitle>
      <DialogDescription>{t('log_viewer.characters_help')}</DialogDescription>
    </DialogHeader>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={!linkedCount && !hasSameAccount}
        onClick={() => update((current) => (linkedCount ? { ...current, links: {} } : linkSameAccount(current).doc))}>
        {linkedCount ? <><Unlink className="h-4 w-4" />{t('log_viewer.unlink_all', { count: linkedCount })}</> : <><Link2 className="h-4 w-4" />{t('log_viewer.link_same')}</>}
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={!characters.length}
        onClick={() => setColor((who) => PALETTE[characters.findIndex((item) => characterKey(item) === characterKey(who)) % PALETTE.length])}>
        {t('log_viewer.reset_colors')}
      </Button>
    </div>
    {!characters.length && <p className="text-sm text-muted-foreground">{t('log_viewer.no_characters')}</p>}
    <ul className="grid items-start gap-3 sm:grid-cols-2" aria-label={t('log_viewer.characters')}>
      {characters.map((who) => {
        const key = characterKey(who), target = byKey.get(links[key] ?? ''), hidden = who.role === 'hidden';
        const others = characters.filter((other) => characterKey(other) !== key && !links[characterKey(other)]);
        const color = (target ?? who).color;
        return <li key={key} className="min-w-0 space-y-2 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <LogAvatar account={who.IMUserId} name={who.name} color={color} className={cn(hidden && 'opacity-40')} />
            <div className="min-w-0 flex-1"><NameInput key={who.name} name={who.name} onRename={(name) => renameCharacter(who, name)} /></div>
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-pressed={hidden} title={t(hidden ? 'log_viewer.show' : 'log_viewer.hide')}
              aria-label={`${who.name}：${t(hidden ? 'log_viewer.show' : 'log_viewer.hide')}`} onClick={() => toggleHidden(who)}>
              {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`${who.name}：${t('common.more_actions')}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {target ? <DropdownMenuItem onSelect={() => update((current) => unlink(current, key))}>{t('log_viewer.unlink')}</DropdownMenuItem>
                  : <DropdownMenuSub>
                    <DropdownMenuSubTrigger disabled={!others.length} className="data-[disabled]:opacity-50">{t('log_viewer.link')}</DropdownMenuSubTrigger>
                    <DropdownMenuPortal><DropdownMenuSubContent className="max-h-72 max-w-72 overflow-y-auto">
                      {others.map((other) => <DropdownMenuItem key={characterKey(other)} onSelect={() => update((current) => link(current, key, characterKey(other)))}>
                        <span className="break-all">{other.name}（{other.IMUserId}）</span></DropdownMenuItem>)}
                    </DropdownMenuSubContent></DropdownMenuPortal>
                  </DropdownMenuSub>}
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!who.IMUserId} onSelect={() => { pickedFor.current = who.IMUserId; picker.current?.click(); }}>{t('log_viewer.avatar_upload')}</DropdownMenuItem>
                {avatars[who.IMUserId] && <DropdownMenuItem onSelect={() => { save(who.IMUserId, null); }}>{t('log_viewer.avatar_reset')}</DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => void deleteCharacter(who)}>{t('log_viewer.delete_character')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p className="break-all text-xs text-muted-foreground">{who.IMUserId}</p>
          {target ? <p className="break-all text-sm">{t('log_viewer.linked_to', { name: target.name })}</p>
            : <div className="flex items-center gap-2">
              <Select value={who.role} onValueChange={(role) => setRole(key, role as LogRole)}>
                <SelectTrigger className="h-8" aria-label={`${who.name}：${t('log_viewer.role')}`}><SelectValue /></SelectTrigger>
                <SelectContent>{ROLES.map((role) => <SelectItem key={role} value={role}>{t(`log_viewer.role_${role}`)}</SelectItem>)}</SelectContent>
              </Select>
              <input type="color" value={who.color} aria-label={`${who.name}：${t('log_viewer.color')}`} list="log-viewer-palette"
                className="h-8 w-10 shrink-0 cursor-pointer rounded-md border bg-card p-1"
                onChange={(event) => { const next = event.target.value; setColor((item) => (characterKey(item) === key ? next : item.color)); }} />
            </div>}
        </li>;
      })}
    </ul>
    <datalist id="log-viewer-palette">{PALETTE.map((color) => <option key={color} value={color} />)}</datalist>
    <input ref={picker} type="file" accept="image/*" hidden data-testid="log-avatar-file" onChange={(event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) openImage(file);
    }} />
    <AvatarCropper image={cropping?.image ?? null} onCancel={closeCropper} onDone={(image) => {
      if (cropping && !save(cropping.account, image)) fail(t('log_viewer.avatar_fail'));
      closeCropper();
    }} />
  </DialogContent></Dialog>;
}
