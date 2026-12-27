import React from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import { FeatureHelp } from '@/components/ui/feature-help';
import { HelpLabel } from '@/components/ui/help-label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChevronDown, ExternalLink, KeyRound, ScanLine } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { QRCodeSVG } from 'qrcode.react';
import { useToast } from '@/hooks/use-toast';
import type { Adapter, AdapterFormData, AdapterType } from '@/types/adapter';
import { PlatformIcon } from '@/components/platform-icon';
import apiClient from '@/lib/api-client';
import { officialWebhookUrl } from '@/lib/adapter-connection';
import { openExternalUrl, prefersJumpLogin } from '@/lib/app-bridge';
import { OfficialWebhookWarning } from './official-webhook-warning';

/** Auto-correct URL to proper ws:// or wss:// format */
function normalizeUrl(raw: string): string {
  const t = raw.trim();
  if (!t) return t;
  // Already starts with ws:// or wss:// → keep
  if (/^wss?:\/\//.test(t)) return t;
  // https:// → wss://
  if (/^https:\/\//.test(t)) return t.replace(/^https/, 'wss');
  // http:// → ws://
  if (/^http:\/\//.test(t)) return t.replace(/^http/, 'ws');
  // No protocol → prepend ws://
  return 'ws://' + t;
}

const adapterFormSchema = z.object({
  name: z.string().trim().max(50).default(''),
  type: z.enum(['onebot_v11', 'milky', 'qq_official', 'discord', 'kook', 'openopq'] as const),
  // OneBot uses forward/reverse WebSocket; Milky currently uses forward WebSocket.
  connectionMode: z.enum(['forward_ws', 'reverse_ws', 'http'] as const).optional(),
  endpoint: z.string().optional(),
  eventEndpoint: z.string().optional(),
  accessToken: z.string().optional(),
  appId: z.string().optional(),
  appSecret: z.string().optional(),
  qqNumber: z.string().regex(/^\d{0,12}$/, 'adapters.openopq_qq_error').optional(),
  openopqTransport: z.enum(['forward_ws', 'reverse_ws']).optional().default('forward_ws'),
  forceVerifyImageResource: z.boolean().optional().default(false),
  subscribeGroupMemberEvents: z.boolean().optional().default(true),
  autoAcknowledgeInteractions: z.boolean().optional().default(true),
  qqRichReplies: z.enum(['off', 'markdown', 'math']).default('markdown'),
  qqInteractions: z.enum(['off', 'links', 'buttons']).default('buttons'),
  qqReceiveMode: z.enum(['gateway', 'webhook']).default('gateway'),
  heartApiKey: z.string().optional(),
  clearHeartApiKey: z.boolean().optional().default(false),
  enabled: z.boolean().optional().default(true),
});

type FormValues = z.infer<typeof adapterFormSchema>;
type FormInput = z.input<typeof adapterFormSchema>;
type FormMode = NonNullable<FormValues['connectionMode']>;
/** 新增时预先选中的平台，与列表的第一项一致。 */
const DEFAULT_TYPE: AdapterType = 'qq_official';

function initialConnectionMode(adapter?: Adapter | null): FormMode | undefined {
  if (!adapter) return undefined;
  if (adapter.type !== 'milky') return adapter.connectionMode as FormMode | undefined;
  return 'forward_ws';
}

interface AdapterFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: AdapterFormData) => Promise<void>;
  adapter?: Adapter | null;
}

export const AdapterForm: React.FC<AdapterFormProps> = ({ open, onOpenChange, onSubmit, adapter }) => {
  const { t } = useTranslation();
  const toast = useToast();
  const isEdit = !!adapter;
  const [qr, setQr] = React.useState<{ sessionId: string; url: string } | null>(null);
  const [qrBusy, setQrBusy] = React.useState(false);
  const [qrSaving, setQrSaving] = React.useState(false);
  const qrPollingRef = React.useRef(false);
  const qrGeneration = React.useRef(0);
  const [manualLogin, setManualLogin] = React.useState(isEdit);
  const [showQr, setShowQr] = React.useState(false);
  const [advanced, setAdvanced] = React.useState(false);
  const jumpLogin = prefersJumpLogin();

  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(adapterFormSchema),
    defaultValues: {
      name: adapter?.name ?? '',
      type: (adapter?.type as AdapterType) ?? DEFAULT_TYPE,
      connectionMode: initialConnectionMode(adapter),   // C#54: 新增时不预选，渐进式引导
      endpoint: adapter?.endpoint ?? '',
      eventEndpoint: adapter?.eventEndpoint ?? '',
      accessToken: adapter?.accessToken ?? '',
      appId: adapter?.appId ?? '',
      appSecret: '',
      qqNumber: adapter?.type === 'openopq' ? adapter.qqNumber ?? '' : '',
      openopqTransport: adapter?.openopqTransport === 'reverse_ws' ? 'reverse_ws' : 'forward_ws',
      forceVerifyImageResource: adapter?.forceVerifyImageResource ?? false,
      subscribeGroupMemberEvents: adapter?.subscribeGroupMemberEvents ?? true,
      autoAcknowledgeInteractions: adapter?.autoAcknowledgeInteractions ?? true,
      qqRichReplies: adapter?.qqRichReplies ?? 'markdown',
      qqInteractions: adapter?.qqInteractions ?? 'buttons',
      qqReceiveMode: adapter?.qqReceiveMode === 'webhook' ? 'webhook' : 'gateway',
      heartApiKey: '',
      clearHeartApiKey: false,
      enabled: adapter?.enabled ?? true,
    },
  });
  const { register, handleSubmit, setValue, watch, getValues, reset, setError, clearErrors, formState: { errors, isSubmitting } } = form;

  React.useEffect(() => {
    if (open) {
      setManualLogin(isEdit); setAdvanced(adapter?.qqReceiveMode === 'webhook');
      reset({
        name: adapter?.name ?? '',
        type: (adapter?.type as AdapterType) ?? DEFAULT_TYPE,
        connectionMode: initialConnectionMode(adapter),   // C#54: 新增时不预选，渐进式引导
        endpoint: adapter?.endpoint ?? '',
        eventEndpoint: adapter?.eventEndpoint ?? '',
        accessToken: adapter?.accessToken ?? '',
        appId: adapter?.appId ?? '',
        appSecret: '',
        qqNumber: adapter?.type === 'openopq' ? adapter.qqNumber ?? '' : '',
        openopqTransport: adapter?.openopqTransport === 'reverse_ws' ? 'reverse_ws' : 'forward_ws',
        forceVerifyImageResource: adapter?.forceVerifyImageResource ?? false,
        subscribeGroupMemberEvents: adapter?.subscribeGroupMemberEvents ?? true,
        autoAcknowledgeInteractions: adapter?.autoAcknowledgeInteractions ?? true,
        qqRichReplies: adapter?.qqRichReplies ?? 'markdown',
        qqInteractions: adapter?.qqInteractions ?? 'buttons',
        qqReceiveMode: adapter?.qqReceiveMode === 'webhook' ? 'webhook' : 'gateway',
        heartApiKey: '',
        clearHeartApiKey: false,
        enabled: adapter?.enabled ?? true,
      });
    }
  }, [open, adapter, reset]);

  React.useEffect(() => () => { ++qrGeneration.current; qrPollingRef.current = false; }, []);

  React.useEffect(() => {
    if (!open) {
      ++qrGeneration.current;
      qrPollingRef.current = false;
      setQr(null);
      setQrBusy(false);
    }
  }, [open]);

  const handleFormSubmit = async (data: FormValues) => {
    const heartApiKey = (data.heartApiKey ?? '').trim();
    if (data.clearHeartApiKey) data.heartApiKey = '';
    else if (isEdit && !heartApiKey) delete (data as Partial<FormValues>).heartApiKey;
    else data.heartApiKey = heartApiKey;
    delete (data as Partial<FormValues>).clearHeartApiKey;

    if (data.type === 'openopq') {
      // 内置登录必须带骰子之间的 Key：新增时必填，编辑时留空 = 保持原 Key，不能清空。
      const qq = (data.qqNumber ?? '').trim();
      if (!/^[1-9]\d{4,11}$/.test(qq)) {
        setError('qqNumber', { message: t('adapters.openopq_qq_error') });
        return;
      }
      if ((!isEdit || data.heartApiKey !== undefined) && !/^bdc_[A-Za-z0-9_-]{8,252}$/.test(data.heartApiKey ?? '')) {
        setError('heartApiKey', { message: t('adapters.openopq_key_required') });
        return;
      }
      data.qqNumber = qq;
      data.connectionMode = 'reverse_ws';
      data.endpoint = '';
      delete (data as Partial<FormValues>).accessToken;
      await onSubmit(data as AdapterFormData);
      onOpenChange(false);
      return;
    }
    if (data.type === 'milky') {
      const endpoint = (data.endpoint ?? '').trim();
      const eventEndpoint = (data.eventEndpoint ?? '').trim();
      const accessToken = (data.accessToken ?? '').trim();
      if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
        setError('endpoint', { message: t('adapters.milky_endpoint_error') });
        return;
      }
      const normalizedEventEndpoint = normalizeUrl(eventEndpoint);
      if (!eventEndpoint || !/^wss?:\/\//i.test(normalizedEventEndpoint)) {
        setError('eventEndpoint', { message: t('adapters.milky_event_endpoint_error') });
        return;
      }
      data.connectionMode = 'forward_ws';
      data.endpoint = endpoint;
      data.eventEndpoint = normalizedEventEndpoint;
      data.accessToken = accessToken || undefined;
      await onSubmit(data as AdapterFormData);
      onOpenChange(false);
      return;
    }
    if (data.type === 'discord' || data.type === 'kook') {
      // Token 型适配器：只需 Bot Token；编辑时留空 = 保持原 Token 不变。
      const token = (data.accessToken ?? '').trim();
      if (!token && !isEdit) {
        setError('accessToken', { message: t('adapters.token_required') });
        return;
      }
      data.endpoint = '';
      data.connectionMode = 'forward_ws';
      if (isEdit && !token) delete (data as Partial<FormValues>).accessToken;
      await onSubmit(data as AdapterFormData);
      onOpenChange(false);
      return;
    }
    if (data.type === 'qq_official') {
      if (!data.appId?.trim() || (!isEdit && !data.appSecret?.trim())) {
        setError('appId', { message: t('adapters.official_credentials_required') });
        return;
      }
      data.appId = data.appId.trim();
      if (isEdit && !data.appSecret?.trim()) delete data.appSecret;
      delete data.qqNumber;
      data.endpoint = '';
      data.connectionMode = 'forward_ws';
      await onSubmit(data as AdapterFormData);
      onOpenChange(false);
      return;
    }
    const mode = data.connectionMode;
    if (!mode) { setError('root', { message: t('adapters.choose_mode') }); return; }
    const raw = (data.endpoint ?? '').trim();

    if (mode === 'reverse_ws') {
      // Strict port validation
      const num = parseInt(raw, 10);
      if (isNaN(num) || num < 1 || num > 65535 || !/^\d+$/.test(raw)) {
        setError('endpoint', { message: t('adapters.port_error') });
        return;
      }
      data.endpoint = String(num);
    } else {
      // URL validation + auto-correction
      const corrected = normalizeUrl(raw);
      data.endpoint = corrected;
      try {
        const url = new URL(corrected);
        if (!['ws:', 'wss:'].includes(url.protocol)) {
          setError('endpoint', { message: t('adapters.url_error') });
          return;
        }
      } catch {
        setError('endpoint', { message: t('adapters.url_error') });
        return;
      }
    }

    clearErrors('endpoint');
    await onSubmit(data as AdapterFormData);
    onOpenChange(false);
  };

  const startQrLogin = async () => {
    const generation = ++qrGeneration.current;
    qrPollingRef.current = false;
    setQrBusy(true);
    try {
      const start = await apiClient.post<{ sessionId: string; url: string }>('/adapters/qq-official/qr/start');
      if (generation !== qrGeneration.current) return;
      const session = start.data;
      setQr(session);
      if (jumpLogin) openExternalUrl(session.url);
      qrPollingRef.current = true;
      const poll = async (): Promise<void> => {
        if (!qrPollingRef.current || generation !== qrGeneration.current) return;
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        if (!qrPollingRef.current || generation !== qrGeneration.current) return;
        const result = await apiClient.get<{ status: string; appId?: string; appSecret?: string }>(`/adapters/qq-official/qr/${encodeURIComponent(session.sessionId)}`);
        if (!qrPollingRef.current || generation !== qrGeneration.current) return;
        if (result.data.status === 'completed' && result.data.appId && result.data.appSecret) {
          setValue('appId', result.data.appId); setValue('appSecret', result.data.appSecret); qrPollingRef.current = false; setQr(null); setQrSaving(true);
          const current = getValues();
          await handleFormSubmit(adapterFormSchema.parse({ ...current, type: 'qq_official', appId: result.data.appId, appSecret: result.data.appSecret }));
          setQrSaving(false); setQrBusy(false);
          toast({ title: t('adapters.qr_saved') }); onOpenChange(false); return;
        }
        if (result.data.status === 'expired') { qrPollingRef.current = false; setQr(null); setQrBusy(false); return; }
        await poll();
      };
      await poll();
    } catch (error) {
      if (generation !== qrGeneration.current) return;
      qrPollingRef.current = false;
      const message = error instanceof Error ? error.message : t('adapters.qr_error');
      setError('appId', { message });
      toast({ title: t('adapters.qr_failed'), description: message, variant: 'destructive' });
      setQr(null); setQrBusy(false); setQrSaving(false);
    }
  };

  const mode = watch('connectionMode');
  const type = watch('type');
  const official = type === 'qq_official';
  const milky = type === 'milky';
  const tokenBot = type === 'discord' || type === 'kook';   // 仅需 Bot Token 的平台
  const builtin = type === 'openopq';
  const isReverse = mode === 'reverse_ws';
  const modeChosen = mode === 'forward_ws' || mode === 'reverse_ws';   // C#54: gate later fields
  // Label: "连接地址" for forward/http, "端口" for reverse
  const endpointLabel = isReverse ? t('common.port') : t('adapters.address');
  const endpointPlaceholder = milky
    ? 'http://127.0.0.1:8080'
    : isReverse
    ? t('adapters.port_placeholder')
    : 'ws://192.168.6.245:3001';
  const loginLink = 'py-1 text-xs text-muted-foreground hover:text-primary';
  const loginLinks = <>
    {jumpLogin && !manualLogin && <button type="button" className={loginLink} onClick={() => setShowQr(!showQr)}>
      {showQr ? t('adapters.qr_open_qq') : t('adapters.qr_show_code')}
    </button>}
    <button type="button" className={loginLink} onClick={() => {
      ++qrGeneration.current; qrPollingRef.current = false; setQr(null); setQrBusy(false); setShowQr(false); setManualLogin(!manualLogin);
    }}>{manualLogin ? t('adapters.qr_switch') : <>{t('adapters.manual_input')} <strong>AppID{t('adapters.and')}AppSecret</strong></>}</button>
  </>;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!isSubmitting && !qrSaving) onOpenChange(next); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5 pr-6">{isEdit ? t('adapters.edit_title') : t('adapters.add_title')}
            <FeatureHelp title={isEdit ? t('adapters.edit_title') : t('adapters.add_title')} description={<>
              <p>{isEdit ? t('adapters.edit_subtitle') : t('adapters.add_subtitle')}</p>
              {type === 'milky' && <p>{t('adapters.milky_hint')}</p>}
              {type === 'discord' && <p>{t('adapters.discord_hint')}</p>}
              {type === 'kook' && <p>{t('adapters.kook_hint')}</p>}
              {builtin && <p>{t('adapters.openopq_hint')}</p>}
            </>} />
          </DialogTitle>
          <DialogDescription className="sr-only">{isEdit ? t('adapters.edit_subtitle') : t('adapters.add_subtitle')}</DialogDescription>
        </DialogHeader>
        <Form {...form}><form onSubmit={handleSubmit(async (data) => {
          if (qrBusy) return;
          try { await handleFormSubmit(data); }
          catch (error) { setError('root', { message: error instanceof Error ? error.message : t('common.save_fail') }); }
        }, (invalid) => {
          const messages = Object.values(invalid).flatMap((error) => error?.message ? [String(error.message)] : []);
          setError('root', { message: [t('adapters.validation_failed'), ...messages].join(' ') });
        })} className="space-y-4" autoComplete="off">
          {errors.root && <p role="alert" className="text-sm text-destructive">{errors.root.message}</p>}
          <fieldset disabled={isSubmitting || qrSaving} className="min-w-0 space-y-4">
          <FormField control={form.control} name="name" render={({ field }) => <FormItem>
            <FormLabel>{t('adapters.name')}</FormLabel>
            <FormControl><Input placeholder={t('adapters.name_placeholder')} {...field} /></FormControl>
            <FormMessage />
          </FormItem>} />
          <div className="space-y-2">
            <Label htmlFor="type">{t('adapters.type_label')}</Label>
            {/* C#55: 编辑时不允许修改适配器平台 */}
            <Select
              value={watch('type')}
              onValueChange={(v) => {
                ++qrGeneration.current; qrPollingRef.current = false; setQr(null); setQrBusy(false); setShowQr(false);
                setValue('type', v as AdapterType);
                if (v === 'milky') setValue('connectionMode', 'forward_ws');
              }}
              disabled={isEdit}
            >
              <SelectTrigger id="type"><SelectValue placeholder={t('adapters.type_label')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="qq_official"><span className="inline-flex items-center gap-2"><PlatformIcon platform="qq_official" />{t('platforms.qq_official')} 2.0</span></SelectItem>
                <SelectItem value="discord"><span className="inline-flex items-center gap-2"><PlatformIcon platform="discord" />Discord</span></SelectItem>
                <SelectItem value="kook"><span className="inline-flex items-center gap-2"><PlatformIcon platform="kook" />KOOK</span></SelectItem>
                <SelectItem value="onebot_v11"><span className="inline-flex items-center gap-2"><PlatformIcon platform="onebot_v11" />OneBot v11</span></SelectItem>
                <SelectItem value="milky"><span className="inline-flex items-center gap-2"><PlatformIcon platform="milky" />Milky</span></SelectItem>
                <SelectItem value="openopq"><span className="inline-flex items-center gap-2"><PlatformIcon platform="openopq" />{t('adapters.type_openopq')}</span></SelectItem>
              </SelectContent>
            </Select>
          </div>
          {builtin ? <>
           <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">{t('adapters.openopq_hint')}</div>
           <div className="space-y-2">
             <Label htmlFor="qqNumber">{t('adapters.openopq_qq')}</Label>
             <Input id="qqNumber" inputMode="numeric" autoComplete="off" placeholder="123456789" {...register('qqNumber')} />
             {errors.qqNumber && <p className="text-xs text-destructive">{t('adapters.openopq_qq_error')}</p>}
           </div>
           <div className="space-y-2">
             <HelpLabel htmlFor="openopqTransport" title={t('adapters.openopq_transport')} description={<p>{t('adapters.openopq_transport_hint')}</p>} />
             <Select value={watch('openopqTransport') ?? 'forward_ws'} onValueChange={(v) => setValue('openopqTransport', v as FormValues['openopqTransport'])}>
               <SelectTrigger id="openopqTransport"><SelectValue /></SelectTrigger>
               <SelectContent>
                 <SelectItem value="forward_ws">{t('adapters.openopq_transport_forward')}</SelectItem>
                 <SelectItem value="reverse_ws">{t('adapters.openopq_transport_reverse')}</SelectItem>
               </SelectContent>
             </Select>
           </div>
          </> : milky ? <>
           <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">{t('adapters.milky_hint')}</div>
           <div className="space-y-2"><Label htmlFor="endpoint">{t('adapters.milky_endpoint')}</Label><Input id="endpoint" inputMode="url" autoComplete="off" placeholder={endpointPlaceholder} {...register('endpoint')} />{errors.endpoint && <p className="text-xs text-destructive">{errors.endpoint.message}</p>}</div>
           <div className="space-y-2"><Label htmlFor="eventEndpoint">{t('adapters.milky_event_endpoint')}</Label><Input id="eventEndpoint" inputMode="url" autoComplete="off" placeholder="ws://127.0.0.1:8080/event" {...register('eventEndpoint')} />{errors.eventEndpoint && <p className="text-xs text-destructive">{errors.eventEndpoint.message}</p>}</div>
           <div className="space-y-2"><Label htmlFor="accessToken">{t('adapters.milky_access_token')}{isEdit ? `（${t('adapters.token_keep')}）` : ''}</Label><Input id="accessToken" type="password" autoComplete="new-password" {...register('accessToken')} />{errors.accessToken && <p className="text-xs text-destructive">{errors.accessToken.message}</p>}</div>
          </> : tokenBot ? <>
           <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
             {type === 'discord' ? t('adapters.discord_hint') : t('adapters.kook_hint')}
           </div>
           <div className="space-y-2">
             <Label htmlFor="botToken">Bot Token{isEdit ? `（${t('adapters.token_keep')}）` : ''}</Label>
             <Input id="botToken" type="password" autoComplete="new-password" {...register('accessToken')} />
             {errors.accessToken && <p className="text-xs text-destructive">{errors.accessToken.message}</p>}
           </div>
          </> : official ? <>
          <section className="space-y-2">
            {manualLogin ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="appId">AppID</Label><Input id="appId" autoComplete="off" {...register('appId')} /></div>
                <div className="space-y-2"><Label htmlFor="appSecret">AppSecret</Label><Input id="appSecret" type="password" autoComplete="new-password" placeholder={isEdit ? t('adapters.token_keep') : ''} {...register('appSecret')} /></div>
              </div>
            ) : jumpLogin && !showQr ? (
              <div className="flex flex-col items-center gap-3 py-2">
                <p className="text-center text-sm text-muted-foreground">{qr ? t('adapters.qr_waiting_app') : t('adapters.qr_hint_app')}</p>
                <Button type="button" onClick={() => { if (qr?.url) openExternalUrl(qr.url); else void startQrLogin(); }} disabled={qrBusy}>
                  <ExternalLink className="mr-2 h-4 w-4" />{t(qrBusy && !qr ? 'adapters.qr_loading' : 'adapters.qr_open_qq')}
                </Button>
                {loginLinks}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 rounded-lg border bg-muted/20 p-4 sm:flex-row">
                {/* 取得二维码后放大，方便手机识别 */}
                <div className={`relative flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-md ${qr ? 'w-56' : 'w-44'}`}>
                  <QRCodeSVG className={qr ? 'h-full w-full' : 'h-full w-full blur-[4px] opacity-60'} value={qr?.url ?? 'DiceNext-QQOfficial-Login'} size={256} level="M" includeMargin aria-label={t('adapters.qr_label')} />
                  {!qr && <Button type="button" size="sm" className="absolute top-1/2 -translate-y-1/2" onClick={startQrLogin} disabled={qrBusy}><ScanLine className="h-4 w-4" />{t(qrBusy ? 'adapters.qr_loading' : 'adapters.qr_start')}</Button>}
                </div>
                <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center sm:items-start sm:text-left">
                  <p className="text-sm text-muted-foreground">{t('adapters.qr_hint')}</p>
                  {loginLinks}
                </div>
              </div>
            )}
            {errors.appId && <p role="alert" className="text-xs text-destructive">{errors.appId.message}</p>}
            {manualLogin && loginLinks}
          </section>
          <Button type="button" variant="ghost" className="w-full justify-between" aria-expanded={advanced} aria-controls="official-advanced" onClick={() => setAdvanced(!advanced)}>
            {t('common.advanced_options')}<ChevronDown className={advanced ? 'h-4 w-4 rotate-180 transition-transform' : 'h-4 w-4 transition-transform'} />
          </Button>
          {advanced && <div id="official-advanced" className="space-y-3">
            <div className="space-y-2">
              <HelpLabel htmlFor="qqReceiveMode" title={t('adapters.receive_mode')} description={<p>{t('adapters.official_help')}</p>} />
              <Select value={watch('qqReceiveMode') ?? 'gateway'} onValueChange={(v) => setValue('qqReceiveMode', v as FormValues['qqReceiveMode'])}>
                <SelectTrigger id="qqReceiveMode"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="gateway">WebSocket</SelectItem><SelectItem value="webhook">Webhook</SelectItem></SelectContent>
              </Select>
              {watch('qqReceiveMode') === 'webhook' && <div className="space-y-2 rounded-md bg-muted/30 p-3 text-xs">
                <p>{t('adapters.webhook_help')}</p>
                <OfficialWebhookWarning />
                <code className="block select-text break-all">{officialWebhookUrl(document.baseURI)}</code>
              </div>}
            </div>
              <div className="flex items-start justify-between gap-4 rounded-md border bg-muted/20 p-3">
                <div className="space-y-1">
                  <HelpLabel htmlFor="forceVerifyImageResource" title={t('feature_help.verify_image_title')} description={<p>{t('feature_help.verify_image_desc')}</p>} />
                  <p className="text-xs text-muted-foreground">{t('feature_help.verify_image_desc')}</p>
                </div>
                <Switch id="forceVerifyImageResource" checked={watch('forceVerifyImageResource') ?? false} onCheckedChange={(v) => setValue('forceVerifyImageResource', v)} />
              </div>
              {(['subscribeGroupMemberEvents', 'autoAcknowledgeInteractions'] as const).map((key) => (
                <div key={key} className="flex items-center justify-between gap-4 rounded-md border bg-muted/20 p-3">
                  <HelpLabel htmlFor={key} title={t(`feature_help.${key}_title`)} description={<p>{t(`feature_help.${key}_desc`)}</p>} />
                  <Switch id={key} checked={watch(key)} onCheckedChange={(value) => setValue(key, value)} />
                </div>
              ))}
              <section className="space-y-3 rounded-md border p-3">
                <HelpLabel title={t('qq_rich.title')} description={<p>{t('qq_rich.hint')}</p>} labelClassName="text-sm font-medium" />
                <Label htmlFor="qqRichReplies">{t('qq_rich.style')}</Label>
                <Select value={watch('qqRichReplies')} onValueChange={(v) => setValue('qqRichReplies', v as FormValues['qqRichReplies'])}>
                  <SelectTrigger id="qqRichReplies"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(['off', 'markdown', 'math'] as const).map((v) => <SelectItem key={v} value={v}>{t(`qq_rich.${v}`)}</SelectItem>)}
                  </SelectContent>
                </Select>
                {watch('qqRichReplies') === 'math' && <p className="text-xs text-muted-foreground" role="status">{t('qq_rich.math_hint')}</p>}
                <HelpLabel htmlFor="qqInteractions" title={t('qq_rich.interactions')} description={<p>{t('qq_rich.interaction_hint')}</p>} />
                <Select value={watch('qqInteractions')} disabled={watch('qqRichReplies') === 'off'} onValueChange={(v) => setValue('qqInteractions', v as FormValues['qqInteractions'])}>
                  <SelectTrigger id="qqInteractions"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">{t('common.off')}</SelectItem>
                    <SelectItem value="links">{t('qq_rich.links')}</SelectItem>
                    <SelectItem value="buttons">{t('qq_rich.buttons')}</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{t('qq_rich.interaction_hint')}</p>
              </section>
          </div>}
          </> : <><div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Label htmlFor="mode">{t('adapters.connection_mode')}</Label>
              <FeatureHelp title={t('adapters.connection_mode')} description={<>
                <p>{t('adapters.mode_forward_hint')}</p><p>{t('adapters.mode_reverse_hint')}</p>
              </>} />
            </div>
            <Select value={mode ?? ''} onValueChange={(v) => setValue('connectionMode', v as FormMode)}>
              <SelectTrigger id="mode"><SelectValue placeholder={t('adapters.choose_mode')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="forward_ws">{t('adapters.mode_forward_ws')}</SelectItem>
                <SelectItem value="reverse_ws">{t('adapters.mode_reverse_ws')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* C#54: 选完连接方式后才出现连接地址等信息，渐进式引导 */}
          {modeChosen && (
            <>
              <div className="space-y-2">
                <Label htmlFor="endpoint">{endpointLabel}</Label>
                <Input
                  id="endpoint"
                  placeholder={endpointPlaceholder}
                  inputMode={isReverse ? 'numeric' : 'url'}
                  autoComplete="off"
                  {...register('endpoint')}
                />
                {errors.endpoint && <p className="text-xs text-destructive">{errors.endpoint.message}</p>}
                {isReverse && <p className="text-xs text-muted-foreground">{t('adapters.reverse_hint')}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="accessToken">{t('adapters.access_token')}</Label>
                <Input id="accessToken" type="password" autoComplete="new-password" placeholder={t('adapters.token_placeholder')} {...register('accessToken')} />
              </div>
            </>
          )}
          </>}
          <section className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <div className="flex items-start gap-2">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <HelpLabel htmlFor="heartApiKey" title={builtin && !isEdit ? `${t('adapters.heart_api_key')}（${t('adapters.openopq_key_mandatory')}）` : t('adapters.heart_api_key')} description={<><p>{t('adapters.heart_api_key_desc')}</p><p>{t('cloud.key_warning')}</p></>} />
              </div>
            </div>
            <Input
              id="heartApiKey"
              type="password"
              autoComplete="new-password"
              disabled={watch('clearHeartApiKey')}
              placeholder={adapter?.heartApiKeyConfigured
                ? t('adapters.heart_api_key_set', { tail: adapter.heartApiKeyTail })
                : t('adapters.heart_api_key_unset')}
              {...register('heartApiKey')}
            />
            {errors.heartApiKey && <p className="text-xs text-destructive">{errors.heartApiKey.message}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <a
                href="https://account.dice.zone/dashboard/bindings"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-primary underline-offset-4 hover:underline"
              >
                {t('adapters.heart_api_key_link')}
                <ExternalLink className="h-3 w-3" />
              </a>
              {isEdit && adapter?.heartApiKeyConfigured && !builtin && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    checked={watch('clearHeartApiKey')}
                    onCheckedChange={(checked) => setValue('clearHeartApiKey', checked)}
                  />
                  {t('adapters.heart_api_key_clear')}
                </label>
              )}
            </div>
          </section>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={qrBusy || isSubmitting || (!official && !milky && !tokenBot && !builtin && !modeChosen)}>{isSubmitting || qrSaving ? t('common.saving') : isEdit ? t('common.save_changes') : t('adapters.add')}</Button>
          </DialogFooter>
          </fieldset>
        </form></Form>
      </DialogContent>
    </Dialog>
  );
};
export default AdapterForm;
