import { VariableTextarea, finalTextVariables, replyVariables } from '@/components/reply/variable-picker';
import { useTourState } from '@/components/onboarding/tour-data';
import { tourSamples } from '@/lib/tour-samples';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FeatureHelp } from '@/components/ui/feature-help';
import { HelpLabel } from '@/components/ui/help-label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DatePicker, TimePicker } from '@/components/ui/date-time-picker';
import { useToast } from '@/hooks/use-toast';
import { useDialogs } from '@/hooks/use-dialogs';
import { PlatformIcon, platformLabel } from '@/components/platform-icon';
import { Clock, Plus, Trash2, RefreshCw, Pencil, Save, X, Play } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { nextScheduleRun, scheduleToday, timezoneLabel } from '@/lib/schedule-time';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { runBatch } from '@/lib/batch-operation';

interface Task {
  id: number; name: string; adapterId?: string; platform: string; targetType: string; targetId: string;
  cronTime: string; days: string; content: string; enabled: boolean; lastRun: string;
  action: string; condition: string;
  triggerType: string;   // daily | interval | once
  intervalMin: number;
  onceDate: string;
}

// 开关全局静默作用于整个账号，没有目标会话、内容与条件。
const isSilence = (action: string) => action === 'silence' || action === 'unsilence';
const blankForm = { name: '', adapterId: '', platform: 'onebot_v11', targetType: 'group', targetId: '', cronTime: '09:00', days: '', content: '', action: 'send', condition: '', triggerType: 'daily', intervalMin: 30, onceDate: '' };

// 条件搭建器：把 condition 字符串拆成可视化选项（旧数据里非 inactive>=N 的串归入 custom 原样保留）。
type CondKind = 'none' | 'inactive' | 'custom';
const parseCond = (c: string): { kind: CondKind; n: number } => {
  const s = (c || '').trim();
  if (!s) return { kind: 'none', n: 7 };
  const m = /^inactive\s*>=\s*(\d+)$/i.exec(s);
  if (m) return { kind: 'inactive', n: Number(m[1]) };
  return { kind: 'custom', n: 7 };
};

export const SchedulesPage: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const dlg = useDialogs(t);
  const [tasks, setTasks] = useTourState<Task[]>([], tourSamples.tasks);
  const [loading, setLoading] = useTourState(true, false);
  const [form, setForm] = useTourState({ ...blankForm }, tourSamples.scheduleForm);
  const [daySet, setDaySet] = useTourState<Set<number>>(new Set(), new Set([6]));
  const [editingId, setEditingId] = useTourState<number | null>(null, null);
  const [accounts, setAccounts] = useTourState<{ id: string; label: string; short: string; platform: string }[]>([], tourSamples.accounts);
  const [condKind, setCondKind] = useTourState<CondKind>('none', 'none');
  const [condN, setCondN] = useState(7);
  const [editorOpen, setEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const operationLock = React.useRef(false);
  const [baseline, setBaseline] = useState('');
  const snapshot = (value = form, days = daySet, kind = condKind, n = condN) => JSON.stringify([value, [...days].sort(), kind, n]);
  const dirty = editorOpen && snapshot() !== baseline;
  const confirmDiscard = () => dlg.confirm({ title: t('common.discard_title'), description: t('common.discard_hint'), cancelText: t('common.keep_editing'), confirmText: t('common.discard_changes'), destructive: true });
  useUnsavedChanges(dirty || saving, async () => !saving && (!dirty || await confirmDiscard()));
  const filtered = tasks.filter((task) => [task.name, task.targetId, task.content, task.platform].some((v) => v.toLowerCase().includes(search.trim().toLowerCase())));
  const [timezone, setTimezone] = useTourState<number | null>(null, 480);
  const [timeError, setTimeError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const loadTimezone = React.useCallback(async () => {
    setTimeError(false);
    try {
      const r = await fetch('/api/system/timezone'); const j = await r.json();
      if (!r.ok || j.code !== 0 || !Number.isFinite(j.data?.effective_offset_minutes)) throw new Error('timezone');
      setTimezone(j.data.effective_offset_minutes);
    } catch { setTimezone(null); setTimeError(true); }
  }, [setTimezone]);
  useEffect(() => {
    void loadTimezone();
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [loadTimezone]);

  const WEEK = t('schedules.week_short').split(',');
  const WEEK_FULL = t('schedules.week_full').split(',');

  const load = async () => {
    setLoading(true);
    try { const r = await fetch('/api/schedules'); const j = await r.json(); if (!r.ok || j.code !== 0) throw new Error(j.message); setTasks(j.data || []); setSelectedIds((ids) => new Set([...ids].filter((id) => (j.data || []).some((task: Task) => task.id === id)))); }
    catch { toast({ title: t('common.load_fail'), variant: 'destructive' }); }
    finally { setLoading(false); }
  };
  // 帐号下拉从已配置的适配器取，显示为“适配器:ID”（ID 优先登录号，未登录时用适配器名）。
  const loadAccounts = async () => {
    try {
      const r = await fetch('/api/adapters'); const j = await r.json();
      if (j.code === 0 && Array.isArray(j.data)) {
        const acc = (j.data as { id: string; type: string; name: string; loginId?: string; loginName?: string; appId?: string }[])
          .map((a) => {
            const idPart = a.type === 'qq_official' ? (a.appId || a.loginId || a.id) : (a.loginId || a.id);
            const nick = a.loginName || a.name;
            return { id: String(a.id), platform: a.type,
              label: `${platformLabel(a.type)} : ${nick}(${idPart})`, short: `${nick}(${idPart})` };
          })
          .filter((a) => a.id);
        if (acc.length) setAccounts(acc);
      }
    } catch { /* 拿不到就只显示当前值 */ }
  };
  useEffect(() => { void load(); void loadAccounts(); }, []);

  const startEdit = (tk: Task) => {
    setEditingId(tk.id);
    setForm({ name: tk.name, adapterId: tk.adapterId || '', platform: tk.platform, targetType: tk.targetType, targetId: tk.targetId,
              cronTime: tk.cronTime, days: tk.days, content: tk.content, action: tk.action || 'send', condition: tk.condition || '',
              triggerType: tk.triggerType || 'daily', intervalMin: tk.intervalMin || 30, onceDate: tk.onceDate || '' });
    setDaySet(new Set((tk.days || '').split(',').filter(Boolean).map(Number)));
    const pc = parseCond(tk.condition || '');
    setCondKind(pc.kind); setCondN(pc.n);
    setBaseline(snapshot({ name: tk.name, adapterId: tk.adapterId || '', platform: tk.platform, targetType: tk.targetType, targetId: tk.targetId,
      cronTime: tk.cronTime, days: tk.days, content: tk.content, action: tk.action || 'send', condition: tk.condition || '', triggerType: tk.triggerType || 'daily', intervalMin: tk.intervalMin || 30, onceDate: tk.onceDate || '' }, new Set((tk.days || '').split(',').filter(Boolean).map(Number)), pc.kind, pc.n));
    setEditorOpen(true);
  };
  const cancelEdit = () => { setEditingId(null); setForm({ ...blankForm }); setDaySet(new Set()); setCondKind('none'); setCondN(7); };
  const startNew = () => { cancelEdit(); setBaseline(snapshot({ ...blankForm }, new Set(), 'none', 7)); setEditorOpen(true); };
  const closeEditor = async () => { if (!saving && (!dirty || await confirmDiscard())) { setEditorOpen(false); cancelEdit(); } };
  const isLegacyEdit = editingId != null && !form.adapterId && !!form.platform;

  const save = async () => {
    if (operationLock.current) return;
    if (!isLegacyEdit && !form.adapterId) {
      toast({ title: t('schedules.need_account'), variant: 'destructive' }); return;
    }
    if (!isSilence(form.action) && (!form.targetId.trim() || (form.action !== 'leave' && !form.content.trim()))) {
      toast({ title: t('schedules.need_fields'), variant: 'destructive' }); return;
    }
    if (form.triggerType === 'once' && !form.onceDate) {
      toast({ title: t('schedules.need_once_date'), variant: 'destructive' }); return;
    }
    const days = form.triggerType === 'daily' ? [...daySet].sort().join(',') : '';
    const condition = isSilence(form.action) || form.targetType === 'private' || condKind === 'none' ? ''
      : condKind === 'inactive' ? `inactive>=${Math.max(1, condN)}`
      : form.condition;
    operationLock.current = true; setSaving(true);
    try {
      const body = JSON.stringify({ ...form, condition, days, ...(editingId == null ? { enabled: true } : {}) });
      const url = editingId == null ? '/api/schedules' : `/api/schedules/${editingId}`;
      const r = await fetch(url, { method: editingId == null ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      setEditorOpen(false); cancelEdit(); toast({ title: t('common.save_success') }); await load();
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { operationLock.current = false; setSaving(false); }
  };
  // 立即执行：无视时刻/条件真跑一次（leave 任务先确认，会真的退群）。
  const runNow = async (tk: Task) => {
    if (tk.action === 'leave' && !(await dlg.confirm({ title: t('schedules.run_now'), description: t('schedules.run_leave_confirm', { id: tk.targetId }), destructive: true, confirmText: t('schedules.action_leave') }))) return;
    try {
      const r = await fetch(`/api/schedules/${tk.id}/run`, { method: 'POST' });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      if (!j.data?.executed) toast({ title: t('schedules.run_fail'), variant: 'destructive' });
      else toast({ title: t('schedules.run_done'), description: j.data?.conditionMet === false ? t('schedules.run_cond_miss') : undefined });
      void load();
    } catch (e) { toast({ title: t('schedules.run_fail'), description: String(e), variant: 'destructive' }); }
  };
  const toggle = async (tk: Task) => {
    try {
      const r = await fetch(`/api/schedules/${tk.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !tk.enabled }) });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message); void load();
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const remove = async (id: number) => {
    if (!await dlg.confirm({ title: t('common.confirm_delete'), description: tasks.find((task) => task.id === id)?.name || String(id), confirmText: t('common.delete'), destructive: true })) return;
    try {
      const r = await fetch(`/api/schedules/${id}`, { method: 'DELETE' });
      const j = await r.json(); if (j.code !== 0) throw new Error(j.message);
      toast({ title: t('common.delete_success') }); void load();
    } catch (e) { toast({ title: t('common.delete_fail'), description: String(e), variant: 'destructive' }); }
  };

  const batch = async (action: 'enable' | 'disable' | 'delete') => {
    if (operationLock.current || !selectedIds.size) return;
    const ids = [...selectedIds];
    operationLock.current = true; setBusy(true);
    try {
      if (action === 'delete' && !await dlg.confirm({ title: t('workspace.delete'), description: t('workspace.delete_hint', { count: ids.length }), destructive: true, confirmText: t('common.delete') })) return;
      const result = await runBatch(ids, async (id) => {
        const r = await fetch(`/api/schedules/${id}`, action === 'delete' ? { method: 'DELETE' } : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: action === 'enable' }) });
        const j = await r.json(); if (!r.ok || j.code !== 0) throw new Error(j.message);
      });
      setSelectedIds(new Set(result.failed));
      toast({ title: t('workspace.batch_result', { ok: result.succeeded.length, fail: result.failed.length }), variant: result.failed.length ? 'destructive' : 'default' });
      await load();
    } finally { operationLock.current = false; setBusy(false); }
  };

  const daysLabel = (d: string) => !d ? t('schedules.everyday_label') : d.split(',').filter(Boolean).map((n) => WEEK_FULL[Number(n)] ?? n).join(' ');
  const today = timezone === null ? '' : scheduleToday(timezone, now);

  return (
    <div className="space-y-6 max-w-3xl">
      {dlg.node}
      <PageHeader icon={Clock} title={t('nav.schedules')} description={t('ui_audit.schedule_subtitle')} help={t('page_help.schedules')} />
      <p className="text-sm text-muted-foreground" role="status">
        {timezone === null ? t('ui_audit.timezone_unavailable') : t('ui_audit.schedule_timezone', { timezone: timezoneLabel(timezone) })}
        {timeError && <Button variant="outline" className="ml-2" onClick={() => void loadTimezone()}>{t('common.retry')}</Button>}
      </p>

      <div className="flex flex-wrap gap-3" data-tour="schedules-form">
        <Input className="min-w-0 flex-1 bg-card" aria-label={t('workspace.search_tasks')} placeholder={t('workspace.search_tasks')} value={search} onChange={(e) => { setSearch(e.target.value); setSelectedIds(new Set()); }} disabled={busy} />
        <Button data-tour="schedules-submit" onClick={startNew} disabled={busy}><Plus className="mr-2 h-4 w-4" />{t('schedules.add')}</Button>
      </div>
      <Dialog open={editorOpen} onOpenChange={(open) => { if (!open) void closeEditor(); }}>
      <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2">
            {editingId == null ? <Plus className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
            {editingId == null ? t('schedules.add') : t('schedules.editing')}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('schedules.add_hint')}</DialogDescription>
        </DialogHeader>
        <fieldset disabled={saving} className="min-w-0 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label className="font-normal">{t('common.name')}</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('schedules.name_ph')} /></div>
            <div className="space-y-1.5"><Label className="font-normal">{t('schedules.trigger_type')}</Label>
              <Select value={form.triggerType} onValueChange={(v) => setForm({ ...form, triggerType: v })}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">{t('schedules.trig_daily')}</SelectItem>
                  <SelectItem value="interval">{t('schedules.trig_interval')}</SelectItem>
                  <SelectItem value="once">{t('schedules.trig_once')}</SelectItem>
                </SelectContent>
              </Select></div>
            {form.triggerType === 'once' && (
              <div className="space-y-1.5"><Label className="font-normal">{t('schedules.once_date')}</Label>
                <DatePicker label={t('schedules.once_date')} placeholder={t('schedules.once_date')} value={form.onceDate} onValueChange={(value) => setForm({ ...form, onceDate: value })} /></div>
            )}
            {form.triggerType === 'interval' ? (
              <div className="space-y-1.5"><Label className="font-normal">{t('schedules.interval_label')}</Label>
                <div className="flex items-center gap-1.5">
                  <Input type="number" min={1} max={10080} className="w-24" value={form.intervalMin}
                    onChange={(e) => setForm({ ...form, intervalMin: parseInt(e.target.value) || 1 })} />
                  <span className="text-sm text-muted-foreground whitespace-nowrap">{t('schedules.interval_unit')}</span>
                </div></div>
            ) : (
              <div className="space-y-1.5"><Label className="font-normal">{t('schedules.time')}</Label>
                <TimePicker label={t('schedules.time')} value={form.cronTime} onValueChange={(value) => setForm({ ...form, cronTime: value })} /></div>
            )}
            <div className="space-y-1.5"><Label className="font-normal">{t('schedules.account')}</Label>
              <Select value={form.adapterId || (isLegacyEdit ? '__legacy__' : '__none__')} onValueChange={(v) => {
                const adapterId = (v === '__legacy__' || v === '__none__') ? '' : v;
                const acc = accounts.find((a) => a.id === adapterId);
                setForm({ ...form, adapterId, platform: acc ? acc.platform : form.platform });
              }}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {isLegacyEdit
                    ? <SelectItem value="__legacy__">{t('schedules.account_legacy', { platform: platformLabel(form.platform) })}</SelectItem>
                    : !form.adapterId && <SelectItem value="__none__">{t('schedules.account_none')}</SelectItem>}
                  {[...accounts, ...(form.adapterId && !accounts.some((a) => a.id === form.adapterId)
                    ? [{ id: form.adapterId, platform: form.platform, label: t('schedules.account_legacy', { platform: platformLabel(form.platform) }), short: t('schedules.account_legacy', { platform: platformLabel(form.platform) }) }] : [])]
                    .map((a) => (
                    <SelectItem key={a.id} value={a.id} className="pr-2">
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <PlatformIcon platform={a.platform} className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{a.short}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select></div>
            {!isSilence(form.action) && <><div className="space-y-1.5"><Label className="font-normal">{t('schedules.target_type')}</Label>
              <Select value={form.targetType} onValueChange={(v) => setForm({ ...form, targetType: v })}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="group">{t('common.group')}</SelectItem>
                  <SelectItem value="private">{t('common.private_chat')}</SelectItem>
                </SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label className="font-normal">{t('schedules.target_id')}</Label>
              <Input value={form.targetId} onChange={(e) => setForm({ ...form, targetId: e.target.value })} placeholder={t('schedules.target_id_ph')} /></div></>}
            <div className="space-y-1.5"><Label className="font-normal">{t('schedules.action')}</Label>
              <Select value={form.action} onValueChange={(v) => setForm({ ...form, action: v })}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="send">{t('common.send_message')}</SelectItem>
                  <SelectItem value="command">{t('schedules.action_command')}</SelectItem>
                  <SelectItem value="leave">{t('schedules.action_leave')}</SelectItem>
                  <SelectItem value="silence">{t('schedules.action_silence')}</SelectItem>
                  <SelectItem value="unsilence">{t('schedules.action_unsilence')}</SelectItem>
                </SelectContent>
              </Select>
              {isSilence(form.action) && <p className="text-xs text-muted-foreground">{t('schedules.silence_hint')}</p>}</div>
            {form.targetType === 'group' && !isSilence(form.action) && (
              <div className="space-y-1.5"><HelpLabel title={t('schedules.condition')} description={<p>{t('schedules.condition_hint')}</p>} labelClassName="font-normal" />
                <div className="flex items-center gap-2">
                  <Select value={condKind} onValueChange={(v) => setCondKind(v as CondKind)}>
                    <SelectTrigger className="h-10 flex-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t('schedules.cond_none')}</SelectItem>
                      <SelectItem value="inactive">{t('schedules.cond_inactive')}</SelectItem>
                      {parseCond(form.condition).kind === 'custom' && <SelectItem value="custom">{t('schedules.cond_custom')}</SelectItem>}
                    </SelectContent>
                  </Select>
                  {condKind === 'inactive' && (<>
                    <Input type="number" min={1} className="w-20" value={condN} onChange={(e) => setCondN(Number(e.target.value) || 1)} />
                    <span className="text-sm text-muted-foreground whitespace-nowrap">{t('schedules.cond_days_suffix')}</span>
                  </>)}
                  {condKind === 'custom' && <Input className="flex-1 font-mono" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} />}
                </div>
              </div>
            )}
          </div>
          {form.triggerType === 'daily' && (
            <div className="space-y-1.5">
              <Label className="font-normal">{t('schedules.days')}</Label>
              <div className="flex gap-1.5 flex-wrap">
                {WEEK.map((w, i) => (
                  <button key={i} type="button" onClick={() => setDaySet((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })}
                    className={`h-8 w-9 rounded-md border text-sm ${daySet.has(i) ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground'}`}>{w}</button>
                ))}
                <span className="text-xs text-muted-foreground self-center ml-1">{daySet.size === 0 ? t('schedules.everyday') : ''}</span>
              </div>
            </div>
          )}
          {!isSilence(form.action) && <div className="space-y-1.5">
            <Label className="font-normal">{form.action === 'leave' ? t('schedules.farewell') : form.action === 'command' ? t('schedules.plugin_command') : t('schedules.content')}</Label>
            {form.action === 'command'
              ? <Textarea rows={2} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} placeholder={t('schedules.plugin_command_placeholder')} />
              : <VariableTextarea options={form.action === 'leave' ? finalTextVariables : replyVariables} rows={2} value={form.content}
                  onValueChange={content => setForm({ ...form, content })} placeholder={t('schedules.content_placeholder')} />}
            {form.action === 'command' && <p className="text-xs text-muted-foreground">{t('schedules.plugin_command_hint')}</p>}
          </div>}
          <div data-dialog-footer className="flex justify-end gap-2">
            <Button onClick={save}>{editingId == null ? <><Plus className="mr-2 h-4 w-4" />{t('schedules.add')}</> : <><Save className="mr-2 h-4 w-4" />{t('common.save')}</>}</Button>
            <Button variant="outline" onClick={() => void closeEditor()}><X className="mr-2 h-4 w-4" />{t('common.cancel')}</Button>
          </div>
        </fieldset>
      </DialogContent>
      </Dialog>

      <Card className="rt-section" data-tour="schedules-list">
        <CardHeader className="rt-section-header flex flex-row items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            {t('schedules.list')} ({tasks.length})
            <FeatureHelp title={t('nav.schedules')} description={<>
              <p>{t('schedules.add_hint')}</p>
              <p>{t('schedules.condition_hint')}</p>
              <p>{t('schedules.plugin_command_hint')}</p>
            </>} />
          </CardTitle>
          <Button variant="outline" size="sm" onClick={load} disabled={loading || busy}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{t('common.refresh')}</Button>
        </CardHeader>
        <CardContent className="rt-section-content">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy || !filtered.length} checked={filtered.length > 0 && filtered.every((task) => selectedIds.has(task.id))} ref={(el) => { if (el) el.indeterminate = filtered.some((task) => selectedIds.has(task.id)) && !filtered.every((task) => selectedIds.has(task.id)); }} onChange={(e) => setSelectedIds(e.target.checked ? new Set(filtered.map((task) => task.id)) : new Set())} />{t('workspace.select_all')}</label>
            {selectedIds.size > 0 && <><span className="text-sm text-muted-foreground">{t('workspace.selected', { count: selectedIds.size })}</span>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void batch('enable')}>{t('workspace.enable')}</Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void batch('disable')}>{t('workspace.disable')}</Button>
              <Button variant="outline" size="sm" className="text-destructive" disabled={busy} onClick={() => void batch('delete')}>{t('workspace.delete')}</Button>
            </>}
          </div>
          {loading ? <LoadingState className="py-10" />
            : filtered.length === 0 ? <p className="text-sm text-muted-foreground py-6 text-center">{t('schedules.empty')}</p>
            : (
            <div className="rt-frame rounded-lg border overflow-x-auto">
              <table className="rt rt-record rt-selectable w-full text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="w-10 p-2.5"><span className="sr-only">{t('common.select')}</span></th>
                    <th className="text-left font-medium p-2.5">{t('common.name')}</th>
                    <th className="text-left font-medium p-2.5">{t('common.target')}</th>
                    <th className="text-left font-medium p-2.5">{t('schedules.time')}</th>
                    <th className="text-left font-medium p-2.5">{t('schedules.days')}</th>
                    <th className="text-left font-medium p-2.5">{t('schedules.action')}</th>
                    <th className="text-left font-medium p-2.5">{t('schedules.content')}</th>
                    <th className="text-left font-medium p-2.5">{t('schedules.last_run')}</th>
                    <th className="text-left font-medium p-2.5">{t('ui_audit.next_run_estimate')}</th>
                    <th className="text-left font-medium p-2.5 w-44"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((tk) => (
                    <tr key={tk.id} className="border-t align-top hover:bg-muted/30">
                      <td data-label={t('common.select')} className="rt-check p-2.5"><input type="checkbox" aria-label={t('common.select') + ' ' + (tk.name || tk.id)} disabled={busy} checked={selectedIds.has(tk.id)} onChange={(e) => setSelectedIds((ids) => { const next = new Set(ids); e.target.checked ? next.add(tk.id) : next.delete(tk.id); return next; })} /></td>
                      <td data-label={t('common.name')} className="rt-title p-2.5 font-medium whitespace-nowrap">{tk.name}</td>
                      <td data-label={t('common.target')} className="p-2.5 whitespace-nowrap text-muted-foreground">{tk.action === 'lua' ? t('schedules.lua_internal_target') : isSilence(tk.action) ? t('schedules.silence_target') : <>{(tk.targetType === 'private' ? t('common.private_chat') : t('common.group'))} {tk.targetId === '*' ? t('common.all_groups') : tk.targetId}</>}</td>
                      <td data-label={t('schedules.time')} className="p-2.5 font-mono whitespace-nowrap">
                        {(tk.triggerType || 'daily') === 'interval' ? t('schedules.every_n_min', { n: tk.intervalMin })
                          : tk.triggerType === 'once' ? `${tk.onceDate} ${tk.cronTime}` : tk.cronTime}
                      </td>
                      <td data-label={t('schedules.days')} className="p-2.5 whitespace-nowrap text-xs">
                        {(tk.triggerType || 'daily') === 'daily' ? daysLabel(tk.days) : '—'}
                      </td>
                      <td data-label={t('schedules.action')} className="p-2.5 whitespace-nowrap text-xs">
                        {tk.action === 'leave' ? <span className="text-destructive">{t('schedules.action_leave')}</span>
                          : tk.action === 'lua' ? t('schedules.action_lua')
                          : isSilence(tk.action) ? t(`schedules.action_${tk.action}`)
                          : tk.action === 'command' ? t('schedules.action_command') : t('common.send_message')}
                        {tk.condition && <span className="block font-mono text-[11px] text-muted-foreground">{tk.condition}</span>}
                      </td>
                      <td data-label={t('schedules.content')} className="rt-body p-2.5 text-muted-foreground whitespace-pre-wrap break-words max-w-[14rem]">{tk.content}</td>
                      <td data-label={t('schedules.last_run')} className="p-2.5 whitespace-nowrap text-xs">
                        {tk.lastRun === today
                          ? <span className="inline-block rounded bg-primary/10 px-1.5 py-0.5 text-primary">{t('schedules.ran_today')}</span>
                          : <span className="text-muted-foreground font-mono">{tk.lastRun || '—'}</span>}
                      </td>
                      <td data-label={t('ui_audit.next_run_estimate')} className="p-2.5 whitespace-nowrap text-xs text-muted-foreground font-mono">{nextScheduleRun(tk, timezone, now)}</td>
                      <td data-label={t('common.actions')} className="rt-footer p-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rt-enable inline-flex items-center gap-2"><Switch disabled={busy} aria-label={t('common.enabled') + ' ' + tk.name} checked={tk.enabled} onCheckedChange={() => toggle(tk)} /><span className="text-xs text-muted-foreground sm:hidden">{t(tk.enabled ? 'common.enabled' : 'common.disabled')}</span></span>
                          <Button disabled={busy} size="icon" variant="ghost" className="h-7 w-7" aria-label={t('schedules.run_now')} title={t('schedules.run_now')} onClick={() => runNow(tk)}><Play className="h-4 w-4" /></Button>
                          {tk.action !== 'lua' && <Button aria-label={t('common.edit')} title={t('common.edit')} disabled={busy} size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(tk)}><Pencil className="h-4 w-4" /></Button>}
                          <Button aria-label={t('common.delete')} title={t('common.delete')} disabled={busy} size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => remove(tk.id)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
export default SchedulesPage;
