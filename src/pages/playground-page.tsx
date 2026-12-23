import React from 'react';
import { useTourState } from '@/components/onboarding/tour-data';
import { tourSamples } from '@/lib/tour-samples';
import { useTranslation } from 'react-i18next';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PlatformIcon } from '@/components/platform-icon';
import { cn } from '@/lib/utils';
import { MarkdownExample } from '@/components/reply/markdown-example';
import { SUPPORTED_LANGUAGES } from '@/i18n/languages';

/**
 * Playground — a chat-style test page for trying bot commands without QQ.
 * Sends to POST /api/test/message and shows the bot's reply as chat bubbles.
 */

interface ChatItem {
  role: 'user' | 'bot';
  text: string;
  empty?: boolean;
  /** Rich-text reply (Discord/KOOK card): render the Markdown instead of its source. */
  markdown?: boolean;
}

const QUICK_COMMANDS = ['.r', '.r3d6+2', '.ra 侦查 60', '.coc', '.dnd', '.help'];

const PANEL_LOCALE = '__panel__';
/** Backend reply locales match the panel language codes; anything unknown follows the platform. */
export const panelReplyLocale = (language: string | undefined) =>
  SUPPORTED_LANGUAGES.some((item) => item.code === language) ? language as string : '';

export const PlaygroundPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useTourState<ChatItem[]>([
    { role: 'bot', text: t('playground.welcome') },
  ], tourSamples.chat);
  const [input, setInput] = useTourState('', '.r 3d6+2');
  const [scene, setScene] = React.useState<'group' | 'private'>('group');
  const [platform, setPlatform] = React.useState('onebot_v11');
  // '__panel__' follows the panel's current language; '' lets the platform/global setting decide.
  const [locale, setLocale] = React.useState(PANEL_LOCALE);
  const [nickname, setNickname] = useTourState(t('playground.default_nick'), '小夏');
  const [sending, setSending] = React.useState(false);
  const chatRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const chat = chatRef.current;
    chat?.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' });
  }, [items]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setItems((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setSending(true);
    try {
      const resp = await fetch('/api/test/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          platform,
          messageType: scene,
          nickname: nickname || t('playground.default_nick'),
          locale: locale === PANEL_LOCALE ? panelReplyLocale(i18n.resolvedLanguage || i18n.language) : locale,
          userId: '10001',
          groupId: '100001',
        }),
      });
      const data = await resp.json();
      if (data.error) {
        setItems((prev) => [...prev, { role: 'bot', text: '⚠ ' + data.error }]);
      } else if (data.reply) {
        setItems((prev) => [...prev, { role: 'bot', text: data.reply, markdown: data.markdown === true }]);
      } else {
        setItems((prev) => [...prev, { role: 'bot', text: t('playground.no_reply'), empty: true }]);
      }
    } catch (e) {
      setItems((prev) => [...prev, { role: 'bot', text: '⚠ ' + String(e) }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Controls */}
      <div data-tour="playground-context" className="shrink-0 flex flex-wrap items-end gap-3 p-4">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t('playground.scene')}</label>
          <Select value={scene} onValueChange={(v) => setScene(v as 'group' | 'private')}>
            <SelectTrigger className="h-9 w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="group">{t('common.group_chat')}</SelectItem>
              <SelectItem value="private">{t('common.private_chat')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t('common.platform')}</label>
          <Select value={platform} onValueChange={(v) => setPlatform(v)}>
            <SelectTrigger className="h-9 w-56 shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="onebot_v11"><span className="inline-flex items-center gap-2 whitespace-nowrap"><PlatformIcon platform="onebot_v11" />QQ (OneBot v11)</span></SelectItem>
              <SelectItem value="qq_official"><span className="inline-flex items-center gap-2 whitespace-nowrap"><PlatformIcon platform="qq_official" />{t('platforms.qq_official')}</span></SelectItem>
              <SelectItem value="discord"><span className="inline-flex items-center gap-2 whitespace-nowrap"><PlatformIcon platform="discord" />Discord</span></SelectItem>
              <SelectItem value="kook"><span className="inline-flex items-center gap-2 whitespace-nowrap"><PlatformIcon platform="kook" />KOOK</span></SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t('playground.reply_lang')}</label>
          <Select value={locale || '__default__'} onValueChange={(v) => setLocale(v === '__default__' ? '' : v)}>
            <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={PANEL_LOCALE}>{t('playground.lang_panel')}</SelectItem>
              <SelectItem value="__default__">{t('playground.lang_default')}</SelectItem>
              <SelectItem value="zh-Hans">简体中文</SelectItem>
              <SelectItem value="zh-Hant">繁體中文</SelectItem>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="ja">日本語</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t('common.nickname')}</label>
          <Input value={nickname} onChange={(e) => setNickname(e.target.value)} className="h-9 w-32" />
        </div>
        <div className="ml-auto self-center">
          <FeatureHelp title={t('nav.playground')} description={<p className="whitespace-pre-line">{t('page_help.playground')}</p>} />
        </div>
      </div>

      {/* Chat area */}
      <div ref={chatRef} data-tour="playground-chat" data-skin="card" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 mx-4 mt-4 rounded-lg border bg-card text-card-foreground shadow-sm">
        {items.map((item, i) => (
          <div key={i} className={cn('flex', item.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[72%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed',
                item.role === 'user'
                  ? 'rounded-br-sm bg-primary text-primary-foreground'
                  : 'rounded-bl-sm border bg-muted',
                item.empty && 'italic text-muted-foreground'
              )}
            >
              {item.markdown ? <MarkdownExample text={item.text} enabled /> : item.text}
            </div>
          </div>
        ))}
      </div>

      {/* Quick commands */}
      <div data-tour="playground-shortcuts" className="shrink-0 flex flex-wrap gap-2 px-4 pt-3">
        {QUICK_COMMANDS.map((q) => (
          <button key={q} onClick={() => send(q)}
            className="rounded-md border bg-background px-2 py-1 text-xs text-muted-foreground hover:bg-accent">
            {q}
          </button>
        ))}
      </div>

      {/* Input */}
      <div data-tour="playground-composer" className="flex shrink-0 gap-2 p-4 pt-3">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') send(input); }}
          placeholder={t('playground.input_placeholder')}
        />
        <Button onClick={() => send(input)} disabled={sending}>
          <Send className="mr-1 h-4 w-4" />
          {t('common.send')}
        </Button>
      </div>
    </div>
  );
};

export default PlaygroundPage;
