import { imageHostPresets, imageHostProvider, selectImageHostProvider, type ImageHostConf } from '@/lib/image-host-presets';
import { setCoreTimezone } from '@/lib/core-time';
import { VariableTextarea, templateVariables, tokens } from '@/components/reply/variable-picker';
import { useFormLeaveGuard, useSettingsDraft } from '@/hooks/use-form-leave-guard';
import { ExpressionEngineOrder } from '@/components/settings/expression-engine-order';
import { CleanupSettingsCard } from '@/components/settings/cleanup-settings-card';
import { SnAutoSetting } from '@/components/settings/sn-auto-setting';
import { SnBannerPreview, snBannerStyles, normalizeSnStyle, validSnTemplate, SN_FORMULA_EXAMPLE, SN_DEFAULT_COLOR, SN_COLOR_SWATCHES, normalizeSnColor, validSnColor, eyeDropperAvailable, pickScreenColor, type SnBannerStyle } from '@/components/settings/sn-banner-preview';
import { useTourState, useTourActive } from '@/components/onboarding/tour-data';
import { useRequestGate } from '@/hooks/use-request-gate';
import { tourSamples } from '@/lib/tour-samples';
import React, { useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FeatureHelp } from '@/components/ui/feature-help';
import { HelpLabel } from '@/components/ui/help-label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/hooks/use-toast';
import { useDialogs } from '@/hooks/use-dialogs';
import type { LucideIcon } from 'lucide-react';
import {
  SlidersHorizontal, Crown, Globe, Plus, Trash2, ShieldCheck,
  Image, Type, Server, Clock, Layers3, RotateCcw,
  Pipette,
} from 'lucide-react';
import { IdentityEmailSettings } from '@/components/identity-email-settings';
import { TraySettingsCard } from '@/components/tray-settings';
import { KeepAliveSettingsCard } from '@/components/keep-alive-toggles';
import { PlatformIcon, platformLabel } from '@/components/platform-icon';
import { SettingsWorkspace, SettingsPanel } from '@/components/settings-workspace';
import { DEFAULT_BOT_MESSAGE, readBotMessageSettings, botMessageValues, validBotMessage } from '@/lib/bot-message';
import { cn } from '@/lib/utils';
import { RandomSourceCard } from '@/components/dice/random-source-card';


interface Master { platform: string; adapter_id?: string; id: string; nickname?: string; }
const PLATFORMS: { value: string; label: string }[] = [
  { value: 'onebot_v11', label: 'QQ' },
  { value: 'qq_official', label: 'OpenID' },
  { value: 'discord', label: 'Discord' },
  { value: 'kook', label: 'KOOK' },
];
const masterPlatLabel = (p: string) => (p ? platformLabel(p) : i18n.t('global_opts.any_platform'));
// 常用时区（相对 UTC 的分钟偏移，东为正；null = 跟随系统）。
const TZ_OFFSETS: number[] = [
  -720, -660, -600, -540, -480, -420, -360, -300, -240, -180, -120, -60, 0,
  60, 120, 180, 240, 300, 330, 360, 420, 480, 540, 570, 600, 660, 720, 780, 840,
];
const tzLabel = (m: number) => {
  const sign = m < 0 ? '-' : '+';
  const abs = Math.abs(m);
  const h = Math.floor(abs / 60), min = abs % 60;
  return `UTC${sign}${h}${min ? ':' + String(min).padStart(2, '0') : ''}`;
};


// 名称与说明都取自 global_opts.<label>；带说明的另有 <label>_hint。
type GOpt = { key: string; label?: string; type: 'bool' | 'int'; hint?: boolean };
type GGroupId = 'response_switches' | 'deck_display' | 'event_response' | 'external_request' | 'identity_binding';
const GLOBAL_GROUPS: Record<GGroupId, { anchor: string; opts: GOpt[] }> = {
  response_switches: { anchor: 'settings-response-switches', opts: [
    { key: 'silent_global', hint: true, type: 'bool' },
    { key: 'disabled_jrrp', type: 'bool' },
    { key: 'disabled_me', type: 'bool' },
    { key: 'disabled_deck', type: 'bool' },
    { key: 'disabled_draw', type: 'bool' },
    { key: 'disabled_send', type: 'bool' },
    { key: 'disabled_help', type: 'bool' },
    { key: 'listen_at_when_off', hint: true, type: 'bool' },
  ] },
  deck_display: { anchor: 'settings-deck-display', opts: [
    { key: 'deck_hide_underscore', hint: true, type: 'bool' },
  ] },
  event_response: { anchor: 'settings-event-response', opts: [
    { key: 'listen_group_request', type: 'bool' },
    { key: 'listen_group_add', type: 'bool' },
    { key: 'listen_friend_request', type: 'bool' },
    { key: 'listen_friend_add', type: 'bool' },
    { key: 'listen_group_kick', hint: true, type: 'bool' },
    { key: 'listen_other_dice_kick', hint: true, type: 'bool' },
    { key: 'kicked_ban_inviter', hint: true, type: 'bool' },
    { key: 'listen_group_ban', hint: true, type: 'bool' },
    { key: 'leave_on_mute', hint: true, type: 'bool' },
    { key: 'banned_ban_inviter', hint: true, type: 'bool' },
    { key: 'leave_black_qq', hint: true, type: 'bool' },
  ] },
  external_request: { anchor: 'settings-external-request', opts: [
    { key: 'api_enabled', hint: true, type: 'bool' },
    { key: 'api_timeout', type: 'int' },
  ] },
  identity_binding: { anchor: 'settings-identity-binding', opts: [
    { key: 'allow_official_direct_bind', label: 'official_direct_bind', hint: true, type: 'bool' },
  ] },
};

async function getJson(path: string) {
  const r = await fetch('/api' + path); const j = await r.json();
  if (j.code !== 0) throw new Error(j.message); return j.data;
}
async function putJson(path: string, body: unknown) {
  const r = await fetch('/api' + path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (j.code !== 0) throw new Error(j.message); return j.data;
}
async function postJson(path: string, body: unknown) {
  const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (j.code !== 0) throw new Error(j.message); return j.data;
}
type SettingsScope = 'global' | 'adapter' | 'account';
const scopeResetKey = (scope: SettingsScope) => scope === 'account' ? 'settings.scope_reset_account' : 'settings.scope_reset';

interface ScopedCardProps {
  scope: SettingsScope;
  target: string;
  platform: string;
  overridden?: boolean;
  onReset?: () => void;
}
const scopedQuery = ({ scope, target, platform }: ScopedCardProps) => {
  const q = new URLSearchParams({ scope });
  if (target) q.set('target', target);
  if (platform) q.set('platform', platform);
  return q.toString();
};
const scopedBody = ({ scope, target, platform }: ScopedCardProps,
  values: Record<string, unknown>, clear?: string[]) => ({
  scope, target, platform, values, ...(clear ? { clear } : {}),
});
const scopeUnavailable = ({ scope, target }: ScopedCardProps) => scope !== 'global' && !target;

function useScopedLoader(props: ScopedCardProps, apply: (data: any) => void) {
  const { t } = useTranslation();
  const tour = useTourActive();
  const key = JSON.stringify([scopedQuery(props), props.overridden]);
  const gate = useRequestGate(key);
  const applyRef = React.useRef(apply); applyRef.current = apply;
  const [loaded, setLoaded] = React.useState('');
  const [error, setError] = React.useState('');
  const load = useCallback(async () => {
    const current = gate.start(); setLoaded(''); setError('');
    if (scopeUnavailable(props)) return;
    try {
      const data = await getJson('/system/global?' + scopedQuery(props));
      if (current()) { applyRef.current(data); setLoaded(key); }
    } catch (e) { if (current()) setError(String(e)); }
  }, [key, gate]);
  useEffect(() => { void load(); }, [load]);
  const ready = tour || loaded === key;
  const status = !ready && <div role="status" className="flex flex-wrap items-center gap-2 px-6 pb-3 text-sm text-muted-foreground">
    {error || t('ui_audit.wait_for_data')}
    <Button variant="outline" onClick={() => void load()}>{t('common.retry')}</Button>
  </div>;
  return { ready, status };
}

const BotMessageCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [message, setMessage] = useTourState(DEFAULT_BOT_MESSAGE, DEFAULT_BOT_MESSAGE);
  const [header, setHeader] = useTourState('', '');
  const [showHeader, setShowHeader] = useTourState(false, false);
  const [locale, setLocale] = useTourState('zh-Hans', 'zh-Hans');
  const [overridden, setOverridden] = useTourState(false, false);
  const [saving, setSaving] = useTourState(false, false);
  const gate = useRequestGate(scopedQuery(scopeProps));
  const saveLock = React.useRef(false);
  const id = React.useId();
  const apply = (data: unknown) => {
    const value = readBotMessageSettings(data);
    setMessage(value.message); setHeader(value.legacyHeader);
    setShowHeader(!!value.legacyHeader); setLocale(value.defaultLocale); setOverridden(value.overridden);
  };
  const { ready, status } = useScopedLoader(scopeProps, apply);
  const save = async (reset = false) => {
    if (!ready || scopeUnavailable(scopeProps) || saveLock.current) return;
    if (!reset && !validBotMessage(message, header)) {
      toast({ title: t('bot_message.too_long'), variant: 'destructive' }); return;
    }
    saveLock.current = true; setSaving(true);
    const current = gate.start();
    try {
      const values = reset ? {} : botMessageValues(message, header);
      const data = await putJson('/system/global', scopedBody(scopeProps, values,
        reset ? ['bot_msg', 'bot_header'] : undefined));
      if (current()) { apply(data); toast({ title: t('common.save_success') }); }
    } catch (e) {
      if (current()) toast({ title: (e as Error).message, variant: 'destructive' });
    } finally { saveLock.current = false; if (current()) setSaving(false); }
  };
  return <Card data-setting-anchor="settings-bot-message">
    <CardHeader>
      <CardTitle className="text-base flex items-center gap-2">
        {t('bot_message.title')}
        <FeatureHelp title={t('bot_message.title')} description={<>
          <p>{t('bot_message.help')}</p><p>{t('bot_message.language_help')}</p><p>{t('bot_message.migration_help')}</p>
        </>} />
      </CardTitle>
      <CardDescription>{t('bot_message.description')}</CardDescription>
    </CardHeader>
    {status}
    <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-message`}>{t('bot_message.message')}</Label>
          <VariableTextarea options={templateVariables} id={`${id}-message`} rows={5} value={message} onValueChange={setMessage} />
        </div>
        {showHeader && <div className="space-y-2">
          <Label htmlFor={`${id}-header`}>{t('bot_message.header')}</Label>
          <VariableTextarea options={templateVariables} id={`${id}-header`} rows={2} value={header} onValueChange={setHeader} />
        </div>}
        <p className="text-xs text-muted-foreground">{t('bot_message.language', { locale })}</p>
        <div className="flex flex-wrap justify-end gap-2">
          {scopeProps.scope !== 'global' && overridden && <Button size="sm" variant="outline" onClick={() => void save(true)}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}
          </Button>}
          <Button size="sm" onClick={() => void save()} disabled={scopeUnavailable(scopeProps)}>{t('common.save')}</Button>
        </div>
      </CardContent>
    </fieldset>
  </Card>;
};

const SN_KEYS = ['qq_sn_banner', 'qq_sn_template', 'qq_sn_color'];

const SnBannerCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [mode, setMode] = useTourState<SnBannerStyle>('small_red', 'small_red');
  const [template, setTemplate] = useTourState('> {sn}', '> {sn}');
  const [color, setColor] = useTourState(SN_DEFAULT_COLOR, SN_DEFAULT_COLOR);
  const [colorText, setColorText] = useTourState(SN_DEFAULT_COLOR, SN_DEFAULT_COLOR);
  const [overridden, setOverridden] = useTourState(false, false);
  const [saving, setSaving] = React.useState(false);
  const gate = useRequestGate(scopedQuery(scopeProps));
  const saveLock = React.useRef(false);
  const id = React.useId();
  const apply = (data: any) => {
    setMode(normalizeSnStyle(data.values?.qq_sn_banner));
    setTemplate(typeof data.values?.qq_sn_template === 'string' ? data.values.qq_sn_template : '> {sn}');
    const loadedColor = normalizeSnColor(data.values?.qq_sn_color);
    setColor(loadedColor); setColorText(loadedColor);
    setOverridden(SN_KEYS.some(key => Object.prototype.hasOwnProperty.call(data.overrides || {}, key)));
  };
  const pickColor = (value: string) => { const next = normalizeSnColor(value); setColor(next); setColorText(next); };
  const colorTextValid = validSnColor(colorText);
  const canEyedrop = eyeDropperAvailable();
  const eyedrop = async () => { const picked = await pickScreenColor(); if (picked) pickColor(picked); };
  const { ready, status } = useScopedLoader(scopeProps, apply);
  const valid = validSnTemplate(template);
  const save = async (reset = false) => {
    if (!ready || scopeUnavailable(scopeProps) || saveLock.current || (!reset && !valid)) return;
    saveLock.current = true; setSaving(true);
    const current = gate.start();
    try {
      const data = await putJson('/system/global', scopedBody(scopeProps,
        reset ? {} : { qq_sn_banner: mode, qq_sn_template: template, qq_sn_color: color },
        reset ? SN_KEYS : undefined));
      if (current()) { apply(data); toast({ title: t('common.save_success') }); }
    } catch (e) {
      if (current()) toast({ title: (e as Error).message, variant: 'destructive' });
    } finally { saveLock.current = false; if (current()) setSaving(false); }
  };
  return <Card data-setting-anchor="settings-qq-sn">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base">{t('qq_sn.title')}
        <FeatureHelp title={t('qq_sn.title')} description={<><p>{t('qq_sn.help')}</p><p>{t('qq_sn.fallback')}</p></>} />
      </CardTitle>
      <CardDescription>{t('qq_sn.description')}</CardDescription>
    </CardHeader>
    {status}
    <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${id}-mode`}>{t('qq_sn.mode')}</Label>
          <Select value={mode} disabled={!ready || saving || scopeUnavailable(scopeProps)} onValueChange={v => setMode(normalizeSnStyle(v))}>
            <SelectTrigger id={`${id}-mode`}><SelectValue /></SelectTrigger>
            <SelectContent>{snBannerStyles.map(style => <SelectItem key={style} value={style}>{t(`qq_sn.${style}`)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {mode === 'small_red' && <div className="space-y-2" data-testid="sn-color-picker">
          <Label htmlFor={`${id}-color`}>{t('qq_sn.color')}</Label>
          <div className="flex flex-wrap items-center gap-2">
            <input id={`${id}-color`} type="color" value={color.toLowerCase()} onChange={e => pickColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded-md border bg-background p-1" aria-describedby={`${id}-color-help`} />
            <Input aria-label={t('qq_sn.color_hex')} className="h-9 w-28 font-mono uppercase" maxLength={7} value={colorText}
              aria-invalid={!colorTextValid}
              onChange={e => { const v = e.target.value.trim(); setColorText(v); if (validSnColor(v)) setColor(v.toUpperCase()); }}
              onBlur={() => setColorText(color)} />
            <Button type="button" variant="outline" size="sm" className="h-9" disabled={!canEyedrop}
              onClick={() => void eyedrop()} title={t(canEyedrop ? 'qq_sn.eyedropper_hint' : 'qq_sn.eyedropper_unsupported')}>
              <Pipette className="mr-1.5 h-3.5 w-3.5" />{t('qq_sn.eyedropper')}
            </Button>
            <div role="group" aria-label={t('qq_sn.color_swatches')} className="flex flex-wrap gap-1.5">
              {SN_COLOR_SWATCHES.map(swatch => <button key={swatch} type="button" title={swatch} aria-label={swatch}
                aria-pressed={color === swatch} onClick={() => pickColor(swatch)}
                className={cn('h-6 w-6 rounded-full border ring-offset-background transition', color === swatch && 'ring-2 ring-ring ring-offset-2')}
                style={{ backgroundColor: swatch }} />)}
            </div>
          </div>
          <p id={`${id}-color-help`} className="text-xs text-muted-foreground">{t('qq_sn.color_help')}</p>
          {!canEyedrop && <p className="text-xs text-muted-foreground">{t('qq_sn.eyedropper_unsupported')}</p>}
        </div>}
        {(mode === 'custom' || !valid) && <div className="space-y-2">
          <Label htmlFor={`${id}-template`}>{t('qq_sn.template')}</Label>
          <VariableTextarea options={tokens(["sn", "sn_tex"])} id={`${id}-template`} rows={3} className="font-mono text-sm" value={template}
            onValueChange={setTemplate} aria-invalid={!valid} aria-describedby={`${id}-help`} />
          <p id={`${id}-help`} className="text-xs text-muted-foreground">{t('qq_sn.template_help')}</p>
          {!valid && <p role="alert" className="text-sm text-destructive">{t('qq_sn.invalid')}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setTemplate('> {sn}')}>{t('qq_sn.example_quote')}</Button>
            <Button size="sm" variant="outline" onClick={() => setTemplate(SN_FORMULA_EXAMPLE)}>{t('qq_sn.example_math')}</Button>
          </div>
        </div>}
        <div className="space-y-2">
          <Label>{t('qq_sn.preview')}</Label>
          <SnBannerPreview mode={mode} template={template} color={color} sample={t('qq_sn.sample')} reply={t('qq_sn.sample_reply')} />
          <p className="text-xs text-muted-foreground">{t('qq_sn.preview_hint')}</p>
        </div>
        <p className="text-xs text-muted-foreground">{t('qq_sn.fallback')}</p>
        <div className="flex flex-wrap justify-end gap-2">
          {scopeProps.scope !== 'global' && overridden && <Button size="sm" variant="outline" onClick={() => void save(true)}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}
          </Button>}
          <Button size="sm" disabled={!valid || scopeUnavailable(scopeProps)} onClick={() => void save()}>{t('common.save')}</Button>
        </div>
      </CardContent>
    </fieldset>
  </Card>;
};

// ── 图片发送方式（C#56）──────────────────────────────────
interface ImageSendConf { mode?: string; host?: string; default_host?: string; }

const ImageSendCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [c, setC] = useTourState<ImageSendConf>({ mode: 'base64', host: '' }, { mode: 'base64', host: '' });
  const [saving, setSaving] = useTourState(false, false);

  const { ready, status } = useScopedLoader(scopeProps, (d) => {
        const value = (d.values?.image_send || {}) as ImageSendConf;
        setC({ mode: value.mode || 'base64', host: value.host || '' });
  });

  const save = async () => {
    if (!ready || saving) return;
    if (scopeUnavailable(scopeProps)) return;
    setSaving(true);
    try {
      const d = await putJson('/system/global', scopedBody(scopeProps, {
        image_send: { mode: c.mode || 'base64', host: (c.host || '').trim() },
      })) as any;
      setC(d.values?.image_send || c);
      toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <Card data-setting-anchor="settings-image-send">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Image className="h-4 w-4" />{t('settings.imgsend_title')}
          <FeatureHelp title={t('settings.imgsend_title')} description={<p>{t('settings.imgsend_desc')}</p>} />
        </CardTitle>
      </CardHeader>
      {status}
      <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-3">
        <Select value={c.mode || 'base64'} onValueChange={(v) => setC({ ...c, mode: v })}>
          <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="base64">{t('settings.imgsend_base64')}</SelectItem>
            <SelectItem value="httpurl">{t('settings.imgsend_httpurl')}</SelectItem>
          </SelectContent>
        </Select>
        {c.mode === 'httpurl' && (
          <div>
            <Label className="text-xs">{t('settings.imgsend_host')}</Label>
            <Input className="h-8 text-sm" value={c.host || ''} onChange={(e) => setC({ ...c, host: e.target.value })}
              placeholder={c.default_host || 'localhost:18088'} />
            <p className="text-[11px] text-muted-foreground mt-1">{t('settings.imgsend_host_hint')}</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          {scopeProps.overridden && <Button size="sm" variant="outline" onClick={scopeProps.onReset}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}</Button>}
          <Button size="sm" onClick={save} disabled={saving || scopeUnavailable(scopeProps)}>{t('common.save')}</Button>
        </div>
      </CardContent>
      </fieldset>
    </Card>
  );
};

// ── 消息发送形式（传统文本 / 平台富卡片）──────────────────────
interface MessageFormatAdapter { id: string; type: string; name: string; loginId?: string; loginName?: string; appId?: string; mode?: string; }
const APPROVAL_SCOPE_KEYS = [
  'friend_policy', 'friend_keyword', 'group_invite_policy',
  'group_license_command', 'group_license_inviter', 'group_license_admin',
  'group_invite_reject_blacklist', 'group_invite_reject_nonfriend', 'group_name_keyword_leave',
];
const EXPRESSION_SCOPE_KEYS = ['expression_mode', 'expression_order'];
type ExpressionMode = 'enhanced' | 'compatible' | 'original' | 'custom';
type ExpressionEngineId = 'dicenext' | 'onedice' | 'dicescript';
interface ExpressionEngineInfo { id: ExpressionEngineId; available: boolean; }
const EXPRESSION_ENGINES: ExpressionEngineId[] = ['dicenext', 'onedice', 'dicescript'];
type MessageStyle = 'traditional' | 'standard' | 'visual';
interface MessageFormatConf { mode?: MessageStyle; }

const normalizeMessageStyle = (value: unknown): MessageStyle =>
  value === 'visual' ? 'visual' : value === 'standard' || value === 'card' ? 'standard' : 'traditional';

const MessageFormatCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const toast = useToast();
  const { t } = useTranslation();
  const [mode, setMode] = useTourState<MessageFormatConf['mode']>('traditional', 'traditional');
  const [saving, setSaving] = useTourState(false, false);

  const { ready, status } = useScopedLoader(scopeProps, (d) => {
        setMode(normalizeMessageStyle(d.values?.message_format));
  });

  const save = async (nextMode: MessageFormatConf['mode']) => {
    if (!ready || saving) return;
    if (scopeUnavailable(scopeProps) || saving) return;
    const previous = mode;
    setMode(nextMode);
    setSaving(true);
    try {
      const d = await putJson('/system/global', scopedBody(scopeProps, {
        message_format: nextMode,
      })) as any;
      setMode(normalizeMessageStyle(d.values?.message_format));
      toast({ title: t('common.save_success') });
    } catch (e) {
      setMode(previous);
      toast({ title: (e as Error).message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  return (
    <Card data-setting-anchor="settings-message-format">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Type className="h-4 w-4" />{t('settings.message_format_title')}
          <FeatureHelp title={t('settings.message_format_title')} description={<>
            <p>{t(scopeProps.scope === 'global' ? 'settings.message_format_desc_global' : 'settings.message_format_desc_scoped')}</p>
            <dl className="space-y-2">
              {(['traditional', 'standard', 'visual'] as const).map((style) => (
                <div key={style}>
                  <dt className="font-medium">{t(`settings.message_style_${style}`)}</dt>
                  <dd>{t(`settings.message_style_${style}_desc`)}</dd>
                </div>
              ))}
            </dl>
            <p>{t('settings.message_style_fallback')}</p>
          </>} />
        </CardTitle>
        <CardDescription>
          {t(scopeProps.scope === 'global' ? 'settings.message_format_desc_global' : 'settings.message_format_desc_scoped')}
        </CardDescription>
      </CardHeader>
      {status}
      <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-3">
        <div className="space-y-2 rounded-lg border p-3">
          <Label className="font-medium">{t('settings.message_style_label')}</Label>
          <Select value={mode} disabled={saving || scopeUnavailable(scopeProps)}
            onValueChange={(value) => void save(value as MessageStyle)}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="traditional">{t('settings.message_style_traditional')}</SelectItem>
              <SelectItem value="standard">{t('settings.message_style_standard')}</SelectItem>
              <SelectItem value="visual">{t('settings.message_style_visual')}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t(`settings.message_style_${mode}_desc`)}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">{t('settings.message_style_fallback')}</p>
        {scopeProps.scope !== 'global' && (
          <p className="text-[11px] text-muted-foreground">{t('settings.message_format_scope_hint')}</p>
        )}
        {scopeProps.overridden && (
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={scopeProps.onReset}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}
            </Button>
          </div>
        )}
      </CardContent>
      </fieldset>
    </Card>
  );
};
// ── 图床配置组件 ────────────────────────────────────────

const ImageHostCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [c, setC] = useTourState<ImageHostConf>({ mode: 'qq', file_field: 'file', result_path: 'data.url' }, { mode: 'qq', file_field: 'file', result_path: 'data.url' });
  const [headersText, setHeadersText] = useTourState('', '');
  const [extraFieldsText, setExtraFieldsText] = useTourState('{}', '{}');
  const [saving, setSaving] = useTourState(false, false);

  const { ready, status } = useScopedLoader(scopeProps, (d) => {
        const value = (d.values?.image_host || {}) as ImageHostConf;
        setC({ ...value, mode: value.mode || 'qq', url: value.url || '', file_field: value.file_field || 'file', result_path: value.result_path || 'data.url', public_base: value.public_base || '' });
        setHeadersText((value.headers || []).join('\n'));
        setExtraFieldsText(JSON.stringify(value.extra_fields || {}, null, 2));
  });

  const save = async () => {
    if (!ready || saving) return;
    setSaving(true);
    try {
      const headers = headersText.split('\n').map((s) => s.trim()).filter(Boolean);
      const extraFields = JSON.parse(extraFieldsText || '{}');
      if (!extraFields || Array.isArray(extraFields) || typeof extraFields !== 'object' || Object.values(extraFields).some(v => typeof v !== 'string')) throw new Error(t('settings.imghost_extra_invalid'));
      if (c.mode === 'generic' && (!imageHostProvider(c) || !/^https?:\/\/[^/]+/i.test(c.url || ''))) throw new Error(t('settings.imghost_url_required'));
      const body: ImageHostConf = { ...c, headers, extra_fields: extraFields };
      const d = await putJson('/system/global', scopedBody(scopeProps, { image_host: body })) as any;
      const value = (d.values?.image_host || body) as ImageHostConf;
      setC(value);
      setHeadersText((value.headers || []).join('\n'));
      toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const mode = c.mode || 'qq';
  const provider = imageHostProvider(c);
  const preset = imageHostPresets[provider as keyof typeof imageHostPresets];
  return (
    <Card data-setting-anchor="settings-image-host">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Image className="h-4 w-4" />{t('settings.imghost_title')}
          <FeatureHelp title={t('settings.imghost_title')} description={<>
            <p>{t('settings.imghost_desc')}</p>
            <p>{t('settings.imghost_qq_hint')}</p>
            <p>{t('settings.imghost_generic_hint')}</p>
            <p>{t('settings.imghost_local_hint')}</p>
            <p className="text-destructive">{t('settings.imghost_local_warning')}</p>
          </>} />
        </CardTitle>
      </CardHeader>
      {status}
      <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-3">
        <Select value={mode} onValueChange={(v) => setC({ ...c, mode: v })}>
          <SelectTrigger className="h-9" aria-label={t('settings.imghost_title')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="qq">{t('settings.imghost_qq')}</SelectItem>
            <SelectItem value="none">{t('settings.imghost_none')}</SelectItem>
            <SelectItem value="generic">{t('settings.imghost_generic')}</SelectItem>
            <SelectItem value="local">{t('settings.imghost_local')}</SelectItem>
          </SelectContent>
        </Select>
        {mode === 'qq' && <p className="text-xs text-muted-foreground">{t('settings.imghost_qq_hint')}</p>}
        {mode === 'generic' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)]">
              <div className="min-w-0 space-y-1.5"><Label>{t('settings.imghost_provider')}</Label>
                <Select value={provider} onValueChange={(value) => {
                  const next = selectImageHostProvider(c, value); setC(next);
                  setHeadersText((next.headers || []).join('\n'));
                  setExtraFieldsText(JSON.stringify(next.extra_fields || {}, null, 2));
                }}>
                  <SelectTrigger aria-label={t('settings.imghost_provider')}><SelectValue placeholder={t('settings.imghost_choose_provider')} /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(imageHostPresets).map(([id, value]) => <SelectItem key={id} value={id}>{value.name}</SelectItem>)}
                    <SelectItem value="custom">{t('common.custom')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5"><Label>{t('settings.imghost_url')}</Label>
                <Input aria-label={t('settings.imghost_url')} disabled={!provider} value={c.url || ''} onChange={(e) => setC({ ...c, url: e.target.value })} placeholder={preset?.placeholder || 'https://your-imagehost/api/upload'} />
              </div>
            </div>
            {preset && <div className="space-y-1.5"><Label>{t('settings.imghost_api_key')}</Label>
              <Input type="password" autoComplete="off" aria-label={t('settings.imghost_api_key')} value={c.api_key || ''} onChange={(e) => setC({ ...c, api_key: e.target.value })} />
            </div>}
            <details className="rounded-md border p-3" open={provider === 'custom' ? true : undefined}>
              <summary className="cursor-pointer text-sm">{t('settings.sec_network_system')}</summary>
              <div className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div><Label className="text-xs">{t('settings.imghost_field')}</Label>
                <Input className="h-8 text-sm" value={c.file_field || ''} onChange={(e) => setC({ ...c, file_field: e.target.value })} placeholder="file" /></div>
              <div><Label className="text-xs">{t('settings.imghost_result')}</Label>
                <Input className="h-8 text-sm" value={c.result_path || ''} onChange={(e) => setC({ ...c, result_path: e.target.value })} placeholder="data.url" /></div>
            </div>
            <div><Label className="text-xs">{t('settings.imghost_headers')}</Label>
              <Textarea className="text-xs font-mono h-20" value={headersText} onChange={(e) => setHeadersText(e.target.value)} placeholder="Authorization: Bearer xxxx" /></div>
              <div className="space-y-1.5"><Label>{t('settings.imghost_extra_fields')}</Label>
                <Textarea aria-label={t('settings.imghost_extra_fields')} className="font-mono text-xs" value={extraFieldsText} onChange={e => setExtraFieldsText(e.target.value)} />
              </div>
              </div>
            </details>
          </div>
        )}
        {mode === 'local' && (
          <div>
            <Label className="text-xs">{t('settings.imghost_base')}</Label>
            <Input className="h-8 text-sm" value={c.public_base || ''} onChange={(e) => setC({ ...c, public_base: e.target.value })} placeholder="https://your-domain.com" />
            <p className="mt-2 text-sm text-muted-foreground">{t('settings.imghost_local_hint')}</p>
            <p className="mt-1 text-sm text-destructive">{t('settings.imghost_local_warning')}</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          {scopeProps.overridden && <Button size="sm" variant="outline" onClick={scopeProps.onReset}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}</Button>}
          <Button size="sm" onClick={save} disabled={saving || scopeUnavailable(scopeProps)}>{t('common.save')}</Button>
        </div>
      </CardContent>
      </fieldset>
    </Card>
  );
};

// ── Section + grouped-row primitives ─────────────────────
// Loose one-off switches/inputs are consolidated into titled group cards so the
// whole page reads as a handful of labelled sections instead of ~25 stray cards.
const SectionHeading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="text-sm font-semibold text-muted-foreground pt-2 first:pt-0">{children}</h2>
);

const SettingGroup: React.FC<{ title?: string; icon?: LucideIcon; children: React.ReactNode; searchId?: string }> = ({ title, icon: Icon, children, searchId }) => (
  <Card data-setting-anchor={searchId}>
    {title && (
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">{Icon && <Icon className="h-4 w-4" />}{title}</CardTitle>
      </CardHeader>
    )}
    <CardContent className={title ? 'divide-y' : 'divide-y pt-6'}>{children}</CardContent>
  </Card>
);

// A switch row that lives inside a SettingGroup.
const SettingSwitch: React.FC<{ title: string; desc: string; checked: boolean; onToggle: (v: boolean) => void; searchId?: string; help?: boolean; note?: string }> = ({ title, desc, checked, onToggle, searchId, help = true, note }) => (
  <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0" data-setting-anchor={searchId}>
    <div className="min-w-0 flex-1 pr-2">
      <div className="flex items-center gap-1.5">
        <Label className="text-sm font-medium">{title}</Label>
        {help && <FeatureHelp title={title} description={<p>{desc}</p>} />}
      </div>
      {!help && <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>}
      {note && <p className="text-xs text-muted-foreground mt-0.5">{note}</p>}
    </div>
    <Switch aria-label={title} className="shrink-0" checked={checked} onCheckedChange={onToggle} />
  </div>
);

// A row with arbitrary controls (input + save button) inside a SettingGroup.
const SettingRow: React.FC<{ title: string; desc: string; children: React.ReactNode; extra?: React.ReactNode; searchId?: string; note?: string }> = ({ title, desc, children, extra, searchId, note }) => (
  <div className="flex flex-col items-start justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-6" data-setting-anchor={searchId}>
    <div className="min-w-0 flex-1 pr-2">
      <HelpLabel title={title} description={<p>{desc}</p>} labelClassName="text-sm font-medium" />
      {note && <p className="text-xs text-muted-foreground mt-0.5">{note}</p>}
      {extra}
    </div>
    <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
  </div>
);

// ── 主页面 ───────────────────────────────────────────────
interface CensorRule { word: string; level: number; }
interface CensorConfig { enabled: boolean; rules: CensorRule[]; max_rules?: number; }
const CENSOR_LEVELS = [0, 1, 2, 3, 4, 5];

const SensitiveWordCard: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const [config, setConfig] = useTourState<CensorConfig>({ enabled: false, rules: [] }, { enabled: false, rules: [] });
  const [loaded, setLoaded] = useTourState(false, false);
  const [saving, setSaving] = useTourState(false, false);
  const [testText, setTestText] = useTourState('', '');
  const [testResult, setTestResult] = useTourState<{ matched: boolean; level_name: string; count: number } | null>(null, null);

  const load = useCallback(async () => {
    try {
      const data = await getJson('/system/censor') as CensorConfig;
      setConfig({ enabled: !!data.enabled, rules: Array.isArray(data.rules) ? data.rules : [], max_rules: data.max_rules });
    } catch (e) {
      toast({ title: t('settings.censor_load_failed'), description: (e as Error).message, variant: 'destructive' });
    } finally {
      setLoaded(true);
    }
  }, [t, toast]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    const rules = config.rules
      .map((rule) => ({ word: rule.word.trim(), level: rule.level }))
      .filter((rule) => rule.word);
    setSaving(true);
    try {
      const data = await putJson('/system/censor', { enabled: config.enabled, rules }) as CensorConfig;
      setConfig({ enabled: !!data.enabled, rules: data.rules || [], max_rules: data.max_rules });
      toast({ title: t('common.save_success') });
    } catch (e) {
      toast({ title: t('settings.censor_save_failed'), description: (e as Error).message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!testText.trim()) return;
    try {
      const result = await postJson('/system/censor', { text: testText }) as { matched: boolean; level_name: string; count: number };
      setTestResult(result);
    } catch (e) {
      toast({ title: t('settings.censor_test_failed'), description: (e as Error).message, variant: 'destructive' });
    }
  };

  return (
    <Card data-setting-anchor="settings-censor">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{t('settings.censor_title')}
              <FeatureHelp title={t('settings.censor_title')} description={<><p>{t('settings.censor_desc')}</p><p>{t('settings.censor_behavior')}</p></>} />
            </CardTitle>
          </div>
          <Switch checked={config.enabled} disabled={!loaded || saving}
            onCheckedChange={(enabled) => setConfig((current) => ({ ...current, enabled }))} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">{t('settings.censor_behavior')}</p>
        <div className="space-y-2">
          {config.rules.map((rule, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input value={rule.word} maxLength={512} placeholder={t('settings.censor_word_placeholder')}
                onChange={(event) => setConfig((current) => ({ ...current, rules: current.rules.map((item, i) => i === index ? { ...item, word: event.target.value } : item) }))} />
              <Select value={String(rule.level)}
                onValueChange={(value) => setConfig((current) => ({ ...current, rules: current.rules.map((item, i) => i === index ? { ...item, level: Number(value) } : item) }))}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CENSOR_LEVELS.map((level) => <SelectItem key={level} value={String(level)}>
                    {t(`settings.censor_level_${level}`)}
                  </SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="icon" variant="ghost" aria-label={t('common.delete')}
                onClick={() => setConfig((current) => ({ ...current, rules: current.rules.filter((_, i) => i !== index) }))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={config.rules.length >= (config.max_rules || 5000)}
            onClick={() => setConfig((current) => ({ ...current, rules: [...current.rules, { word: '', level: 3 }] }))}>
            <Plus className="mr-1.5 h-4 w-4" />{t('settings.censor_add')}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={!loaded || saving}>
            {saving ? t('common.saving') : t('common.save')}
          </Button>
          <Badge variant="secondary">{t('settings.censor_count', { count: config.rules.length })}</Badge>
        </div>
        <div className="border-t pt-4 space-y-2">
          <Label>{t('settings.censor_test_title')}</Label>
          <div className="flex gap-2">
            <Input value={testText} onChange={(event) => { setTestText(event.target.value); setTestResult(null); }}
              placeholder={t('settings.censor_test_placeholder')} onKeyDown={(event) => { if (event.key === 'Enter') void test(); }} />
            <Button variant="outline" onClick={() => void test()} disabled={!testText.trim()}>{t('common.test')}</Button>
          </div>
          {testResult && <p className={testResult.matched ? 'text-sm text-amber-600 dark:text-amber-400' : 'text-sm text-green-600 dark:text-green-400'}>
            {testResult.matched
              ? t('settings.censor_test_hit', { level: testResult.level_name, count: testResult.count })
              : t('settings.censor_test_clear')}
          </p>}
        </div>
      </CardContent>
    </Card>
  );
};

export const SettingsPage: React.FC = () => {

  const { t } = useTranslation();
  const toast = useToast();
  const dlg = useDialogs(t);

  // — Master —
  const [masters, setMasters] = useTourState<Master[]>([], tourSamples.masters);
  const [mPlatform, setMPlatform] = useTourState('onebot_v11', 'onebot_v11');
  const [mAdapter, setMAdapter] = useTourState('', '');
  const [masterAccounts, setMasterAccounts] = useTourState<MessageFormatAdapter[]>([], tourSamples.adapters);
  const [masterInherit, setMasterInherit] = useTourState(true, true);
  const [mId, setMId] = useTourState('', '');
  // — Scoped settings (#17): account > adapter type > global —
  const [settingsScope, setSettingsScope] = useTourState<SettingsScope>('global', 'global');
  const [settingsTarget, setSettingsTarget] = useTourState('', '');
  const [eventOverrides, setEventOverrides] = useTourState<Record<string, unknown>>({}, {});
  const [eventSources, setEventSources] = useTourState<Record<string, string>>({}, {});
  const [expressionMode, setExpressionMode, acceptExpressionMode, expressionModeDirty] = useSettingsDraft<ExpressionMode>('enhanced', 'enhanced');
  const [expressionOrder, setExpressionOrder, acceptExpressionOrder, expressionOrderDirty] = useSettingsDraft<ExpressionEngineId[]>(EXPRESSION_ENGINES, EXPRESSION_ENGINES);
  const [expressionEngines, setExpressionEngines] = useTourState<ExpressionEngineInfo[]>([], []);
  const [expressionOverrides, setExpressionOverrides] = useTourState<Record<string, unknown>>({}, {});
  const [expressionSources, setExpressionSources] = useTourState<Record<string, string>>({}, {});
  const [savingExpression, setSavingExpression] = useTourState(false, false);
  // — Prefixes —
  const [prefixes, setPrefixes, acceptPrefixes, prefixesDirty] = useSettingsDraft<string[]>([], ['.', '。', '!', '！', '/']);
  const [savingPrefix, setSavingPrefix] = useTourState(false, false);
  // — Timezone (server/timezone_minutes; null = follow system) —
  const [tzMinutes, setTzMinutes, acceptTzMinutes, tzMinutesDirty] = useSettingsDraft<number | null>(null, null);
  // — Approval —
  const [friendPolicy, setFriendPolicy, acceptFriendPolicy, friendPolicyDirty] = useSettingsDraft('manual', 'manual');
  const [friendKeyword, setFriendKeyword, acceptFriendKeyword, friendKeywordDirty] = useSettingsDraft('', '');
  const [groupInvitePolicy, setGroupInvitePolicy, acceptGroupInvitePolicy, groupInvitePolicyDirty] = useSettingsDraft('manual', 'manual');
  const [groupRejectBlacklist, setGroupRejectBlacklist, acceptGroupRejectBlacklist, groupRejectBlacklistDirty] = useSettingsDraft(true, true);
  const [groupRejectNonfriend, setGroupRejectNonfriend, acceptGroupRejectNonfriend, groupRejectNonfriendDirty] = useSettingsDraft(false, false);
  const [licenses, setLicenses, acceptLicenses, licensesDirty] = useSettingsDraft(
    { command: false, inviter: false, admin: false }, { command: false, inviter: false, admin: false });
  const [groupNameKeywordLeave, setGroupNameKeywordLeave, acceptGroupNameKeywordLeave, groupNameKeywordLeaveDirty] = useSettingsDraft('', '');   // 群名关键词自动退群
  const [savingEvents, setSavingEvents] = useTourState(false, false);
  const [welcomeMinDelay, setWelcomeMinDelay, acceptWelcomeMinDelay, welcomeMinDelayDirty] = useSettingsDraft(0, 0);
  const [welcomeMinCooldown, setWelcomeMinCooldown, acceptWelcomeMinCooldown, welcomeMinCooldownDirty] = useSettingsDraft(0, 0);
  // — WebUI items (moved here) —
  const [autostart, setAutostart] = useTourState(false, false);
  // The Dice!Next App runs this core, so it is the App that starts with Windows.
  const [autostartByApp, setAutostartByApp] = useTourState(false, false);
  const [quoteReply, setQuoteReply] = useTourState(true, true);
  const [autoCard, setAutoCard] = useTourState(true, true);
  const [respondSelf, setRespondSelf] = useTourState(false, false);
  const [rollReasonOff, setRollReasonOff] = useTourState(false, false);   // C#69：自响应/自控
  const [forwardLong, setForwardLong] = useTourState(false, false);
  const [forwardThreshold, setForwardThreshold, acceptForwardThreshold, forwardThresholdDirty] = useSettingsDraft(1200, 1200);
  const [segLen, setSegLen, acceptSegLen, segLenDirty] = useSettingsDraft(600, 600);
  const [segEnabled, setSegEnabled] = useTourState(true, true);
  const [segSaving, setSegSaving] = useTourState(false, false);
  const [nickPre, setNickPre, acceptNickPre, nickPreDirty] = useSettingsDraft('<', '<');
  const [nickSuf, setNickSuf, acceptNickSuf, nickSufDirty] = useSettingsDraft('>', '>');
  const [nickSaving, setNickSaving] = useTourState(false, false);
  // — Globals —
  const [globals, setGlobals] = useTourState<Record<string, any>>({}, {});
  const [globalOverrides, setGlobalOverrides] = useTourState<Record<string, unknown>>({}, {});
  const [globalSources, setGlobalSources] = useTourState<Record<string, string>>({}, {});
  // — 插件签名公钥（可选）—
  const [pluginKey, setPluginKey, acceptPluginKey, pluginKeyDirty] = useSettingsDraft('', '');
  // — JS 插件网络访问（T8）—
  const [jsFetchStrict, setJsFetchStrict] = useTourState(false, false);

  // —— Loaders ———————————————————————————————————————————
  const loadMasters = async () => {
    try {
      const r = await fetch('/api/masters'); const j = await r.json();
      if (j.code === 0) { setMasters(j.data?.items || []); setMasterInherit(j.data?.master_inherit !== false); }
    } catch { /* ignore */ }
  };
  const loadMasterAccounts = async () => {
    try {
      const r = await fetch('/api/adapters'); const j = await r.json();
      if (j.code === 0) {
        setMasterAccounts((j.data || []).map((a: any) => ({
          id: String(a.id), type: a.type, name: a.name, loginId: a.loginId, loginName: a.loginName, appId: a.appId,
        })));
      }
    } catch { /* ignore */ }
  };
  const loadPrefixes = async () => {
    try { const r = await fetch('/api/system/prefixes'); const j = await r.json(); if (j.code === 0) acceptPrefixes(j.data?.prefixes || []); } catch { /* ignore */ }
  };
  const selectedScopeAccount = masterAccounts.find((a) => a.id === settingsTarget);
  const settingsPlatform = settingsScope === 'adapter'
    ? settingsTarget
    : settingsScope === 'account' ? (selectedScopeAccount?.type || '') : '';
  const scopeKey = JSON.stringify([settingsScope, settingsTarget, settingsPlatform]);
  const scopeGate = useRequestGate(scopeKey);
  const eventGate = useRequestGate(scopeKey);
  const expressionGate = useRequestGate(scopeKey);
  const globalGate = useRequestGate(scopeKey);
  const tour = useTourActive();
  const [loadedScopes, setLoadedScopes] = React.useState<Record<string, string>>({});
  const [scopeError, setScopeError] = React.useState('');
  const scopedReady = tour || ['events', 'expression', 'global'].every((key) => loadedScopes[key] === scopeKey);
  const applyEventData = useCallback((data: any, section?: 'approval' | 'welcome') => {
    if (section !== 'welcome') {
      acceptFriendPolicy(data.friend_policy || 'manual');
      acceptFriendKeyword(data.friend_keyword || '');
      acceptGroupInvitePolicy(data.group_invite_policy || 'manual');
      acceptGroupRejectBlacklist(data.group_invite_reject_blacklist !== false);
      acceptGroupRejectNonfriend(data.group_invite_reject_nonfriend === true);
      acceptLicenses({ command: data.group_license_command === true, inviter: data.group_license_inviter === true, admin: data.group_license_admin === true });
      acceptGroupNameKeywordLeave(data.group_name_keyword_leave || '');
    }
    if (section !== 'approval') {
      acceptWelcomeMinDelay(data.welcome_min_delay || 0);
      acceptWelcomeMinCooldown(data.welcome_min_cooldown || 0);
    }
    setEventOverrides(data.overrides || {});
    setEventSources(data.sources || {});
  }, []);
  const loadEvents = useCallback(async () => {
    const current = eventGate.start();
    setLoadedScopes((s) => ({ ...s, events: '' }));
    if (settingsScope !== 'global' && !settingsTarget) return;
    try {
      const q = new URLSearchParams({ scope: settingsScope });
      if (settingsTarget) q.set('target', settingsTarget);
      if (settingsPlatform) q.set('platform', settingsPlatform);
      const r = await fetch('/api/system/events?' + q.toString()); const j = await r.json();
      if (!r.ok || j.code !== 0) throw new Error(j.message || 'Load failed');
      if (current()) { applyEventData(j.data); setLoadedScopes((s) => ({ ...s, events: scopeKey })); }
    } catch (e) { if (current()) setScopeError(String(e)); }
  }, [settingsScope, settingsTarget, settingsPlatform, applyEventData]);
  const applyExpressionData = useCallback((data: any) => {
    const mode = ['enhanced', 'compatible', 'original', 'custom'].includes(data?.mode)
      ? data.mode as ExpressionMode : 'enhanced';
    const order = Array.isArray(data?.order)
      ? data.order.filter((id: string) => EXPRESSION_ENGINES.includes(id as ExpressionEngineId))
      : EXPRESSION_ENGINES;
    acceptExpressionMode(mode);
    acceptExpressionOrder(order.length ? order as ExpressionEngineId[] : EXPRESSION_ENGINES);
    setExpressionEngines(Array.isArray(data?.engines) ? data.engines : []);
    setExpressionOverrides(data?.overrides || {});
    setExpressionSources(data?.sources || {});
  }, []);
  const loadExpression = useCallback(async () => {
    const current = expressionGate.start();
    setLoadedScopes((s) => ({ ...s, expression: '' }));
    if (settingsScope !== 'global' && !settingsTarget) return;
    try {
      const q = new URLSearchParams({ scope: settingsScope });
      if (settingsTarget) q.set('target', settingsTarget);
      if (settingsPlatform) q.set('platform', settingsPlatform);
      const r = await fetch('/api/system/expression-engine?' + q.toString()); const j = await r.json();
      if (!r.ok || j.code !== 0) throw new Error(j.message || 'Load failed');
      if (current()) { applyExpressionData(j.data); setLoadedScopes((s) => ({ ...s, expression: scopeKey })); }
    } catch (e) { if (current()) setScopeError(String(e)); }
  }, [settingsScope, settingsTarget, settingsPlatform, applyExpressionData]);
  const loadWebui = useCallback(async () => {
    try {
      const d = await getJson('/system/autostart');
      setAutostart(!!d.enabled); setAutostartByApp(!!d.managed);
    } catch { /* ignore */ }
    try { setQuoteReply((await getJson('/system/quote-reply')).enabled !== false); } catch { /* ignore */ }
    try { setAutoCard((await getJson('/system/auto-card')).enabled !== false); } catch { /* ignore */ }
    try { setRespondSelf(!!(await getJson('/system/respond-self')).enabled); } catch { /* ignore */ }
    try { setRollReasonOff(!!(await getJson('/system/roll-reason')).disabled); } catch { /* ignore */ }
    try { const d = await getJson('/system/forward-long'); setForwardLong(!!d.enabled); acceptForwardThreshold(Number(d.threshold) || 1200); } catch { /* ignore */ }
    try { const d = await getJson('/system/reply-segment'); acceptSegLen(Number(d.len) || 600); setSegEnabled(d.enabled !== false); } catch { /* ignore */ }
    try { const d = await getJson('/system/nick-wrap'); acceptNickPre(d.prefix ?? '<'); acceptNickSuf(d.suffix ?? '>'); } catch { /* ignore */ }
  }, []);
  const applyGlobalData = useCallback((data: any) => {
    setGlobals(data?.values || {});
    setGlobalOverrides(data?.overrides || {});
    setGlobalSources(data?.sources || {});
  }, []);
  const loadGlobals = useCallback(async () => {
    const current = globalGate.start();
    setLoadedScopes((s) => ({ ...s, global: '' }));
    if (settingsScope !== 'global' && !settingsTarget) return;
    try {
      const r = await fetch('/api/system/global?' + scopedQuery({ scope: settingsScope, target: settingsTarget, platform: settingsPlatform }));
      const j = await r.json();
      if (!r.ok || j.code !== 0) throw new Error(j.message || 'Load failed');
      if (current()) { applyGlobalData(j.data); setLoadedScopes((s) => ({ ...s, global: scopeKey })); }
    } catch (e) { if (current()) setScopeError(String(e)); }
  }, [settingsScope, settingsTarget, settingsPlatform, applyGlobalData]);
  const loadPluginVerify = async () => {
    try { const d = await getJson('/system/plugin-verify'); acceptPluginKey(d.public_key || ''); } catch { /* ignore */ }
  };
  const savePluginVerify = async () => {
    try { await putJson('/system/plugin-verify', { public_key: pluginKey }); acceptPluginKey(pluginKey); toast({ title: t('common.save_success') }); }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const loadJsFetch = async () => {
    try { const d = await getJson('/system/js-fetch'); setJsFetchStrict(!!d.strict); } catch { /* ignore */ }
  };
  const toggleJsFetchStrict = async (v: boolean) => {
    setJsFetchStrict(v);
    try { await putJson('/system/js-fetch', { strict: v }); toast({ title: t('common.save_success') }); }
    catch (e) { setJsFetchStrict(!v); toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };

  const loadTimezone = async () => {
    try {
      const r = await fetch('/api/system/timezone'); const j = await r.json();
      if (j.code === 0) {
        const configured = j.data?.offset_minutes ?? null;
        acceptTzMinutes(configured);
      }
    } catch { /* ignore */ }
  };

  useEffect(() => {
    void loadMasters(); void loadMasterAccounts(); void loadPrefixes(); void loadWebui(); void loadPluginVerify(); void loadJsFetch(); void loadTimezone();
  }, [loadWebui]);
  useEffect(() => {
    setScopeError('');
    void loadEvents(); void loadExpression(); void loadGlobals();
  }, [loadEvents, loadExpression, loadGlobals]);

  // —— Handlers ——————————————————————————————————————————
  const addMaster = async () => {
    const id = mId.trim(); if (!id) return;
    if (mPlatform === 'qq_official' && !mAdapter) {
      toast({ title: t('settings.master_qq_need_account'), variant: 'destructive' }); return;
    }
    try {
      const r = await fetch('/api/masters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: mPlatform, adapter_id: mAdapter, id, master_inherit: masterInherit }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      setMId(''); setMasters(j.data?.items || []); setMasterInherit(j.data?.master_inherit !== false); toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const delMaster = async (m: Master) => {
    try {
      const r = await fetch(`/api/masters/${encodeURIComponent(m.platform || '_')}/${encodeURIComponent(m.adapter_id || '_')}/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      setMasters(j.data || []); toast({ title: t('common.delete_success') });
    } catch (e) { toast({ title: t('common.delete_fail'), description: String(e), variant: 'destructive' }); }
  };
  const masterAccountLabel = (a?: MessageFormatAdapter) => {
    if (!a) return '';
    const ident = a.type === 'qq_official' ? (a.appId || a.loginId || a.id) : (a.loginId || a.id);
    return `${a.loginName || a.name}(${ident})`;
  };
  const switchMasterPlatform = (v: string) => {
    setMPlatform(v);
    if (v === 'qq_official') {
      // OpenID 按 AppID 独立，平台级“全局”无意义：必须落到具体官机账号。
      const first = masterAccounts.find((a) => a.type === 'qq_official');
      setMAdapter(first ? first.id : '');
    } else if (mAdapter && !masterAccounts.some((a) => a.id === mAdapter && a.type === v)) {
      setMAdapter('');
    }
  };
  const saveMasterInherit = async (v: boolean) => {
    setMasterInherit(v);
    try {
      const r = await fetch('/api/masters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ master_inherit: v }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      setMasters(j.data?.items || []); setMasterInherit(j.data?.master_inherit !== false);
      toast({ title: t('common.save_success') });
    } catch (e) { setMasterInherit(!v); toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const savePrefixes = async () => {
    const cleaned = prefixes.map((p) => p.trim()).filter(Boolean);
    if (cleaned.length === 0) { toast({ title: t('global_opts.prefix_required'), variant: 'destructive' }); return; }
    setSavingPrefix(true);
    try {
      const r = await fetch('/api/system/prefixes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: cleaned }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      acceptPrefixes(j.data?.prefixes || cleaned); toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSavingPrefix(false); }
  };
  const saveTimezone = async () => {
    try {
      const r = await fetch('/api/system/timezone', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offset_minutes: tzMinutes }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      const configured = j.data?.offset_minutes ?? null;
      acceptTzMinutes(configured);
      setCoreTimezone(j.data?.effective_offset_minutes);
      toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const configuredPlatforms = PLATFORMS.filter((p) => masterAccounts.some((a) => a.type === p.value));
  const scopedDirty = friendPolicyDirty || friendKeywordDirty || groupInvitePolicyDirty || groupRejectBlacklistDirty ||
    licensesDirty || groupRejectNonfriendDirty || groupNameKeywordLeaveDirty || welcomeMinDelayDirty || welcomeMinCooldownDirty ||
    expressionModeDirty || expressionOrderDirty;
  const maySwitchScope = async () => !savingEvents && !savingExpression && (!scopedDirty || await guard.confirmDiscard());
  const changeTarget = async (target: string) => {
    if (target !== settingsTarget && await maySwitchScope()) setSettingsTarget(target);
  };
  const changeSettingsScope = async (scope: SettingsScope) => {
    if (scope === settingsScope || !await maySwitchScope()) return;
    setSettingsScope(scope);
    if (scope === 'global') setSettingsTarget('');
    else if (scope === 'adapter') setSettingsTarget(configuredPlatforms[0]?.value || PLATFORMS[0].value);
    else setSettingsTarget(masterAccounts[0]?.id || '');
  };
  const scopedEventBody = (values: Record<string, unknown>, clear?: string[]) => ({
    scope: settingsScope,
    target: settingsTarget,
    platform: settingsPlatform,
    values,
    ...(clear ? { clear } : {}),
  });
  const saveEvents = async () => {
    if (!scopedReady || savingEvents) return;
    const current = scopeGate.capture();
    setSavingEvents(true);
    try {
      const r = await fetch('/api/system/events', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({
          friend_policy: friendPolicy,
          friend_keyword: friendKeyword,
          group_invite_policy: groupInvitePolicy,
          group_invite_reject_blacklist: groupRejectBlacklist,
          group_invite_reject_nonfriend: groupRejectNonfriend,
          group_license_command: licenses.command, group_license_inviter: licenses.inviter, group_license_admin: licenses.admin,
          group_name_keyword_leave: groupNameKeywordLeave.trim(),
        })) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyEventData(j.data, 'approval');
      toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSavingEvents(false); }
  };
  const saveWelcomeMinimums = async () => {
    if (!scopedReady || savingEvents) return;
    const current = scopeGate.capture();
    setSavingEvents(true);
    try {
      const r = await fetch('/api/system/events', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({ welcome_min_delay: welcomeMinDelay, welcome_min_cooldown: welcomeMinCooldown })) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyEventData(j.data, 'welcome');
      toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSavingEvents(false); }
  };
  const resetEventScope = async (keys: string[]) => {
    if (!scopedReady) return;
    const current = scopeGate.capture();
    if (settingsScope === 'global') return;
    try {
      const r = await fetch('/api/system/events', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({}, keys)) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyEventData(j.data, keys.includes('welcome_min_delay') ? 'welcome' : 'approval');
      toast({ title: t('settings.scope_reset_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const hasScopeOverride = (keys: string[]) => settingsScope !== 'global' && keys.some((key) => Object.prototype.hasOwnProperty.call(eventOverrides, key));
  const scopeSourceLabel = (keys: string[]) => {
    if (settingsScope === 'global') return t('settings.scope_badge_global');
    if (hasScopeOverride(keys)) return settingsScope === 'account'
      ? t('settings.scope_badge_account') : t('settings.scope_badge_adapter');
    const sources = new Set(keys.map((key) => eventSources[key]).filter(Boolean));
    return sources.has('adapter') ? t('settings.scope_inherit_adapter') : t('settings.scope_inherit_global');
  };
  const hasExpressionOverride = settingsScope !== 'global' && EXPRESSION_SCOPE_KEYS.some(
    (key) => Object.prototype.hasOwnProperty.call(expressionOverrides, key));
  const expressionSourceLabel = () => {
    if (settingsScope === 'global') return t('settings.scope_badge_global');
    if (hasExpressionOverride) return settingsScope === 'account'
      ? t('settings.scope_badge_account') : t('settings.scope_badge_adapter');
    const sources = new Set(EXPRESSION_SCOPE_KEYS.map((key) => expressionSources[key]).filter(Boolean));
    return sources.has('adapter') ? t('settings.scope_inherit_adapter') : t('settings.scope_inherit_global');
  };
  const expressionAvailable = (id: ExpressionEngineId) =>
    expressionEngines.find((engine) => engine.id === id)?.available !== false;
  const toggleExpressionEngine = (id: ExpressionEngineId, enabled: boolean) => {
    if (!expressionAvailable(id)) return;
    if (enabled) {
      if (!expressionOrder.includes(id)) setExpressionOrder([...expressionOrder, id]);
    } else if (expressionOrder.length > 1) {
      setExpressionOrder(expressionOrder.filter((engine) => engine !== id));
    } else {
      toast({ title: t('settings.expression_need_one'), variant: 'destructive' });
    }
  };
  const saveExpression = async () => {
    if (!scopedReady || savingExpression) return;
    const current = scopeGate.capture();
    setSavingExpression(true);
    try {
      const r = await fetch('/api/system/expression-engine', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({ expression_mode: expressionMode, expression_order: expressionOrder })),
      });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyExpressionData(j.data);
      toast({ title: t('common.save_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSavingExpression(false); }
  };
  const resetExpressionScope = async () => {
    if (!scopedReady) return;
    const current = scopeGate.capture();
    if (settingsScope === 'global') return;
    try {
      const r = await fetch('/api/system/expression-engine', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({}, EXPRESSION_SCOPE_KEYS)),
      });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyExpressionData(j.data);
      toast({ title: t('settings.scope_reset_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };

  const saveGlobal = async (key: string, value: boolean | number | string | Record<string, unknown>) => {
    if (!scopedReady) return;
    const current = scopeGate.capture();
    if (key === 'allow_official_direct_bind' && value === true) {
      const accepted = await dlg.confirm({
        title: t('global_opts.high_risk'),
        description: t('global_opts.official_direct_bind_confirm'),
        destructive: true, confirmText: t('global_opts.enable_anyway'),
      });
      if (!accepted || !current()) return;
    }
    setGlobals((g) => ({ ...g, [key]: value }));
    try {
      const r = await fetch('/api/system/global', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({ [key]: value })) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyGlobalData(j.data);
      toast({ title: t('common.save_success') });
    } catch (e) { if (current()) void loadGlobals(); toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const resetGlobalScope = async (keys: string[]) => {
    if (!scopedReady) return;
    const current = scopeGate.capture();
    if (settingsScope === 'global') return;
    try {
      const r = await fetch('/api/system/global', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scopedEventBody({}, keys)) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      if (current()) applyGlobalData(j.data);
      toast({ title: t('settings.scope_reset_success') });
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const globalScopeLabel = (keys: string[]) => {
    if (settingsScope === 'global') return t('settings.scope_badge_global');
    if (keys.some((key) => Object.prototype.hasOwnProperty.call(globalOverrides, key)))
      return settingsScope === 'account' ? t('settings.scope_badge_account') : t('settings.scope_badge_adapter');
    return keys.some((key) => globalSources[key] === 'adapter') ? t('settings.scope_inherit_adapter') : t('settings.scope_inherit_global');
  };

  const toggleAutostart = async (v: boolean) => {
    setAutostart(v);
    try { const d = await putJson('/system/autostart', { enabled: v }); setAutostart(!!d.enabled); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); setAutostart(!v); }
  };
  const toggleQuoteReply = async (v: boolean) => {
    setQuoteReply(v);
    try { const d = await putJson('/system/quote-reply', { enabled: v }); setQuoteReply(d.enabled !== false); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); setQuoteReply(!v); }
  };
  const toggleAutoCard = async (v: boolean) => {
    setAutoCard(v);
    try { const d = await putJson('/system/auto-card', { enabled: v }); setAutoCard(d.enabled !== false); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); setAutoCard(!v); }
  };
  const toggleRespondSelf = async (v: boolean) => {
    setRespondSelf(v);
    try { const d = await putJson('/system/respond-self', { enabled: v }); setRespondSelf(!!d.enabled); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); setRespondSelf(!v); }
  };
  const toggleRollReasonOff = async (v: boolean) => {
    setRollReasonOff(v);
    try { const d = await putJson('/system/roll-reason', { disabled: v }); setRollReasonOff(!!d.disabled); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); setRollReasonOff(!v); }
  };
  const toggleForwardLong = async (v: boolean) => {
    setForwardLong(v);
    try { const d = await putJson('/system/forward-long', { enabled: v, threshold: forwardThreshold }); setForwardLong(!!d.enabled); acceptForwardThreshold(Number(d.threshold) || 1200); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); setForwardLong(!v); }
  };
  const saveForwardThreshold = async () => {
    try { const d = await putJson('/system/forward-long', { enabled: forwardLong, threshold: forwardThreshold }); acceptForwardThreshold(Number(d.threshold) || 1200); toast({ title: t('common.save_success') }); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); }
  };
  const saveSegLen = async () => {
    setSegSaving(true);
    try { const d = await putJson('/system/reply-segment', { enabled: segEnabled, len: segLen }); acceptSegLen(Number(d.len) || 600); setSegEnabled(d.enabled !== false); toast({ title: t('common.save_success') }); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); }
    finally { setSegSaving(false); }
  };
  const saveNickWrap = async () => {
    setNickSaving(true);
    try { await putJson('/system/nick-wrap', { prefix: nickPre, suffix: nickSuf }); acceptNickPre(nickPre); acceptNickSuf(nickSuf); toast({ title: t('common.save_success') }); }
    catch (e) { toast({ title: (e as Error).message, variant: 'destructive' }); }
    finally { setNickSaving(false); }
  };

  const guard = useFormLeaveGuard(prefixesDirty || tzMinutesDirty || forwardThresholdDirty || segLenDirty ||
    nickPreDirty || nickSufDirty || pluginKeyDirty || scopedDirty,
    savingPrefix || segSaving || nickSaving || savingExpression || savingEvents);
  const currentScopeProps: ScopedCardProps = {
    scope: settingsScope, target: settingsTarget, platform: settingsPlatform,
  };
  const renderGlobalGroup = (id: GGroupId) => {
    const group = GLOBAL_GROUPS[id];
    const legacyRules = id === 'event_response' && 'listen_group_kick' in globals
      && !('listen_other_dice_kick' in globals && 'leave_on_mute' in globals);
    const options = legacyRules
      ? group.opts.filter(({ key }) => key !== 'listen_other_dice_kick' && key !== 'leave_on_mute')
      : group.opts;
    const keys = options.map((option) => option.key);
    const hasOverride = settingsScope !== 'global'
      && keys.some((key) => Object.prototype.hasOwnProperty.call(globalOverrides, key));
    return (
      <fieldset key={id} disabled={!scopedReady} className="min-w-0 disabled:opacity-60">
      <Card data-setting-anchor={group.anchor}>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2"><Server className="h-4 w-4" />{t(`global_opts.${id}`)}</CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant={hasOverride ? 'default' : 'secondary'}>{globalScopeLabel(keys)}</Badge>
              {hasOverride && <Button size="sm" variant="outline" onClick={() => void resetGlobalScope(keys)}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(settingsScope))}</Button>}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {options.map((option) => {
            const label = t(`global_opts.${option.label ?? option.key}`);
            const hint = option.hint ? t(`global_opts.${option.label ?? option.key}_hint`) : '';
            return (
            <div key={option.key} className={cn('flex items-center justify-between gap-3',
              option.key === 'listen_group_kick' && 'flex-wrap border-t pt-3')}>
              {option.key === 'listen_group_kick' && (
                <p className="basis-full text-xs text-muted-foreground">{t(legacyRules ? 'global_opts.legacy_group_rules' : 'global_opts.group_rule_info')}</p>
              )}
              <div className="min-w-0 flex-1">
                {hint ? <HelpLabel htmlFor={`g-${option.key}`} title={label} description={<p>{hint}</p>} labelClassName="font-normal" />
                  : <Label htmlFor={`g-${option.key}`} className="font-normal">{label}</Label>}
                {hint && option.key !== 'deck_hide_underscore' && <p className="text-[11px] text-muted-foreground">{hint}</p>}
              </div>
              {id === 'event_response' && settingsScope !== 'global' && Object.prototype.hasOwnProperty.call(globalOverrides, option.key) && (
                <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" title={t(scopeResetKey(settingsScope))}
                  aria-label={`${t(scopeResetKey(settingsScope))} · ${label}`} onClick={() => void resetGlobalScope([option.key])}>
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}
              {option.type === 'bool' ? (
                <Switch id={`g-${option.key}`} checked={!!globals[option.key]} onCheckedChange={(value) => void saveGlobal(option.key, value)} />
              ) : (
                <Input id={`g-${option.key}`} type="number" className="w-24" value={String(globals[option.key] ?? 0)}
                  onChange={(event) => setGlobals((current) => ({ ...current, [option.key]: Number(event.target.value) }))}
                  onBlur={(event) => void saveGlobal(option.key, Number(event.target.value))} />
              )}
            </div>
            );
          })}
        </CardContent>
      </Card>
      </fieldset>
    );
  };

  const scopeSelector = (
      <Card className="border-primary/15 bg-primary/[0.025] shadow-none" data-setting-anchor="settings-scope">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Layers3 className="h-4 w-4" />{t('settings.scope_title')}
            <FeatureHelp title={t('settings.scope_title')} description={<p>{t('settings.scope_desc')}</p>} />
          </CardTitle>
          <CardDescription>{t('settings.scope_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="grid items-center gap-3 sm:grid-cols-2">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-background/80 p-1">
            {([
              ['global', t('settings.scope_global')],
              ['adapter', t('settings.scope_adapter')],
              ['account', t('settings.scope_account')],
            ] as [SettingsScope, string][]).map(([value, label]) => (
              <Button key={value} type="button" size="sm"
                aria-pressed={settingsScope === value}
                variant={settingsScope === value ? 'default' : 'outline'}
                onClick={() => changeSettingsScope(value)}>{label}</Button>
            ))}
          </div>
          {settingsScope === 'adapter' && (
            <Select value={settingsTarget} onValueChange={changeTarget}>
              <SelectTrigger><SelectValue placeholder={t('settings.scope_select_adapter')} /></SelectTrigger>
              <SelectContent>
                {(configuredPlatforms.length ? configuredPlatforms : PLATFORMS).map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    <span className="flex items-center gap-2"><PlatformIcon platform={p.value} />{p.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {settingsScope === 'account' && (
            <Select value={settingsTarget} onValueChange={changeTarget}>
              <SelectTrigger><SelectValue placeholder={t('settings.scope_select_account')} /></SelectTrigger>
              <SelectContent>
                {masterAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    <span className="flex items-center gap-2"><PlatformIcon platform={a.type} />{masterAccountLabel(a)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="text-xs leading-relaxed text-muted-foreground sm:col-span-2">
            {settingsScope === 'global' ? t('settings.scope_current_global')
              : settingsScope === 'adapter' ? t('settings.scope_current_adapter', { name: platformLabel(settingsTarget) })
              : selectedScopeAccount ? t('settings.scope_current_account', {
                  platform: platformLabel(selectedScopeAccount.type),
                  account: masterAccountLabel(selectedScopeAccount),
                }) : t('settings.scope_current_none')}
          </div>
        </CardContent>
      </Card>
  );

  return (
    <div className="space-y-7 pb-6">
      <PageHeader icon={SlidersHorizontal} title={t('settings.title')} description={t('settings.subtitle')} help={t('page_help.settings')} />
      <SettingsWorkspace scope={scopeSelector}>
      {!scopedReady && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {scopeError || t('ui_audit.wait_for_data')}
        <Button variant="outline" onClick={() => { setScopeError(''); void loadEvents(); void loadExpression(); void loadGlobals(); }}>{t('common.retry')}</Button>
      </div>}
      <SettingsPanel value="basic">
      <SectionHeading>{t('settings.sec_basic')}</SectionHeading>

      {/* ── Master ── */}
      <Card data-setting-anchor="settings-master">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Crown className="h-4 w-4" />{t('settings.master_title')}
            <FeatureHelp title={t('settings.master_title')} description={<><p>{t('settings.master_desc')}</p><p>{t('settings.master_openid_hint')}</p></>} />
          </CardTitle>
          <CardDescription>{t('settings.master_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {masters.length > 0 && (
            <div className="space-y-1">
              {masters.map((m) => (
                <div key={`${m.platform}/${m.adapter_id || ''}/${m.id}`} className="flex items-center justify-between gap-2 rounded border p-2.5">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-muted px-2 py-0.5 text-xs font-medium"><PlatformIcon platform={m.platform} className="h-3.5 w-3.5 shrink-0" />{masterPlatLabel(m.platform)}</span>
                    {m.adapter_id ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-muted px-2 py-0.5 text-xs font-medium">{masterAccountLabel(masterAccounts.find((a) => a.id === m.adapter_id)) || m.adapter_id}</span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{t('common.global')}</span>
                    )}
                    <span className="min-w-0 break-all font-mono text-sm">{m.nickname ? `${m.nickname}(${m.id})` : m.id}</span>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-destructive" onClick={() => delMaster(m)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 items-center gap-2 xl:grid-cols-[160px_208px_minmax(0,1fr)_auto]">
            <Select value={mPlatform} onValueChange={switchMasterPlatform}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PLATFORMS.map((p) => <SelectItem key={p.value} value={p.value}><span className="flex items-center gap-2"><PlatformIcon platform={p.value} />{p.label}</span></SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={mPlatform === 'qq_official' ? (mAdapter || '__none__') : (mAdapter || '__all__')} onValueChange={(v) => setMAdapter(v === '__all__' ? '' : v)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {mPlatform !== 'qq_official' && <SelectItem value="__all__">{t('common.global')}</SelectItem>}
                {masterAccounts.filter((a) => a.type === mPlatform).map((a) => (
                  <SelectItem key={a.id} value={a.id} className="pr-2">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <PlatformIcon platform={a.type} className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{masterAccountLabel(a)}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input className="col-span-2 min-w-0 xl:col-span-1" placeholder={mPlatform === 'qq_official' ? t('settings.master_id_placeholder_qq') : t('settings.master_id_placeholder')} value={mId} onChange={(e) => setMId(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addMaster(); }} />
            <Button className="col-span-2 xl:col-span-1" onClick={addMaster}><Plus className="mr-2 h-4 w-4" />{t('common.add')}</Button>
          </div>
          <div className="flex items-center justify-between rounded border p-2.5">
            <div className="space-y-0.5">
              <HelpLabel title={t('settings.master_inherit_title')} description={<p>{t('settings.master_inherit_desc')}</p>} labelClassName="text-sm font-medium" />
              <p className="text-xs text-muted-foreground">{t('settings.master_inherit_desc')}</p>
            </div>
            <Switch checked={masterInherit} onCheckedChange={(v) => void saveMasterInherit(v)} />
          </div>
        </CardContent>
      </Card>

      {/* ── 指令前缀 ── */}
      <Card data-setting-anchor="settings-prefix">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Type className="h-4 w-4" />{t('settings.prefix_title')}
            <FeatureHelp title={t('settings.prefix_title')} description={<><p>{t('settings.prefix_desc')}</p><p>{t('settings.prefix_hint')}</p></>} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {prefixes.map((p, i) => (
              <div key={i} className="flex items-center gap-1">
                <Input value={p} maxLength={4} className="w-16 text-center font-mono" onChange={(e) => setPrefixes((arr) => arr.map((x, j) => j === i ? e.target.value : x))} />
                <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => setPrefixes((arr) => arr.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setPrefixes((arr) => [...arr, ''])}><Plus className="mr-1 h-4 w-4" />{t('settings.prefix_add')}</Button>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={savePrefixes} disabled={savingPrefix}>{t('common.save')}</Button>
            <span className="text-xs text-muted-foreground">{t('settings.prefix_hint')}</span>
          </div>
        </CardContent>
      </Card>

      {/* ── 时区 ── */}
      <Card data-setting-anchor="settings-timezone">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Clock className="h-4 w-4" />{t('settings.timezone_title')}
            <FeatureHelp title={t('settings.timezone_title')} description={<><p>{t('settings.timezone_desc')}</p><p>{t('settings.timezone_hint')}</p></>} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Select value={tzMinutes === null ? 'auto' : String(tzMinutes)} onValueChange={(v) => setTzMinutes(v === 'auto' ? null : Number(v))}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t('settings.timezone_auto')}</SelectItem>
                {TZ_OFFSETS.map((m) => <SelectItem key={m} value={String(m)}>{tzLabel(m)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={saveTimezone}>{t('common.save')}</Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('settings.timezone_hint')}</p>
        </CardContent>
      </Card>

      {/* 全局掷骰随机源：原 /dice-rules 占位页移除后迁到基础设置。 */}
      <RandomSourceCard />

      <Card data-setting-anchor="settings-expression">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Layers3 className="h-4 w-4" />{t('settings.expression_title')}
              <FeatureHelp title={t('settings.expression_title')} description={<>
                <p>{t('settings.expression_desc')}</p>
                <p>{t('settings.expression_order_hint')}</p>
              </>} />
            </CardTitle>
            <Badge variant={hasExpressionOverride ? 'default' : 'secondary'}>{expressionSourceLabel()}</Badge>
          </div>
        </CardHeader>
        <fieldset disabled={!scopedReady} className="min-w-0 disabled:opacity-60">
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t('settings.expression_mode')}</Label>
            <Select value={expressionMode} onValueChange={(value) => setExpressionMode(value as ExpressionMode)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="enhanced">{t('settings.expression_enhanced')}</SelectItem>
                <SelectItem value="compatible">{t('settings.expression_compatible')}</SelectItem>
                <SelectItem value="original">{t('settings.expression_original')}</SelectItem>
                <SelectItem value="custom">{t('settings.expression_custom')}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t(`settings.expression_${expressionMode}_desc`)}</p>
          </div>

          {expressionMode === 'custom' ? (
            <div className="space-y-2">
              <Label>{t('settings.expression_order')}</Label>
              <ExpressionEngineOrder order={expressionOrder} onReorder={setExpressionOrder}
                available={expressionAvailable} toggle={toggleExpressionEngine} disabled={!scopedReady || savingExpression} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
              {(expressionMode === 'original' ? ['dicenext']
                : expressionMode === 'compatible' ? ['dicenext', 'onedice']
                  : ['dicenext', 'onedice', 'dicescript']).map((id, index, list) => (
                    <React.Fragment key={id}>
                      <Badge variant="outline">{t(`settings.expression_engine_${id}`)}</Badge>
                      {index < list.length - 1 && <span className="text-muted-foreground">→</span>}
                    </React.Fragment>
                  ))}
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {settingsScope !== 'global' && hasExpressionOverride && (
              <Button size="sm" variant="outline" onClick={() => void resetExpressionScope()}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(settingsScope))}
              </Button>
            )}
            <Button size="sm" onClick={saveExpression}
              disabled={savingExpression || (settingsScope !== 'global' && !settingsTarget)}>{t('common.save')}</Button>
          </div>
        </CardContent>
        </fieldset>
      </Card>

      </SettingsPanel>
      <SettingsPanel value="groups">
      {/* ── 好友 / 加群邀请审批 ── */}
      <fieldset disabled={!scopedReady} className="min-w-0 disabled:opacity-60">
      <Card data-setting-anchor="settings-approval">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{t('settings.approval_title')}
            <FeatureHelp title={t('settings.approval_title')} description={<p>{t('settings.approval_desc')}</p>} />
          </CardTitle><Badge variant={hasScopeOverride(APPROVAL_SCOPE_KEYS) ? 'default' : 'secondary'}>{scopeSourceLabel(APPROVAL_SCOPE_KEYS)}</Badge></div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t('settings.approval_friend')}</Label>
            <Select value={friendPolicy} onValueChange={(v) => setFriendPolicy(v)}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">{t('settings.approval_friend_manual')}</SelectItem>
                <SelectItem value="all">{t('settings.approval_friend_all')}</SelectItem>
                <SelectItem value="keyword">{t('settings.approval_friend_keyword')}</SelectItem>
                <SelectItem value="whitelist">{t('settings.approval_friend_whitelist')}</SelectItem>
                <SelectItem value="group_used">{t('settings.approval_friend_group_used')}</SelectItem>
                <SelectItem value="nonblacklist">{t('settings.approval_friend_nonblacklist')}</SelectItem>
                <SelectItem value="reject">{t('settings.approval_friend_reject')}</SelectItem>
              </SelectContent>
            </Select>
            {friendPolicy === 'keyword' && <Input value={friendKeyword} onChange={(e) => setFriendKeyword(e.target.value)} placeholder={t('settings.approval_keyword_ph')} />}
          </div>
          <div className="space-y-2">
            <Label>{t('settings.approval_group')}</Label>
            <Select value={groupInvitePolicy} onValueChange={(v) => setGroupInvitePolicy(v)}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">{t('settings.approval_group_manual')}</SelectItem>
                <SelectItem value="all">{t('settings.approval_group_all')}</SelectItem>
                <SelectItem value="whitelist">{t('settings.approval_group_whitelist')}</SelectItem>
                <SelectItem value="ignore">{t('settings.approval_group_ignore')}</SelectItem>
                <SelectItem value="reject">{t('settings.approval_group_reject')}</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2 pt-1">
              <Switch id="grb" checked={groupRejectBlacklist} onCheckedChange={setGroupRejectBlacklist} />
              <Label htmlFor="grb" className="text-sm font-normal">{t('settings.approval_group_reject_blacklist')}</Label>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Switch id="grn" checked={groupRejectNonfriend} onCheckedChange={setGroupRejectNonfriend} />
              <HelpLabel htmlFor="grn" title={t('settings.approval_group_reject_nonfriend')} description={<p>{t('settings.approval_group_reject_nonfriend_hint')}</p>} labelClassName="text-sm font-normal" />
            </div>
            {groupRejectNonfriend && <p className="text-xs text-muted-foreground">{t('settings.approval_group_reject_nonfriend_hint')}</p>}
            <fieldset className="space-y-2 pt-2">
              <legend className="text-sm font-medium">{t('settings.group_license')}</legend>
              {(['command', 'inviter', 'admin'] as const).map(key => <div key={key} className="flex items-center gap-2">
                <Switch id={`group-license-${key}`} checked={licenses[key]} onCheckedChange={v => setLicenses(prev => ({ ...prev, [key]: v }))} />
                <Label htmlFor={`group-license-${key}`} className="text-sm font-normal">{t(`settings.group_license_${key}`)}</Label>
              </div>)}
            </fieldset>
            <div className="space-y-1 pt-1">
              <HelpLabel title={t('settings.approval_group_name_keyword')} description={<p>{t('settings.approval_group_name_keyword_hint')}</p>} labelClassName="text-sm font-normal" />
              <Input value={groupNameKeywordLeave} onChange={(e) => setGroupNameKeywordLeave(e.target.value)}
                placeholder={t('settings.approval_group_name_keyword_ph')} />
              <p className="text-xs text-muted-foreground">{t('settings.approval_group_name_keyword_hint')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={saveEvents} disabled={savingEvents || (settingsScope !== 'global' && !settingsTarget)}>{t('common.save')}</Button>
            {settingsScope !== 'global' && hasScopeOverride(APPROVAL_SCOPE_KEYS) && (
              <Button size="sm" variant="outline" onClick={() => void resetEventScope(APPROVAL_SCOPE_KEYS)}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(settingsScope))}
              </Button>
            )}
            <span className="text-xs text-muted-foreground">{t('settings.approval_note')}</span>
          </div>
        </CardContent>
      </Card>
      </fieldset>


      <SectionHeading>{t('settings.sec_group_services')}</SectionHeading>

      {/* C#76: Welcome delay/cooldown minimums */}
      <fieldset disabled={!scopedReady} className="min-w-0 disabled:opacity-60">
      <Card data-setting-anchor="settings-welcome">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base flex items-center gap-2"><Clock className="h-4 w-4" />{t('settings.welcome_min_title')}
            <FeatureHelp title={t('settings.welcome_min_title')} description={<p>{t('settings.welcome_min_desc')}</p>} />
          </CardTitle><Badge variant={hasScopeOverride(['welcome_min_delay', 'welcome_min_cooldown']) ? 'default' : 'secondary'}>{scopeSourceLabel(['welcome_min_delay', 'welcome_min_cooldown'])}</Badge></div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs text-muted-foreground">{t('settings.welcome_min_delay')}</Label>
            <Input className="h-8 text-sm w-32" type="number" min={0} max={300} value={welcomeMinDelay} onChange={(e) => setWelcomeMinDelay(Number(e.target.value) || 0)} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t('settings.welcome_min_cooldown')}</Label>
            <Input className="h-8 text-sm w-32" type="number" min={0} max={3600} value={welcomeMinCooldown} onChange={(e) => setWelcomeMinCooldown(Number(e.target.value) || 0)} />
          </div>
          <div className="flex justify-end">
            {settingsScope !== 'global' && hasScopeOverride(['welcome_min_delay', 'welcome_min_cooldown']) && (
              <Button size="sm" variant="outline" onClick={() => void resetEventScope(['welcome_min_delay', 'welcome_min_cooldown'])}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(settingsScope))}</Button>
            )}
            <Button size="sm" onClick={saveWelcomeMinimums} disabled={savingEvents || scopeUnavailable(currentScopeProps)}>{t('common.save')}</Button>
          </div>
        </CardContent>
      </Card>
      </fieldset>

      {/* 用户群 */}
      <UserGroupCard key={`UserGroupCard:${scopeKey}`} {...currentScopeProps}
        overridden={settingsScope !== 'global' && ['user_group', 'user_group_enforce', 'user_group_invite'].some((key) => Object.prototype.hasOwnProperty.call(globalOverrides, key))}
        onReset={() => void resetGlobalScope(['user_group', 'user_group_enforce', 'user_group_invite'])} />
      {renderGlobalGroup('event_response')}
      {/* 自动清理好友与群聊 */}
      <CleanupSettingsCard />
      </SettingsPanel>
      <SettingsPanel value="reply">
      <SectionHeading>{t('settings.sec_reply')}</SectionHeading>

      <SettingGroup searchId="settings-reply">
        <SettingSwitch help searchId="settings-quote-reply" title={t('settings.quote_reply')} desc={t('settings.quote_reply_desc')} checked={quoteReply} onToggle={toggleQuoteReply} />
        <SettingSwitch searchId="settings-auto-card" title={t('settings.auto_card')} desc={t('settings.auto_card_desc')} note={t('feature_help.auto_card_scope')} checked={autoCard} onToggle={toggleAutoCard} />
        <SnAutoSetting />
        <SettingSwitch help searchId="settings-respond-self" title={t('settings.respond_self')} desc={t('settings.respond_self_desc')} checked={respondSelf} onToggle={toggleRespondSelf} />
        <SettingSwitch searchId="settings-roll-reason" title={t('settings.roll_reason_off')} desc={t('settings.roll_reason_off_desc')} checked={rollReasonOff} onToggle={toggleRollReasonOff} />
        <SettingSwitch searchId="settings-forward-long" title={t('settings.forward_long')} desc={t('settings.forward_long_desc')} note={t('feature_help.forward_scope')} checked={forwardLong} onToggle={toggleForwardLong} />
        <SettingRow searchId="settings-forward-threshold" title={t('settings.forward_threshold')} desc={t('settings.forward_threshold_desc')}>
          <Input type="number" min={1} max={100000} disabled={!forwardLong} className="h-9 w-28 text-sm"
            value={forwardThreshold} onChange={(e) => setForwardThreshold(Number(e.target.value))} />
          <Button size="sm" onClick={saveForwardThreshold} disabled={!forwardLong}>{t('common.save')}</Button>
        </SettingRow>
        <SettingSwitch
          searchId="settings-segment"
          title={t('settings.seg_enabled')}
          desc={t('settings.seg_enabled_desc')}
          note={t('settings.seg_enabled_desc')}
          checked={segEnabled}
          onToggle={async (v) => {
            setSegEnabled(v);
            try { const d = await putJson('/system/reply-segment', { enabled: v, len: segLen }); acceptSegLen(Number(d.len) || 600); toast({ title: t('common.save_success') }); }
            catch (e) { setSegEnabled(!v); toast({ title: (e as Error).message, variant: 'destructive' }); }
          }}
        />
        <SettingRow searchId="settings-segment-length" title={t('settings.seg_len')} desc={t('settings.seg_len_desc')} note={t('feature_help.segment_limits')}>
          <Input type="number" min={100} max={1000} disabled={!segEnabled} className="h-9 w-24 text-sm" value={segLen} onChange={(e) => setSegLen(Number(e.target.value))} />
          <Button size="sm" onClick={saveSegLen} disabled={segSaving || !segEnabled}>{t('common.save')}</Button>
        </SettingRow>
        <SettingRow searchId="settings-nick-wrap" title={t('settings.nick_wrap')} desc={t('settings.nick_wrap_desc')}
          extra={<p className="text-xs text-muted-foreground mt-0.5 font-mono">{nickPre}{t('settings.nick_sample')}{nickSuf}</p>}>
          <Input className="h-9 w-14 text-sm text-center" maxLength={4} placeholder="<" value={nickPre} onChange={(e) => setNickPre(e.target.value)} />
          <Input className="h-9 w-14 text-sm text-center" maxLength={4} placeholder=">" value={nickSuf} onChange={(e) => setNickSuf(e.target.value)} />
          <Button size="sm" onClick={saveNickWrap} disabled={nickSaving}>{t('common.save')}</Button>
        </SettingRow>
      </SettingGroup>

      <MessageFormatCard key={`MessageFormatCard:${scopeKey}`} {...currentScopeProps}
        overridden={settingsScope !== 'global' && Object.prototype.hasOwnProperty.call(globalOverrides, 'message_format')}
        onReset={() => void resetGlobalScope(['message_format'])} />
      <BotMessageCard key={`BotMessageCard:${scopeKey}`} {...currentScopeProps} />
      <SnBannerCard key={`SnBannerCard:${scopeKey}`} {...currentScopeProps} />
      {renderGlobalGroup('response_switches')}
      {renderGlobalGroup('deck_display')}
      </SettingsPanel>
      <SettingsPanel value="media">
      <SectionHeading>{t('settings.sec_data')}</SectionHeading>

      <SettingGroup searchId="settings-data">
        <SettingSwitch help searchId="settings-save-images" title={t('settings.save_images')} desc={t('settings.save_images_desc')} checked={!!globals.save_log_images} onToggle={(value) => void saveGlobal('save_log_images', value)} />
        {settingsScope !== 'global' && Object.prototype.hasOwnProperty.call(globalOverrides, 'save_log_images') && <div className="flex justify-end py-3"><Button size="sm" variant="outline" onClick={() => void resetGlobalScope(['save_log_images'])}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(settingsScope))}</Button></div>}
      </SettingGroup>

      {/* 图片发送方式 */}
      <ImageSendCard key={`ImageSendCard:${scopeKey}`} {...currentScopeProps}
        overridden={settingsScope !== 'global' && Object.prototype.hasOwnProperty.call(globalOverrides, 'image_send')}
        onReset={() => void resetGlobalScope(['image_send'])} />

      {/* 图床 */}
      <ImageHostCard key={`ImageHostCard:${scopeKey}`} {...currentScopeProps}
        overridden={settingsScope !== 'global' && Object.prototype.hasOwnProperty.call(globalOverrides, 'image_host')}
        onReset={() => void resetGlobalScope(['image_host'])} />
      {settingsScope === 'global' && scopedReady && <StatisticsRetentionCard
        key={`${globals.roll_stats_keep_days}/${globals.performance_keep_days}`}
        rollDays={Number(globals.roll_stats_keep_days ?? 0)} performanceDays={Number(globals.performance_keep_days ?? 30)}
        onSaved={() => void loadGlobals()} />}
      {/* 聊天记录保留期 */}
      <ChatRetentionCard key={`ChatRetentionCard:${scopeKey}`} {...currentScopeProps}
        overridden={settingsScope !== 'global' && ['chat_retention_days', 'chat_persist'].some((key) => Object.prototype.hasOwnProperty.call(globalOverrides, key))}
        onReset={() => void resetGlobalScope(['chat_retention_days', 'chat_persist'])} />
      </SettingsPanel>
      <SettingsPanel value="advanced">
      <SectionHeading>{t('settings.sec_network')}</SectionHeading>

      {/* ── JS 插件网络访问（T8，默认放行对齐海豹）── */}
      <Card data-setting-anchor="settings-js-fetch">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Globe className="h-4 w-4" />{t('settings.js_fetch_title')}
            <FeatureHelp title={t('settings.js_fetch_title')} description={<><p>{t('settings.js_fetch_desc')}</p><p>{t('settings.js_fetch_strict_desc')}</p></>} />
          </CardTitle>
          <CardDescription>{t('settings.js_fetch_desc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded border p-2.5">
            <div className="space-y-0.5">
              <HelpLabel title={t('settings.js_fetch_strict_title')} description={<p>{t('settings.js_fetch_strict_desc')}</p>} labelClassName="text-sm font-medium" />
              <p className="text-xs text-muted-foreground">{t('settings.js_fetch_strict_desc')}</p>
            </div>
            <Switch checked={jsFetchStrict} onCheckedChange={(value) => void toggleJsFetchStrict(value)} />
          </div>
        </CardContent>
      </Card>
      {renderGlobalGroup('external_request')}

      <SectionHeading>{t('settings.sec_maintenance')}</SectionHeading>

      <TraySettingsCard />
      <KeepAliveSettingsCard />
      <SettingGroup searchId="settings-maintenance">
        <SettingSwitch searchId="settings-autostart" title={t('settings.autostart')} desc={t(autostartByApp ? 'settings.autostart_app_desc' : 'settings.autostart_desc')} note={t(autostartByApp ? 'settings.autostart_app_desc' : 'settings.autostart_desc')} checked={autostart} onToggle={toggleAutostart} />
      </SettingGroup>
      </SettingsPanel>
      <SettingsPanel value="security">
      <SectionHeading>{t('settings.sec_security')}</SectionHeading>
      <Card data-setting-anchor="settings-plugin-verify">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{t('settings.plugin_verify_title')}
            <FeatureHelp title={t('settings.plugin_verify_title')} description={<><p>{t('settings.plugin_verify_desc')}</p><p>{t('settings.plugin_verify_hint')}</p></>} />
          </CardTitle>
          <CardDescription>{t('settings.plugin_verify_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea value={pluginKey} onChange={(e) => setPluginKey(e.target.value)} rows={4} placeholder={t('settings.plugin_verify_placeholder')} />
          <div className="flex justify-end"><Button size="sm" onClick={() => void savePluginVerify()}>{t('common.save')}</Button></div>
        </CardContent>
      </Card>
      {renderGlobalGroup('identity_binding')}
      <IdentityEmailSettings />
      <SensitiveWordCard />
      </SettingsPanel>
      </SettingsWorkspace>
      {dlg.node}
      {guard.node}
    </div>
  );
};



// ── 聊天记录保留期 ─────────────────────────────────────────
function StatisticsRetentionCard({ rollDays, performanceDays, onSaved }: {
  rollDays: number; performanceDays: number; onSaved: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [rolls, setRolls] = React.useState(String(rollDays));
  const [performance, setPerformance] = React.useState(String(performanceDays));
  const [saving, setSaving] = React.useState(false);
  const valid = [rolls, performance].every(value => /^\d{1,4}$/.test(value) && Number(value) <= 3650);
  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await putJson('/system/global', { scope: 'global', values: {
        roll_stats_keep_days: Number(rolls), performance_keep_days: Number(performance),
      } });
      onSaved();
      toast({ title: t('common.save_success') });
    } catch (error) { toast({ title: t('common.save_fail'), description: String(error), variant: 'destructive' }); }
    finally { setSaving(false); }
  }
  return <Card data-setting-anchor="settings-stats-retention">
    <CardHeader><CardTitle>{t('statistics.retention')}</CardTitle><CardDescription>{t('statistics.retention_hint')}</CardDescription></CardHeader>
    <CardContent className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">{t('statistics.roll_retention')}<Input type="number" min={0} max={3650} value={rolls} onChange={e => setRolls(e.target.value)} /></label>
      <label className="space-y-1 text-sm">{t('statistics.perf_retention')}<Input type="number" min={0} max={3650} value={performance} onChange={e => setPerformance(e.target.value)} /></label>
      <Button type="button" className="w-fit" disabled={!valid || saving} onClick={save}>{t('common.save')}</Button>
    </CardContent>
  </Card>;
}

const ChatRetentionCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [days, setDays] = useTourState(7, 7);
  const [persist, setPersist] = useTourState(false, false);
  const [saving, setSaving] = useTourState(false, false);
  const { ready, status } = useScopedLoader(scopeProps, (d) => {
        setDays(Number(d.values?.chat_retention_days ?? 7));
        setPersist(!!d.values?.chat_persist);
  });
  const togglePersist = async (value: boolean) => {
    if (!ready || saving || scopeUnavailable(scopeProps)) return;
    setSaving(true);
    try {
      const d = await putJson('/system/global', scopedBody(scopeProps, { chat_persist: value })) as any;
      setPersist(!!(d.values?.chat_persist ?? value));
      toast({ title: t('common.save_success') });
    }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSaving(false); }
  };
  const save = async () => {
    if (!ready || saving) return;
    if (scopeUnavailable(scopeProps)) return;
    setSaving(true);
    try {
      const d = await putJson('/system/global', scopedBody(scopeProps, { chat_retention_days: days })) as any;
      setDays(Number(d.values?.chat_retention_days ?? days));
      toast({ title: t('common.save_success') });
    }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSaving(false); }
  };
  return (
    <Card data-setting-anchor="settings-chat-retention">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-1.5">{t('chatcfg.title')}
          <FeatureHelp title={t('chatcfg.title')} description={<><p>{t('chatcfg.desc')}</p><p>{t('chatcfg.hint')}</p></>} />
        </CardTitle>
        <CardDescription>{t('feature_help.chat_retention_note')}</CardDescription>
      </CardHeader>
      {status}
      <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between rounded border p-2.5">
          <div className="space-y-0.5">
            <Label className="text-sm font-medium">{t('chatcfg.persist')}</Label>
            <p className="text-xs text-muted-foreground">{t('chatcfg.persist_desc')}</p>
          </div>
          <Switch checked={persist} disabled={scopeUnavailable(scopeProps)} onCheckedChange={(value) => void togglePersist(value)} />
        </div>
        <div className="flex items-end gap-2">
        <div className="space-y-1">
          <Label className="text-xs">{t('chatcfg.days')}</Label>
          <Input type="number" min={0} max={3650} className="h-9 w-28"
            value={days} onChange={(e) => setDays(Math.max(0, parseInt(e.target.value) || 0))} />
        </div>
        {scopeProps.overridden && <Button size="sm" variant="outline" onClick={scopeProps.onReset}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}</Button>}
        <Button size="sm" onClick={save} disabled={saving || scopeUnavailable(scopeProps)}>{t('common.save')}</Button>
        </div>
      </CardContent>
      </fieldset>
    </Card>
  );
};

// ── C#51: 用户群 ─────────────────────────────────────────────────
const UserGroupCard: React.FC<ScopedCardProps> = (scopeProps) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [group, setGroup] = useTourState('', '');
  const [enforce, setEnforce] = useTourState(false, false);
  const [invite, setInvite] = useTourState(true, true);
  const [saving, setSaving] = useTourState(false, false);
  const { ready, status } = useScopedLoader(scopeProps, (d) => {
        setGroup(d.values?.user_group || '');
        setEnforce(!!d.values?.user_group_enforce);
        setInvite(d.values?.user_group_invite !== false);
  });
  const save = async () => {
    if (!ready || saving) return;
    if (scopeUnavailable(scopeProps)) return;
    setSaving(true);
    try {
      const d = await putJson('/system/global', scopedBody(scopeProps, { user_group: group.trim(), user_group_enforce: enforce, user_group_invite: invite })) as any;
      setGroup(d.values?.user_group || ''); setEnforce(!!d.values?.user_group_enforce); setInvite(d.values?.user_group_invite !== false);
      toast({ title: t('common.save_success') });
    }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setSaving(false); }
  };
  return (
    <Card data-setting-anchor="settings-user-group">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-1.5">{t('usergroup.title')}
          <FeatureHelp title={t('usergroup.title')} description={<><p>{t('usergroup.desc')}</p><p>{t('usergroup.hint')}</p></>} />
        </CardTitle>
        <CardDescription>{t('usergroup.desc')}</CardDescription>
      </CardHeader>
      {status}
      <fieldset disabled={!ready || saving} className="min-w-0">
      <CardContent className="space-y-3">
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1 max-w-xs">
            <Label className="text-xs">{t('usergroup.group')}</Label>
            <Input className="h-9" placeholder={t('usergroup.group_ph')} value={group} onChange={(e) => setGroup(e.target.value)} />
          </div>
          {scopeProps.overridden && <Button size="sm" variant="outline" onClick={scopeProps.onReset}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />{t(scopeResetKey(scopeProps.scope))}</Button>}
          <Button size="sm" onClick={save} disabled={saving || scopeUnavailable(scopeProps)}>{t('common.save')}</Button>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={enforce} onCheckedChange={setEnforce} />
          <Label className="text-sm font-normal">{t('usergroup.enforce')}</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={invite} onCheckedChange={setInvite} />
          <Label className="text-sm font-normal">{t('usergroup.invite')}</Label>
        </div>
        <p className="text-xs text-muted-foreground">{t('usergroup.hint')}</p>
      </CardContent>
      </fieldset>
    </Card>
  );
};

export default SettingsPage;
