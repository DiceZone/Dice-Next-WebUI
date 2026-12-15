import { QQAnnouncements, QQGroupStatus, qqGroupError, readQQ, qqGrant, useBotState } from './qq-group-panel';
import { apiClient } from '@/lib/api-client';
import { VariablePicker } from '@/components/reply/variable-picker';
import { useTourActive, useTourState } from '@/components/onboarding/tour-data';
import { tourSamples } from '@/lib/tour-samples';
import { useWorkspaceView } from '@/hooks/use-workspace-view';
import { useDetailScroll } from '@/hooks/use-detail-scroll';
﻿import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import i18next from 'i18next';
import { Button } from '@/components/ui/button';
import { ImageResourcePicker } from '@/components/image-resource-picker';
import { managedImageSource } from '@/lib/image-resources';
import { Card } from '@/components/ui/card';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { useDialogs } from '@/hooks/use-dialogs';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  RefreshCw, Loader2, Users, Users2, Search, LogOut, ArrowLeft, X, Tag,
  Power, PowerOff, ShieldBan, Settings2, MessagesSquare, Send, Blocks, Moon,
  LayoutGrid, Table2, Columns2, ScrollText, Trash2, Download, Upload,
  ShieldCheck, UserPlus, Play,
  ChevronDown, Pencil, Smile, Plus, Sparkles, FolderOpen, FileText,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCoreTime } from '@/lib/core-time';
import { PlatformIcon, platformLabel } from '@/components/platform-icon';
import { EntityAvatar } from '@/components/entity-avatar';
import { LogActionButtons } from '@/components/log-action-buttons';
import { PageHeader } from '@/components/ui/page-header';
import { FeatureHelp } from '@/components/ui/feature-help';
import { HelpLabel } from '@/components/ui/help-label';
import { LoadingState } from '@/components/ui/state';
import type { ActivePersonaInfo, PersonaTemplate } from '@/types/persona';
import { groupLeaveTarget, groupRecordTarget, groupCommandTimeText, sortGroupActivity, submitGroupLeaves, submitGroupRecordRemovals, MAX_GROUP_LEAVE_BATCH,
  type GroupLeaveTarget, type GroupLeaveReport } from '@/lib/group-management';
import { downloadHttpFile, downloadPanelPath, saveDownload } from '@/lib/app-bridge';

interface GroupFeatures {
  log_enabled?: boolean; reply_enabled?: boolean; roll_enabled?: boolean; plugin_enabled?: boolean;
  lastCommandAt?: string; canLeaveGroup?: boolean;
}
interface GroupControlResult { logPaused?: boolean; logName?: string }
interface GroupAccount extends GroupFeatures {
  adapterId: string; adapterName: string; loginId: string; platform: string; endpointId: string;
  loginName?: string; appId?: string;
  connected: boolean; enabled: boolean; ai_enabled?: boolean; locked: boolean; card: string;
  activeLog: boolean; activeLogId?: string; activeLogName?: string; observers: number;
  botRole: string; memberCount: number; inviter?: string; locale?: string; left?: boolean;
  welcome?: string; welcome_delay?: string; welcome_cooldown?: string;
}
interface Group extends GroupFeatures {
  platform: string; groupId: string; name: string;
  enabled: boolean; ai_enabled?: boolean; locked: boolean; card: string; remark: string;
  activeLog: boolean; observers: number; botRole: string; memberCount: number;
  inviter?: string;   // C#47: 群邀请人（视同群管理）
  locale?: string;    // C#49: 本群回复语言覆盖（空=默认）
  welcome?: string; welcome_delay?: string; welcome_cooldown?: string;
  welcome_min_delay?: number; welcome_min_cooldown?: number;  // C#76: global minimums
  left?: boolean;     // C#62: 已退群（记录保留）
  bindings?: { adapterType: string; adapterAccount: string; endpointId: string }[];
  accounts?: GroupAccount[];
}
interface Member { userId: string; nickname: string; card: string; role: string; title: string; }
interface ChatLine { id: number; sender: string; userId?: string; content: string; self: boolean; time: number; recalled?: boolean; msgId?: string; }

const tagsOf = (g: Group) => g.remark.split(',').map((s) => s.trim()).filter(Boolean);
const primaryAccount = (g: Group) => g.accounts?.find((a) => a.connected && !a.left) || g.accounts?.[0];
const accountPayload = (g: Group, adapterId?: string) => {
  const a = g.accounts?.find((a) => a.adapterId === adapterId) || primaryAccount(g);
  return a ? { adapterId: a.adapterId, endpointId: a.endpointId } : {};
};

function roleLabel(t: (k: string) => string, role: string) {
  return role === 'owner' ? t('groups.role_owner') : role === 'admin' ? t('groups.role_admin')
    : role === 'member' ? t('groups.role_member') : t('common.unknown');
}

async function jget<T>(path: string): Promise<T> {
  const r = await fetch('/api' + path);
  const j = await r.json();
  if (j.code !== 0) throw new Error(j.message);
  return j.data as T;
}
async function jsend(method: string, path: string, body?: unknown) {
  const r = await fetch('/api' + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (j.code !== 0) throw new Error(j.message);
  return j.data;
}

const GroupAvatar: React.FC<{ groupId: string; platform: string; className?: string }> = ({ groupId, platform, className }) =>
  <EntityAvatar kind="group" id={groupId} platform={platform} className={className} />;

const StatusBadge: React.FC<{ g: Group; t: (k: string) => string }> = ({ g, t }) => {
  // C#62: 指令退群/网页退群后（记录保留）→ 已退群
  if (g.left) return <Badge variant="outline" className="rounded h-5 px-2 py-0 text-[11px] leading-5 whitespace-nowrap shrink-0 text-muted-foreground">{t('groups.status_left')}</Badge>;
  if (g.locked) return <Badge variant="destructive" className="rounded h-5 px-2 py-0 text-[11px] leading-5 whitespace-nowrap shrink-0">{t('groups.status_locked')}</Badge>;
  if (!g.enabled) return <Badge variant="secondary" className="rounded h-5 px-2 py-0 text-[11px] leading-5 whitespace-nowrap shrink-0">{t('common.off')}</Badge>;
  return <Badge variant="success" className="rounded h-5 px-2 py-0 text-[11px] leading-5 whitespace-nowrap shrink-0">{t('common.on')}</Badge>;
};

const GroupCommandTime: React.FC<{ value?: string; t: (key: string) => string }> = ({ value, t }) => {
  const text = groupCommandTimeText(value, useCoreTime());
  return <span className="block break-words text-xs leading-5 text-muted-foreground">
    {t('group_management.last_command')}：{text || t('group_management.unknown')}
    {text && value?.length === 10 && <span className="ml-1">({t('group_management.date_only')})</span>}
  </span>;
};

export const GroupsPage: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const dlg = useDialogs(t);
  const [groups, setGroups] = useTourState<Group[]>([], tourSamples.groups);
  const [loading, setLoading] = useTourState(true, false);
  const [search, setSearch] = useTourState('', '');
  const [selected, setSelected] = useState<Group | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const detailScroll = useDetailScroll(workspaceRef);
  const showingSamples = useTourActive();
  const { preference, view: responsiveView, setViewPreference } = useWorkspaceView('groups');
  // Tutorials need the split workspace regardless of the viewport.
  const view = showingSamples ? 'split' : responsiveView;
  const [page, setPage] = useTourState(1, 1);
  const welcomeRef = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useTourState<'active' | 'archived'>('active', 'active');

  const [adapterFilter, setAdapterFilter] = useTourState('all', 'all');
  const [sortOrder, setSortOrder] = useState('name');
  const [batchMode, setBatchMode] = useState(false);
  const [selectedGroupKeys, setSelectedGroupKeys] = useState<Set<string>>(new Set());
  const [batchTargets, setBatchTargets] = useState<GroupLeaveTarget[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchDone, setBatchDone] = useState(0);
  const [batchReport, setBatchReport] = useState<GroupLeaveReport | null>(null);
  const [batchOperation, setBatchOperation] = useState<'leave' | 'remove'>('leave');
  const [batchRemoveRecord, setBatchRemoveRecord] = useState(false);
  const batchLock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const groupKey = (g: Group) => JSON.stringify([g.platform, g.groupId]);
  const adapterOptions = [...new Map(groups.flatMap((g) => g.accounts?.length
    ? g.accounts.map((a) => [a.adapterId, a.adapterName || a.loginName || a.adapterId] as const).filter(([id]) => id)
    : [[`platform:${g.platform}`, platformLabel(g.platform)] as const])).entries()];
  const pageSize = 15; // Keep pagination/selection stable while the viewport changes.

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    try {
      const data = await jget<Group[]>('/groups');
      setGroups(data || []);
      setSelected((cur) => cur ? (data || []).find((g) => groupKey(g) === groupKey(cur)) || null : cur);
    } catch { toast({ title: t('common.load_fail'), variant: 'destructive' }); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { void fetchGroups(); }, [fetchGroups]);

  const put = async (g: Group, body: Record<string, unknown>, silent = false) => {
    try {
      const result: GroupControlResult | null = await jsend('PUT', `/groups/${g.platform}/${g.groupId}`, { ...body, ...accountPayload(g, adapterFilter) });
      if (!silent || result?.logPaused) toast({ title: t('common.save_success'),
        description: result?.logPaused ? t('groups.log_paused_notice', { name: result.logName }) : undefined });
      await fetchGroups();
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };

  const toggleLock = async (g: Group) => {
    if (g.locked) { void put(g, { locked: false }); return; }
    if (await dlg.confirm({ title: t('groups.lock'), description: t('groups.lock_confirm', { name: g.name }), destructive: true, confirmText: t('groups.lock') }))
      void put(g, { locked: true });
  };
  const toggleBot = (g: Group) => void put(g, { enabled: !g.enabled });

  const addTag = async (g: Group) => {
    const v = await dlg.prompt({ title: t('groups.add_remark'), placeholder: t('groups.remark_prompt') });
    if (v && v.trim()) void put(g, { remark: [...tagsOf(g), v.trim()].join(',') }, true);
  };
  const removeTag = (g: Group, tag: string) => void put(g, { remark: tagsOf(g).filter((x) => x !== tag).join(',') }, true);

  // Groups are auto-discovered from the bot's joined-group list, so there's no
  // manual "add" — this box filters the list by name / group id / remark tag.
  const q = search.trim().toLowerCase();
  const scoped = groups.filter((g) => adapterFilter === 'all' || g.accounts?.some((a) => a.adapterId === adapterFilter) || (!g.accounts?.length && adapterFilter === `platform:${g.platform}`)).map((g) => {
    const account = g.accounts?.find((a) => a.adapterId === adapterFilter);
    return account ? { ...g, ...account, platform: g.platform } : g;
  });
  const matched = q
    ? scoped.filter((g) => g.name.toLowerCase().includes(q) || g.groupId.includes(q) || g.remark.toLowerCase().includes(q))
    : scoped;
  const activeGroups = matched.filter((g) => !g.left);
  const archivedGroups = matched.filter((g) => g.left);
  const list = sortGroupActivity(tab === 'active' ? activeGroups : archivedGroups, sortOrder);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const curPage = Math.min(page, pages);
  const shown = list.slice((curPage - 1) * pageSize, curPage * pageSize);

  const clearBatchSelection = () => setSelectedGroupKeys(new Set());
  const batchTarget = (group: Group) => tab === 'archived'
    ? groupRecordTarget(group, adapterFilter) : groupLeaveTarget(group, adapterFilter);
  const toggleGroupSelection = (g: Group) => {
    if (batchLock.current || !batchTarget(g)) return;
    setSelectedGroupKeys((previous) => {
      const next = new Set(previous), key = groupKey(g);
      if (next.has(key)) next.delete(key);
      else if (next.size < MAX_GROUP_LEAVE_BATCH) next.add(key);
      return next;
    });
  };
  const selectPage = () => setSelectedGroupKeys((previous) => {
    const next = new Set(previous);
    for (const g of shown) if (next.size < MAX_GROUP_LEAVE_BATCH && batchTarget(g)) next.add(groupKey(g));
    return next;
  });
  const prepareBatch = () => {
    const targets = list.filter((g) => selectedGroupKeys.has(groupKey(g))).map(batchTarget);
    if (!targets.length || targets.length !== selectedGroupKeys.size || targets.some((item) => !item)) {
      toast({ title: t('group_management.unavailable'), variant: 'destructive' }); return;
    }
    setBatchTargets(targets as GroupLeaveTarget[]);
    setBatchOperation(tab === 'archived' ? 'remove' : 'leave');
    setBatchRemoveRecord(false);
    setBatchReport(null); setBatchDone(0);
  };
  const runBatchLeave = async () => {
    if (batchLock.current || !batchTargets.length || batchReport) return;
    batchLock.current = true; setBatchBusy(true);
    try {
      const cancelled = () => !mounted.current;
      const progress = (done: number) => { if (mounted.current) setBatchDone(done); };
      const report = batchOperation === 'remove'
        ? await submitGroupRecordRemovals(batchTargets, (path, body) => jsend('DELETE', path, body), cancelled, progress)
        : await submitGroupLeaves(batchTargets, (path, body) => jsend('POST', path, body), cancelled, progress,
          { removeRecord: batchRemoveRecord });
      if (!mounted.current) return;
      setBatchReport(report);
      setSelectedGroupKeys(new Set([...report.failed.map(({ target }) => target.selectionKey), ...report.cancelled.map((target) => target.selectionKey)]));
      toast({ title: t(batchOperation === 'remove' ? 'group_management.remove_summary' : 'group_management.summary', { submitted: report.submitted.length, failed: report.failed.length, cancelled: report.cancelled.length }),
        variant: report.failed.length ? 'destructive' : 'default' });
      await fetchGroups();
    } catch (error) {
      if (mounted.current) toast({ title: t('common.save_fail'), description: String(error), variant: 'destructive' });
    } finally {
      batchLock.current = false;
      if (mounted.current) setBatchBusy(false);
    }
  };

  const groupSelection = (group: Group) => batchMode ? (
    <Button type="button" role="checkbox" aria-checked={selectedGroupKeys.has(groupKey(group))}
      aria-label={t('group_management.select', { name: group.name })} size="icon" variant="outline"
      className={cn('h-8 w-8 shrink-0 text-base', selectedGroupKeys.has(groupKey(group)) && 'border-primary bg-primary/10 text-primary')}
      disabled={batchBusy || !batchTarget(group) || (!selectedGroupKeys.has(groupKey(group)) && selectedGroupKeys.size >= MAX_GROUP_LEAVE_BATCH)}
      onClick={() => toggleGroupSelection(group)}>{selectedGroupKeys.has(groupKey(group)) ? '✓' : ''}</Button>
  ) : null;

  const active = shown.find((g) => selected && groupKey(g) === groupKey(selected)) ?? shown[0];
  const openGroup = (g: Group) => view === 'split' ? setSelected(g) : detailScroll.open(() => setSelected(g));
  const closeGroup = () => detailScroll.close(() => setSelected(null));
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current === 'split' && view !== 'split' && active) setSelected(active);
    previousView.current = view;
  }, [view, active]);

  // ── tag chips + add button (shared by card & table) ──
  const Tags: React.FC<{ g: Group; compact?: boolean }> = ({ g, compact }) => (
    <div className="flex flex-wrap items-center gap-1">
      {tagsOf(g).map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          {tag}
          <button onClick={() => removeTag(g, tag)} className="hover:text-foreground"><X className="h-3 w-3" /></button>
        </span>
      ))}
      <button onClick={() => addTag(g)}
        className="inline-flex items-center gap-1 rounded border border-dashed px-1.5 py-0.5 text-xs text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors">
        <Tag className="h-3 w-3" />{!compact && t('groups.add_remark')}
      </button>
    </div>
  );

  // ── per-group action buttons (compact) ──
  const Actions: React.FC<{ g: Group; col?: boolean }> = ({ g, col }) => (
    <div className={col ? 'flex flex-col gap-1.5 shrink-0' : 'flex flex-wrap items-center gap-1.5'}>
      {!g.left && (g.locked ? (
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50" onClick={() => toggleLock(g)}>
          <Power className="mr-1 h-3.5 w-3.5" />{t('common.undisable')}
        </Button>
      ) : (
        <Button size="sm" variant="destructive" className="h-7 px-2 text-xs" onClick={() => toggleLock(g)}>
          <ShieldBan className="mr-1 h-3.5 w-3.5" />{t('groups.lock')}
        </Button>
      ))}
      {!g.left && (
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={g.locked} onClick={() => toggleBot(g)}>
          {g.enabled ? <><PowerOff className="mr-1 h-3.5 w-3.5" />{t('groups.bot_off')}</>
            : <><Power className="mr-1 h-3.5 w-3.5 text-emerald-500" />{t('groups.bot_on')}</>}
        </Button>
      )}

      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => openGroup(g)}>
        <Settings2 className="mr-1 h-3.5 w-3.5" />{t('common.manage')}
      </Button>
    </div>
  );

  return (
    <>
      {dlg.node}
      <div ref={workspaceRef} className="space-y-6">
        <PageHeader icon={Users} title={t('groups.title')} description={t('groups.subtitle')} help={t('page_help.groups')}
          actions={<div data-tour="groups-view-actions" className="flex flex-wrap items-center gap-2">
            <Button variant={batchMode ? 'secondary' : 'outline'} disabled={batchBusy || loading || showingSamples}
              onClick={() => { setBatchMode(!batchMode); clearBatchSelection(); }}>
              {tab === 'archived' ? <Trash2 className="mr-2 h-4 w-4" /> : <LogOut className="mr-2 h-4 w-4" />}{t(batchMode ? 'common.exit_selection' : tab === 'archived' ? 'group_management.batch_remove' : 'group_management.batch')}
            </Button>
            <Select value={preference} onValueChange={setViewPreference}>
              <SelectTrigger aria-label={t('workspace.view')} className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t('workspace.auto_view')}</SelectItem>
                <SelectItem value="split"><span className="flex items-center gap-2"><Columns2 className="h-4 w-4" />{t('workspace.split')}</span></SelectItem>
                <SelectItem value="card"><span className="flex items-center gap-2"><LayoutGrid className="h-4 w-4" />{t('common.card_view')}</span></SelectItem>
                <SelectItem value="table"><span className="flex items-center gap-2"><Table2 className="h-4 w-4" />{t('groups.view_table')}</span></SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={fetchGroups} disabled={loading || batchBusy}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{t('common.refresh')}
            </Button>
          </div>} />

        <Tabs value={tab} onValueChange={(value) => { if (batchBusy) return; setTab(value === 'archived' ? 'archived' : 'active'); setSelected(null); setPage(1); setBatchMode(false); clearBatchSelection(); }} className="space-y-5">
        <div data-tour="groups-toolbar" className="flex flex-wrap items-center gap-3">
          <div className="relative max-w-xs flex-1 min-w-[12rem]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder={t('groups.search_placeholder')} value={search} disabled={batchBusy}
              onChange={(e) => { setSearch(e.target.value); setSelected(null); setPage(1); clearBatchSelection(); }} />
          </div>
          <Select value={adapterFilter} disabled={batchBusy} onValueChange={(v) => { setAdapterFilter(v); setSelected(null); setPage(1); clearBatchSelection(); }}>
            <SelectTrigger aria-label={t('workspace.adapter')} className="w-full sm:w-56"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t('workspace.all_adapters')}</SelectItem>{adapterOptions.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={sortOrder} disabled={batchBusy} onValueChange={(value) => { setSortOrder(value); setPage(1); }}>
            <SelectTrigger aria-label={t('group_management.sort')} className="w-full sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>{(['name', 'recent', 'inactive'] as const).map((order) =>
              <SelectItem key={order} value={order}>{t('group_management.sort_' + order)}</SelectItem>)}</SelectContent>
          </Select>
          <FeatureHelp title={t('group_management.last_command')} description={<p>{t('group_management.activity_help')}</p>} />
          <TabsList variant="page" aria-label={t('groups.title')}>
            <TabsTrigger value="active">
              <Users2 className="h-4 w-4" />{t('groups.tab_active')}<span className="text-xs text-muted-foreground">{activeGroups.length}</span>
            </TabsTrigger>
            <TabsTrigger value="archived">
              <LogOut className="h-4 w-4" />{t('groups.tab_archived')}<span className="text-xs text-muted-foreground">{archivedGroups.length}</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {batchMode && <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-3" data-group-batch="selection">
          <span className="text-sm font-medium">{t('group_management.selected', { count: selectedGroupKeys.size })}</span>
          <FeatureHelp title={t(tab === 'archived' ? 'group_management.batch_remove' : 'group_management.batch')} description={<p>{t(tab === 'archived' ? 'group_management.remove_help' : 'group_management.batch_help')}</p>} />
          <Button size="sm" variant="outline" disabled={batchBusy || !shown.some((group) => batchTarget(group))}
            onClick={selectPage}>{t('group_management.select_page')}</Button>
          <Button size="sm" variant="ghost" disabled={batchBusy || !selectedGroupKeys.size} onClick={clearBatchSelection}>{t('group_management.clear')}</Button>
          <Button size="sm" variant="destructive" className="sm:ml-auto" disabled={batchBusy || !selectedGroupKeys.size}
            onClick={prepareBatch}>{tab === 'archived' ? <Trash2 className="mr-2 h-4 w-4" /> : <LogOut className="mr-2 h-4 w-4" />}{t(tab === 'archived' ? 'group_management.batch_remove' : 'group_management.batch')}</Button>
        </div>}

        <TabsContent value={tab} data-tour="groups-list" className="mt-0">
        <div className={cn('grid items-start gap-4', view === 'split' && 'lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]')}>
        <div hidden={view !== 'split' && Boolean(selected) && !showingSamples} className="min-w-0">
        {loading && !groups.length ? (
          <LoadingState />
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
            <Users className="h-12 w-12 mb-3" />
            <p className="text-lg mb-1">{t('groups.empty')}</p>
            <p className="text-sm">{t('groups.empty_hint')}</p>
          </div>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
            {tab === 'archived' ? <LogOut className="h-12 w-12 mb-3" /> : <Search className="h-12 w-12 mb-3" />}
            <p className="text-lg mb-1">{tab === 'archived' ? t('groups.archived_empty') : t('groups.no_match')}</p>
          </div>
        ) : view === 'split' ? (
            <Card className="overflow-hidden p-2 shadow-none">
              <div className="max-h-[260px] space-y-1 overflow-y-auto lg:max-h-[65vh]" aria-label={t('groups.title')}>
                {shown.map((g) => <div key={groupKey(g)} className="flex items-start gap-1">
                  {batchMode && <div className="pt-3">{groupSelection(g)}</div>}
                  <button type="button" aria-pressed={active && groupKey(active) === groupKey(g)} onClick={() => openGroup(g)} className={cn('flex min-w-0 w-full items-start gap-3 rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', active && groupKey(active) === groupKey(g) ? 'border-primary/20 bg-primary/[0.07]' : 'border-transparent hover:bg-muted/60')}>
                  <GroupAvatar groupId={g.groupId} platform={g.platform} />
                  <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{g.name}</span><span className="mt-1 block break-all font-mono text-xs text-muted-foreground">{g.groupId}</span><span className="mt-2 flex flex-wrap gap-1"><StatusBadge g={g} t={t} /><PlatformIcon platform={g.platform} /></span>
                    <GroupCommandTime value={g.lastCommandAt} t={t} />
                  </span>
                </button></div>)}
              </div>
              <PaginationBar total={list.length} page={curPage} pageSize={pageSize} onPageChange={setPage} fixedSize compact />
            </Card>

        ) : view === 'card' ? (
          <>
            {/* C#105：卡片最小 400px，自动按容器宽度减列，防止挤压内部元素（min() 防窄屏溢出） */}
            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(400px,100%),1fr))]">
              {shown.map((g) => (
                <Card key={`${g.platform}/${g.groupId}`} className="flex min-w-0 flex-col p-4 shadow-none">
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <div>
                      <div className="flex items-start gap-2">
                        {groupSelection(g)}
                        <GroupAvatar groupId={g.groupId} platform={g.platform} />
                        {/* C#105：flex-1+min-w-0 给出确定宽度，超长群名 truncate 成省略号 */}
                        <div className="min-w-0 flex-1">
                          <button onClick={() => openGroup(g)} className="block max-w-full break-words text-left font-semibold leading-6 hover:text-primary transition-colors">{g.name}</button>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <StatusBadge g={g} t={t} />
                            <span className="inline-flex min-w-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs">
                              <PlatformIcon platform={g.platform} />
                              <span className="truncate font-mono text-muted-foreground">{g.groupId}</span>
                            </span>
                            {(g.accounts?.length || 0) > 1 && <Badge variant="outline" className="text-[10px]">{t('groups.account_count', { count: g.accounts!.length })}</Badge>}
                            {g.activeLog && <Badge variant="secondary" className="text-[10px]">{t(g.enabled && !g.locked && g.log_enabled !== false ? 'groups.recording' : 'groups.log_paused')}</Badge>}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>{t('groups.members_label')}: {g.memberCount || '—'}</span>
                        <span>{t('groups.perm_label')}: {roleLabel(t, g.botRole)}</span>
                        {g.observers > 0 && <span>{t('groups.observers_label')}: {g.observers}</span>}
                      </div>
                      <GroupCommandTime value={g.lastCommandAt} t={t} />
                    </div>
                    <div className="mt-2"><Tags g={g} /></div>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end border-t pt-3 [&_button]:min-h-9"><Actions g={g} /></div>
                </Card>
              ))}
            </div>
            <PaginationBar total={list.length} page={curPage} pageSize={pageSize} onPageChange={setPage} fixedSize />
          </>
        ) : (
          <>
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full min-w-[840px] text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    {batchMode && <th className="p-2.5 w-12"><span className="sr-only">{t('group_management.batch')}</span></th>}
                    <th className="text-left font-medium p-2.5 w-24">{t('common.status')}</th>
                    <th className="text-left font-medium p-2.5 w-10">{t('groups.col_avatar')}</th>
                    <th className="text-left font-medium p-2.5">{t('common.group_chat')}</th>
                    <th className="text-left font-medium p-2.5 w-16">{t('groups.members_label')}</th>
                    <th className="text-left font-medium p-2.5 w-20">{t('groups.perm_label')}</th>
                    <th className="text-left font-medium p-2.5">{t('group_management.last_command')}</th>
                    <th className="text-right font-medium p-2.5">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((g) => (
                    <tr key={`${g.platform}/${g.groupId}`} className="border-t hover:bg-muted/30">
                      {batchMode && <td data-label={t('group_management.batch')} className="p-2.5">{groupSelection(g)}</td>}
                      <td data-label={t('common.status')} className="rt-status p-2.5"><StatusBadge g={g} t={t} /></td>
                      <td data-label={t('groups.col_avatar')} className="rt-avatar p-2.5"><GroupAvatar groupId={g.groupId} platform={g.platform} className="h-8 w-8" /></td>
                      <td data-label={t('common.group_chat')} className="rt-title p-2.5">
                        <button onClick={() => openGroup(g)} className="font-medium hover:text-primary transition-colors">{g.name}</button>
                        <div className="mt-1"><Tags g={g} compact /></div>
                      </td>
                      <td data-label={t('groups.members_label')} className="p-2.5">{g.memberCount || '—'}</td>
                      <td data-label={t('groups.perm_label')} className="p-2.5">{roleLabel(t, g.botRole)}</td>
                      <td data-label={t('group_management.last_command')} className="p-2.5"><GroupCommandTime value={g.lastCommandAt} t={t} /></td>
                      <td data-label={t('common.actions')} className="rt-footer p-2.5"><div className="flex flex-wrap justify-end"><Actions g={g} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar total={list.length} page={curPage} pageSize={pageSize} onPageChange={setPage} fixedSize />
          </>
        )}
        </div>
        <Card hidden={view !== 'split' && (!selected || showingSamples)} className="min-w-0 p-4 shadow-none sm:p-6">
          {active ? <GroupDetail key={groupKey(active) + adapterFilter + String(showingSamples)} embedded={view === 'split'} initialAdapterId={adapterFilter} group={active} dlg={dlg} onBack={closeGroup} onChanged={fetchGroups} welcomeRef={welcomeRef} /> : <p>{t('workspace.select_group')}</p>}
        </Card>
        </div>
        </TabsContent>
        </Tabs>
      </div>
      <Dialog open={batchTargets.length > 0} onOpenChange={(open) => { if (!open && !batchBusy) setBatchTargets([]); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t(batchOperation === 'remove' ? 'group_management.remove_title' : 'group_management.confirm_title', { count: batchTargets.length })}</DialogTitle>
            <DialogDescription>{t(batchOperation === 'remove' ? 'group_management.remove_desc' : batchRemoveRecord ? 'group_management.leave_remove_desc' : 'group_management.confirm_desc')}</DialogDescription>
          </DialogHeader>
          {batchOperation === 'leave' && <div className="flex items-center gap-3 rounded-md border p-3">
            <Switch id="batch-remove-record" checked={batchRemoveRecord} onCheckedChange={setBatchRemoveRecord} disabled={batchBusy || Boolean(batchReport)} />
            <Label htmlFor="batch-remove-record" className="cursor-pointer">{t('group_management.remove_option')}</Label>
            <FeatureHelp title={t('group_management.remove_option')} description={<p>{t('group_management.record_scope')}</p>} />
          </div>}
          <div className="max-h-[45vh] space-y-2 overflow-y-auto rounded-md border p-3">
            {batchTargets.map((target) => <div key={target.selectionKey} className="break-words border-b pb-2 text-sm last:border-0 last:pb-0">
              <p className="font-medium">{target.name} <span className="font-mono text-xs text-muted-foreground">{target.groupId}</span></p>
              <p className="break-all text-xs text-muted-foreground">{target.adapterName} · {target.platform} · {target.adapterId}</p>
            </div>)}
          </div>
          {batchBusy && <p role="status" className="text-sm">{t('group_management.submitting', { done: batchDone, total: batchTargets.length })}</p>}
          {batchReport && <div role="status" className="space-y-2 text-sm">
            <p>{t(batchOperation === 'remove' ? 'group_management.remove_summary' : 'group_management.summary', { submitted: batchReport.submitted.length, failed: batchReport.failed.length, cancelled: batchReport.cancelled.length })}</p>
            {batchReport.failed.length > 0 && <div className="max-h-36 space-y-1 overflow-y-auto text-destructive dark:text-red-400">
              <p>{t('group_management.failures')}</p>
              {batchReport.failed.map(({ target, error }) => <p key={target.selectionKey} className="break-words">{target.name} ({target.groupId}) · {target.adapterName}: {error}</p>)}
            </div>}
          </div>}
          <DialogFooter>
            <Button variant="outline" disabled={batchBusy} onClick={() => setBatchTargets([])}>{t(batchReport ? 'common.close' : 'common.cancel')}</Button>
            {!batchReport && <Button variant="destructive" disabled={batchBusy} onClick={() => void runBatchLeave()}>
              {batchBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t(batchOperation === 'remove' ? 'group_management.remove_submit' : 'group_management.submit')}
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

// ─── Detail view: 功能管理 / 人员管理 / 模拟聊天 ────────────────
const GroupDetail: React.FC<{ group: Group; embedded?: boolean; initialAdapterId?: string; dlg: any; onBack: () => void; onChanged: () => void; welcomeRef: React.RefObject<HTMLTextAreaElement> }> = ({ group, embedded, initialAdapterId, dlg, onBack, onChanged, welcomeRef }) => {
  const { t } = useTranslation();
  const showingSamples = useTourActive();
  const toast = useToast();
  const [tab, setTab] = useState<'function' | 'plugins' | 'members' | 'qqadmin' | 'logs' | 'chat' | 'ai' | 'files'>('function');
  const accounts = group.accounts?.length ? group.accounts : [{
    adapterId: '', adapterName: '', loginId: '', platform: group.platform, endpointId: group.groupId,
    connected: false, enabled: group.enabled, ai_enabled: group.ai_enabled, locked: group.locked,
    card: group.card, activeLog: group.activeLog, observers: group.observers, botRole: group.botRole,
    memberCount: group.memberCount, inviter: group.inviter, locale: group.locale, left: group.left,
    lastCommandAt: group.lastCommandAt, canLeaveGroup: group.canLeaveGroup,
    welcome: group.welcome, welcome_delay: group.welcome_delay, welcome_cooldown: group.welcome_cooldown,
  } satisfies GroupAccount];
  const [accountId, setAccountId] = useState(() => (accounts.find((a) => a.adapterId === initialAdapterId) || accounts.find((a) => a.connected && !a.left) || accounts[0]).adapterId);
  const account = accounts.find((a) => a.adapterId === accountId) || accounts[0];
  const activeGroup: Group = { ...group, ...account, platform: account.platform, accounts: group.accounts };
  const base = '/groups/' + encodeURIComponent(activeGroup.platform) + '/' + encodeURIComponent(group.groupId);
  const scopedBody = { adapterId: account.adapterId, endpointId: account.endpointId };
  // 平台能力位：按能力隐藏该平台不支持的 tab（成员列表/群文件），取不到时全显示。
  const [caps, setCaps] = useState<Record<string, Record<string, boolean>> | null>(null);
  useEffect(() => {
    if (showingSamples) return;
    fetch('/api/platform-caps').then((r) => r.json())
      .then((j) => setCaps(j.data || {})).catch(() => setCaps(null));
  }, [showingSamples]);
  const pcaps = caps?.[activeGroup.platform];
  const showQQAdmin = activeGroup.platform === 'qq_official' && !!account.adapterId && !account.left && pcaps?.qq_group_admin !== false;
  useEffect(() => {
    if (tab === 'qqadmin' && !showQQAdmin) setTab('function');
  }, [tab, showQQAdmin]);
  const tabVisible = (k: string) => {
    if (k === 'qqadmin') return showQQAdmin;
    if (!pcaps) return true;
    if (k === 'members') return pcaps.member_list !== false;
    if (k === 'files') return pcaps.group_file !== false;
    return true;
  };

  return (
    <div className="space-y-5">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {!embedded && <Button aria-label={t('common.back')} variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>}
        <GroupAvatar groupId={group.groupId} platform={activeGroup.platform} />
        <div>
          <h1 className="break-words text-xl font-bold tracking-tight leading-tight">{group.name}</h1>
          <GroupCommandTime value={activeGroup.lastCommandAt} t={t} />
          <div className="flex items-center gap-2 mt-0.5">
            <StatusBadge g={activeGroup} t={t} />
            <span className="inline-flex min-w-0 items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs">
              <PlatformIcon platform={activeGroup.platform} />
              <span className="truncate font-mono text-muted-foreground">{group.groupId}</span>
            </span>
            {group.bindings && group.bindings.length > 0 && (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span>{t('panel_misc.bound')}</span>
                {group.bindings.map((b) => (
                  <span key={`${b.adapterType}:${b.adapterAccount}:${b.endpointId}`} className="inline-flex items-center gap-1">
                    <PlatformIcon platform={b.adapterType} className="h-3.5 w-3.5" />
                    {platformLabel(b.adapterType)} {b.adapterAccount}:{b.endpointId}
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-lg border bg-muted/20 p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-medium">{t('groups.account_scope')}</div>
          <p className="text-xs text-muted-foreground">{t('groups.account_scope_hint')}</p>
        </div>
        <Select value={account.adapterId || '__legacy__'} onValueChange={(v) => setAccountId(v === '__legacy__' ? '' : v)}>
          <SelectTrigger className="w-full sm:w-[320px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {accounts.map((a) => {
              const idPart = a.platform === 'qq_official' ? (a.appId || a.loginId) : a.loginId;
              const nick = a.loginName || a.adapterName || platformLabel(a.platform);
              return (
              <SelectItem key={a.adapterId || '__legacy__'} value={a.adapterId || '__legacy__'} className="pr-2">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <PlatformIcon platform={a.platform} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{nick}{idPart ? `(${idPart})` : ''}</span>
                </span>
              </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)} className="space-y-5">
      <TabsList variant="page" aria-label={t('groups.title')}>
        {([['function', Settings2, t('groups.tab_function')], ['ai', Sparkles, t('groups.tab_ai')], ['plugins', Blocks, t('groups.tab_plugins')], ['members', Users, t('groups.tab_members')], ['qqadmin', ShieldCheck, t('qq_manage.tab')], ['logs', ScrollText, t('groups.tab_logs')], ['files', FolderOpen, t('groups.tab_files')], ['chat', MessagesSquare, t('groups.tab_chat')]] as const).filter(([k]) => tabVisible(k)).map(([k, Icon, label]) => (
          <TabsTrigger key={k} value={k}>
            <Icon className="h-4 w-4" />{label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent key={`${base}:${account.adapterId}`} value={tab} className="mt-0">
      {tab === 'function' && <FunctionTab group={activeGroup} base={base} scopedBody={scopedBody} onChanged={onChanged} onBack={onBack} goChat={() => setTab('chat')} t={t} toast={toast} dlg={dlg} welcomeRef={welcomeRef} />}
      {tab === 'ai' && <AiGroupTab group={activeGroup} base={base} scopedBody={scopedBody} onChanged={onChanged} t={t} toast={toast} dlg={dlg} />}
      {tab === 'plugins' && <PluginsTab group={activeGroup} adapterId={account.adapterId} t={t} toast={toast} />}
      {tab === 'members' && <MembersTab base={base} adapterId={account.adapterId} endpointId={account.endpointId} t={t} toast={toast} dlg={dlg} />}
      {tab === 'qqadmin' && showQQAdmin && <QQOfficialAdminTab base={base} adapterId={account.adapterId} endpointId={account.endpointId} toast={toast} dlg={dlg} />}
      {tab === 'logs' && <LogsTab group={group} t={t} toast={toast} dlg={dlg} />}
      {tab === 'files' && <FilesTab base={base} t={t} toast={toast} />}
      {tab === 'chat' && <ChatTab base={base} platform={group.platform} t={t} toast={toast} dlg={dlg}
        channelKey={`${account.platform}:${account.adapterId}`}
        channels={accounts.map((a) => ({
          key: `${a.platform}:${a.adapterId}`, platform: a.platform, adapterAccount: a.adapterId,
          endpointId: a.endpointId,
          base: `/groups/${encodeURIComponent(a.platform)}/${encodeURIComponent(group.groupId)}`,
          label: (() => {
            const idPart = a.platform === 'qq_official' ? (a.appId || a.loginId) : a.loginId;
            const nick = a.loginName || a.adapterName || platformLabel(a.platform);
            return `${nick}${idPart ? `(${idPart})` : ''}`;
          })(),
        }))} />}
      </TabsContent>
      </Tabs>
    </div>
  );
};

// ── 插件分群启停（C#27 地基）──
// C#84：分群「人工智能」选项卡 —— 本群 AI 开关 + 群记忆（摘要/事实）查看与清空。
interface GMemItem { content: string; }
const AiGroupTab: React.FC<any> = ({ group, base, scopedBody, onChanged, t, toast, dlg }) => {
  const [aiOn, setAiOn] = useState(group.ai_enabled !== false);
  const [summaries, setSummaries] = useState<GMemItem[]>([]);
  const [facts, setFacts] = useState<GMemItem[]>([]);
  const [busy, setBusy] = useState(false);
  const scopeId = `${group.platform}:${group.groupId}`;
  const toggle = async (v: boolean) => {
    setAiOn(v);
    try { await jsend('PUT', base, { ai_enabled: v, ...scopedBody }); onChanged(); }
    catch (e) { setAiOn(!v); toast({ title: String(e), variant: 'destructive' }); }
  };
  const loadMem = useCallback(async () => {
    setBusy(true);
    try {
      const s = await jsend('GET', `/system/ai/memory?kind=summary&scope_id=${encodeURIComponent(scopeId)}`);
      const f = await jsend('GET', `/system/ai/memory?kind=fact&scope_id=${encodeURIComponent(scopeId)}`);
      setSummaries(s?.items || []); setFacts(f?.items || []);
    } catch (e) { toast({ title: String(e), variant: 'destructive' }); }
    finally { setBusy(false); }
  }, [scopeId, toast]);
  const clearMem = async () => {
    if (!(await dlg.confirm({ title: t('groups.ai_clear'), description: t('groups.ai_clear_confirm', { name: group.name }), destructive: true, confirmText: t('groups.ai_clear') }))) return;
    setBusy(true);
    try { await jsend('DELETE', `/system/ai/memory?scope_id=${encodeURIComponent(scopeId)}`); setSummaries([]); setFacts([]); toast({ title: t('common.save_success') }); }
    catch (e) { toast({ title: String(e), variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  useEffect(() => { loadMem(); }, [loadMem]);
  const empty = summaries.length === 0 && facts.length === 0;
  return (
    <div data-group-panel="ai" className="min-w-0 w-full space-y-4">
      <div className="flex items-center justify-between rounded-md border p-3">
        <div className="pr-4">
          <HelpLabel title={t('groups.ai_switch')} description={<p>{t('groups.ai_switch_desc')}</p>} labelClassName="text-sm font-medium" />
          <p className="text-xs text-muted-foreground mt-0.5">{t('groups.ai_switch_desc')}</p>
        </div>
        <Switch checked={aiOn} onCheckedChange={toggle} />
      </div>
      <div className="rounded-md border p-3 space-y-2">
        <div className="flex items-center justify-between">
          <HelpLabel title={t('groups.ai_memory')} description={<p>{t('groups.ai_memory_note')}</p>} labelClassName="text-sm font-medium" />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={loadMem}>{t('common.refresh')}</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs text-destructive" disabled={busy || empty} onClick={clearMem}>{t('groups.ai_clear')}</Button>
          </div>
        </div>
        {empty ? (
          <p className="text-xs text-muted-foreground">{t('groups.ai_no_memory')}</p>
        ) : (
          <div className="space-y-1.5">
            {summaries.map((s, i) => (
              <div key={'s' + i} className="rounded border bg-muted/40 p-2 text-xs whitespace-pre-wrap">
                <span className="font-medium text-muted-foreground mr-1">{t('groups.ai_summary')}:</span>{s.content}
              </div>
            ))}
            {facts.map((f, i) => (
              <div key={'f' + i} className="rounded border bg-muted/40 px-2 py-1 text-xs">{f.content}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface GroupPlugin { id: string; name: string; kind: 'js' | 'lua'; enabledGlobal: boolean; enabledInGroup: boolean; }
const PluginsTab: React.FC<any> = ({ group, adapterId, t, toast }) => {
  const [plugins, setPlugins] = useState<GroupPlugin[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ platform: group.platform, group: group.groupId, adapterId: adapterId || '' });
      const d = await jget<{ plugins: GroupPlugin[] }>('/groups/plugins?' + p.toString());
      setPlugins(d.plugins || []);
    } catch (e) { toast({ title: String(e), variant: 'destructive' }); }
    finally { setLoading(false); }
  }, [group.platform, group.groupId, adapterId, toast]);
  useEffect(() => { void load(); }, [load]);

  const toggle = async (pl: GroupPlugin, on: boolean) => {
    setPlugins((arr) => arr.map((x) => (x.id === pl.id ? { ...x, enabledInGroup: on } : x)));   // 乐观更新
    try {
      await jsend('POST', '/groups/plugins/toggle', { platform: group.platform, group: group.groupId, adapterId, pluginId: pl.id, enabled: on });
    } catch (e) {
      setPlugins((arr) => arr.map((x) => (x.id === pl.id ? { ...x, enabledInGroup: !on } : x)));   // 回滚
      toast({ title: String(e), variant: 'destructive' });
    }
  };

  const s = q.trim().toLowerCase();
  const shown = s ? plugins.filter((p) => p.name.toLowerCase().includes(s) || p.id.toLowerCase().includes(s)) : plugins;
  const offCount = plugins.filter((p) => !p.enabledInGroup).length;

  return (
    <div data-group-panel="plugins" className="min-w-0 w-full space-y-3">
      <HelpLabel title={t('modules.title')} description={<p>{t('groups.plugins_hint')}</p>} labelClassName="text-sm font-medium" />
      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder={t('groups.plugins_search')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{t('common.refresh')}
        </Button>
        <span className="text-xs text-muted-foreground">{t('groups.plugins_off_count', { n: offCount })}</span>
      </div>
      <div className="grid gap-1.5">
        {shown.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-md border px-3 py-2">
            {p.kind === 'lua' ? <Moon className="h-4 w-4 shrink-0 text-blue-500" /> : <Blocks className="h-4 w-4 shrink-0 text-amber-500" />}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate text-sm font-medium">{p.name}</span>
                {!p.enabledGlobal && <Badge variant="outline" className="text-[10px] shrink-0">{t('groups.plugins_global_off')}</Badge>}
              </div>
              <p className="truncate text-[11px] text-muted-foreground font-mono">{p.id}</p>
            </div>
            <Switch checked={p.enabledInGroup} onCheckedChange={(v) => toggle(p, v)} />
          </div>
        ))}
        {shown.length === 0 && !loading && <p className="py-6 text-center text-sm text-muted-foreground">{t('groups.plugins_empty')}</p>}
      </div>
    </div>
  );
};

// ── 功能管理 ──
const FunctionTab: React.FC<any> = ({ group, base, scopedBody, onChanged, onBack, goChat, t, toast, dlg, welcomeRef }) => {
  const showingSamples = useTourActive();
  const [savingSwitch, setSavingSwitch] = useState(false);
  const [card, setCard] = useState(group.card || '');
  const [editingCard, setEditingCard] = useState(false);   // C#50: 名片默认只读，点「修改」才编辑
  const [botNick, setBotNick] = useState('');               // 骰娘 QQ 本身昵称（无群名片时展示）
  const [leaveOpen, setLeaveOpen] = useState(false);        // C#50: 退群二次确认弹窗
  const [leaving, setLeaving] = useState(false);
  // C#49: 本群回复语言（空=默认）；下拉项来自后端已加载语言（含自定义翻译文件 C#46）。
  const [locale, setLocale] = useState<string>(group.locale || '');
  const [locales, setLocales] = useState<{ code: string; name: string }[]>([]);
  const [personas, setPersonas] = useState<PersonaTemplate[]>([]);
  const [personaInfo, setPersonaInfo] = useState<ActivePersonaInfo | null>(null);
  const [personaLoading, setPersonaLoading] = useState(!showingSamples);
  // Bound cross-platform groups may have a logical groupId that differs from
  // the selected adapter's real endpoint. Runtime persona lookup uses the
  // message targetId, so the editor must use that same endpoint here.
  const personaTargetId = group.endpointId || group.groupId;
  const personaAdapterId = scopedBody.adapterId || primaryAccount(group)?.adapterId || '';
  useEffect(() => {
    if (showingSamples) return;
    (async () => {
      try { const d = await jget<{ code: string; name: string }[]>('/i18n/locales'); setLocales(d || []); }
      catch { /* ignore */ }
    })();
  }, [showingSamples]);

  const loadPersonaState = useCallback(async () => {
    setPersonaLoading(true);
    try {
      const params = new URLSearchParams({ groupId: personaTargetId, platform: group.platform, adapterId: personaAdapterId });
      const [templates, active] = await Promise.all([
        jget<PersonaTemplate[]>('/personas'),
        jget<ActivePersonaInfo>('/personas/active?' + params.toString()),
      ]);
      setPersonas(templates || []);
      setPersonaInfo(active);
    } catch (e) {
      toast({ title: t('groups.persona_load_fail'), description: String(e), variant: 'destructive' });
    } finally {
      setPersonaLoading(false);
    }
  }, [personaTargetId, personaAdapterId, group.platform, t, toast]);

  useEffect(() => { if (!showingSamples) void loadPersonaState(); }, [loadPersonaState, showingSamples]);

  const setGroupPersona = async (value: string) => {
    setPersonaLoading(true);
    try {
      if (value === '__inherit__') {
        const params = new URLSearchParams({ groupId: personaTargetId, platform: group.platform, adapterId: personaAdapterId });
        await jsend('DELETE', '/personas/active?' + params.toString());
      } else {
        const personaId = value === '__off__' ? 0 : Number(value);
        await jsend('POST', `/personas/${personaId}/activate`, {
          groupId: personaTargetId,
          platform: group.platform,
        });
      }
      await loadPersonaState();
      toast({ title: t('groups.persona_saved') });
    } catch (e) {
      toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' });
      setPersonaLoading(false);
    }
  };

  const hasPersonaOverride = personaInfo?.hasGroupOverride === true;
  const personaSelection = !hasPersonaOverride
    ? '__inherit__'
    : personaInfo && personaInfo.activeId > 0 ? String(personaInfo.activeId) : '__off__';
  const usesGlobalPool = !hasPersonaOverride && personaInfo?.adapterDefaultId == null && personaInfo?.pool?.some(item => item.weight > 0);
  const effectivePersona = usesGlobalPool ? t('weighted.pool_name') : personaInfo && personaInfo.activeId > 0
    ? (personas.find((p) => p.id === personaInfo.activeId)?.name || personaInfo.name || t('persona.global_unknown_name'))
    : t('persona.global_base_name');
  const inheritedPersonaId = personaInfo?.adapterDefaultId ?? personaInfo?.globalId ?? 0;
  const inheritedPool = personaInfo?.adapterDefaultId == null && personaInfo?.pool?.some(item => item.weight > 0);
  const globalPersona = inheritedPool ? t('weighted.pool_name') : inheritedPersonaId > 0
    ? (personas.find((p) => p.id === inheritedPersonaId)?.name || t('persona.global_unknown_name'))
    : t('persona.global_base_name');

  // Fetch the bot's own nickname for this platform (fallback display when no group card).
  useEffect(() => {
    if (showingSamples) return;
    (async () => {
      try {
        const list = await jget<any[]>('/adapters');
        const a = (list || []).find((x) => x.platform === group.platform && x.loginName) || (list || []).find((x) => x.loginName);
        if (a?.loginName) setBotNick(a.loginName);
      } catch { /* ignore — fallback stays empty */ }
    })();
  }, [group.platform, showingSamples]);

  const save = async (body: Record<string, unknown>) => {
    try {
      const result: GroupControlResult | null = await jsend('PUT', base, { ...body, ...scopedBody });
      toast({ title: t('common.save_success'),
        description: result?.logPaused ? t('groups.log_paused_notice', { name: result.logName }) : undefined });
      await onChanged();
    }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const setFunction = async (key: string, enabled: boolean) => {
    if (savingSwitch || group.left || (group.locked && key !== 'locked')) return;
    setSavingSwitch(true);
    try { await save({ [key]: enabled }); }
    finally { setSavingSwitch(false); }
  };
  const toggleGroupLock = async () => {
    if (savingSwitch || group.left) return;
    if (!group.locked && !await dlg.confirm({ title: t('groups.lock'), description: t('groups.lock_confirm', { name: group.name }), destructive: true, confirmText: t('groups.lock'), cancelText: t('common.close') })) return;
    await setFunction('locked', !group.locked);
  };
  const doLeave = async (removeRecord: boolean) => {
    setLeaving(true);
    try {
      await jsend('POST', `${base}/action`, { action: 'leave', removeRecord, ...scopedBody });
      setLeaveOpen(false); onChanged(); onBack();
    } catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
    finally { setLeaving(false); }
  };

  return (
    <div data-group-panel="function" className="min-w-0 w-full space-y-4">
      <section className="rounded-lg border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{t('groups.feature_overall')}</p>
            <p className="text-xs text-muted-foreground">{t('groups.feature_scope')}</p>
          </div>
          <div className="flex flex-wrap gap-2" data-tour="groups-power-actions">
            <Button id="group-bot-switch" variant="outline" disabled={savingSwitch || group.locked || group.left}
              onClick={() => { void setFunction('enabled', !group.enabled); }}>
              {group.enabled ? <PowerOff className="mr-2 h-4 w-4" /> : <Power className="mr-2 h-4 w-4" />}
              {t(group.enabled ? 'groups.bot_off' : 'groups.bot_on')}
            </Button>
            <Button variant={group.locked ? 'outline' : 'destructive'} disabled={savingSwitch || group.left}
              onClick={() => { void toggleGroupLock(); }}>
              <ShieldBan className="mr-2 h-4 w-4" />{t(group.locked ? 'common.undisable' : 'groups.lock')}
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t('groups.lock_hint')}</p>
        {!group.enabled && <p className="text-xs text-muted-foreground rounded bg-muted p-2">{t('groups.features_suspended')}</p>}
        <div className="border-t pt-3 space-y-4">
          {(['log', 'reply', 'roll', 'plugin'] as const).map((feature) => (
            <div key={feature} className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor={`group-${feature}-switch`}>{t(`groups.feature_${feature}`)}</Label>
                <p className="text-xs text-muted-foreground">{t(`groups.feature_${feature}_hint`)}</p>
              </div>
              <Switch id={`group-${feature}-switch`} checked={group[`${feature}_enabled`] !== false}
                disabled={savingSwitch || group.locked || group.left}
                onCheckedChange={(value) => { void setFunction(`${feature}_enabled`, value); }} />
            </div>
          ))}
        </div>
      </section>
      <div className="space-y-1">
        <HelpLabel title={t('groups.bot_card')} description={<p>{t('groups.bot_card_hint')}</p>} labelClassName="text-sm font-medium" />
        {editingCard ? (
          <div className="flex gap-2">
            <Input value={card} onChange={(e) => setCard(e.target.value)} placeholder={botNick || t('groups.bot_card')} autoFocus />
            <Button onClick={() => { void save({ card }); setEditingCard(false); }}>{t('common.save')}</Button>
            <Button variant="ghost" onClick={() => { setCard(group.card || ''); setEditingCard(false); }}>{t('common.cancel')}</Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-md border bg-muted/30 px-3 py-2 text-sm">
              {group.card
                ? group.card
                : <span className="text-muted-foreground">{botNick || t('groups.card_none')}<span className="ml-1 text-xs">({t('groups.card_uses_nick')})</span></span>}
            </div>
            <Button variant="outline" onClick={() => setEditingCard(true)}><Pencil className="mr-2 h-4 w-4" />{t('common.edit')}</Button>
          </div>
        )}
      </div>
      {/* C#47: 群邀请人（头像 + QQ），其群权限 = 群管理员 */}
      {group.inviter && (
        <div className="space-y-1">
          <HelpLabel title={t('groups.inviter')} description={<p>{t('groups.inviter_hint')}</p>} labelClassName="text-sm font-medium" />
          <p className="text-xs text-muted-foreground">{t('groups.inviter_hint')}</p>
          <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
            <img src={`https://q1.qlogo.cn/g?b=qq&nk=${group.inviter}&s=100`} alt=""
              className="h-8 w-8 rounded-full object-cover"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <span className="text-sm font-mono">{group.inviter}</span>
            <Badge variant="secondary" className="ml-auto text-[10px]">{t('groups.role_admin')}</Badge>
          </div>
        </div>
      )}

      {/* C#49: 本群回复语言（写 locale_settings，热生效） */}
      <div className="space-y-1">
        <HelpLabel title={t('groups.group_locale')} description={<p>{t('groups.group_locale_hint')}</p>} labelClassName="text-sm font-medium" />
        <Select value={locale || '__default__'} onValueChange={(v) => {
          const lc = v === '__default__' ? '' : v;
          setLocale(lc); void save({ locale: lc });
        }}>
          <SelectTrigger className="h-9 w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__default__">{t('groups.locale_default')}</SelectItem>
            {locales.map((l) => <SelectItem key={l.code} value={l.code}>{l.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <Sparkles className="h-4 w-4 text-primary" />
          {t('groups.group_persona')}
          <FeatureHelp title={t('groups.group_persona')} description={<p>{t('groups.group_persona_hint')}</p>} />
        </div>
        <p className="text-xs text-muted-foreground">{t('groups.group_persona_hint')}</p>
        <Select value={personaSelection} onValueChange={(value) => { void setGroupPersona(value); }} disabled={personaLoading || !personaInfo}>
          <SelectTrigger className="h-9 w-full sm:w-80">
            <SelectValue placeholder={personaLoading ? t('common.loading') : t('groups.persona_select')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__inherit__">{t('groups.persona_inherit', { name: globalPersona })}</SelectItem>
            <SelectItem value="__off__">{t('groups.persona_off')}</SelectItem>
            {personas.map((persona) => (
              <SelectItem key={persona.id} value={String(persona.id)}>{persona.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {personaInfo && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{t('groups.persona_effective', { name: effectivePersona })}</span>
            <Badge variant={hasPersonaOverride ? 'secondary' : 'outline'} className="text-[10px]">
              {hasPersonaOverride ? t('groups.persona_source_group') : t('groups.persona_source_global')}
            </Badge>
          </div>
        )}
      </div>


      {/* C#76: Welcome settings */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <HelpLabel title={t('groups.welcome_settings')} description={<p>{t('groups.welcome_settings_hint')}</p>} labelClassName="text-sm font-medium" />
          </div>
          <Switch checked={!!group.welcome} onCheckedChange={(v) => void save({ welcome: v ? t('groups.welcome_default_text') : '' })} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">{t('groups.welcome_text')}</Label>
          <VariablePicker field={welcomeRef} options={['at', 'user', 'nick'].map(name => ({ token: '{' + name + '}', description: t('groups.var_' + name) }))}
            onChange={welcome => void save({ welcome })} />
          <Textarea ref={welcomeRef} className="text-sm min-h-[72px] resize-y" value={group.welcome || ''} onChange={(e) => void save({ welcome: e.target.value })} placeholder={t('groups.welcome_text_ph')} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <Label className="text-xs text-muted-foreground">{t('groups.welcome_delay')}</Label>
            <Input className="h-8 text-sm" type="number" min={group.welcome_min_delay || 0} max={300} value={group.welcome_delay || ''} onChange={(e) => void save({ welcome_delay: e.target.value })} placeholder="0" />
            {(group.welcome_min_delay ?? 0) > 0 && <span className="text-[10px] text-muted-foreground">{t("groups.welcome_min_hint", { min: group.welcome_min_delay })}</span>}
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t('groups.welcome_cooldown')}</Label>
            <Input className="h-8 text-sm" type="number" min={group.welcome_min_cooldown || 0} max={3600} value={group.welcome_cooldown || ''} onChange={(e) => void save({ welcome_cooldown: e.target.value })} placeholder="0" />
            {(group.welcome_min_cooldown ?? 0) > 0 && <span className="text-[10px] text-muted-foreground">{t("groups.welcome_min_hint", { min: group.welcome_min_cooldown })}</span>}
          </div>
        </div>
      </div>
      <div className="space-y-2 pt-2 border-t">
        <label className="text-sm font-medium">{t('groups.danger_zone')}</label>
        <div className="flex flex-wrap gap-2">
          {/* C#50: 发消息 → 跳转到模拟聊天页 */}
          <Button variant="outline" onClick={() => goChat?.()}><Send className="mr-2 h-4 w-4" />{t('groups.send_message')}</Button>
          {/* C#50: 退群二次确认（两种选项） */}
          <Button variant="outline" disabled={group.canLeaveGroup !== true} onClick={() => setLeaveOpen(true)}><LogOut className="mr-2 h-4 w-4" />{t('groups.leave')}</Button>
          <Button variant="ghost" className="text-muted-foreground" onClick={async () => {
            if (!await dlg.confirm({ title: t('groups.remove'), description: t('groups.remove_confirm', { id: group.groupId }) })) return;
            try { await jsend('DELETE', base, scopedBody); onChanged(); onBack(); } catch (e) { toast({ title: t('common.delete_fail'), description: String(e), variant: 'destructive' }); }
          }}>{t('groups.remove')}</Button>
        </div>
      </div>

      {/* C#50: 退群二次确认弹窗 —— 退群并移除记录 / 仅退群保留记录 */}
      <Dialog open={leaveOpen} onOpenChange={(o) => { if (!leaving) setLeaveOpen(o); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('groups.leave_title', { name: group.name })}</DialogTitle>
            <DialogDescription>{t('groups.leave_desc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <Button variant="destructive" disabled={leaving} onClick={() => doLeave(true)} className="w-full">
              <Trash2 className="mr-2 h-4 w-4" />{t('groups.leave_and_remove')}
            </Button>
            <Button variant="outline" disabled={leaving} onClick={() => doLeave(false)} className="w-full">
              <LogOut className="mr-2 h-4 w-4" />{t('groups.leave_keep_record')}
            </Button>
            <Button variant="ghost" disabled={leaving} onClick={() => setLeaveOpen(false)} className="w-full">{t('common.cancel')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ── 人员管理 ──
const MembersTab: React.FC<any> = ({ base, adapterId, endpointId, t, toast, dlg }) => {
  const [members, setMembers] = useState<Member[]>([]);
  const [botRole, setBotRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ adapterId: adapterId || '', endpointId: endpointId || '' });
      const d = await jget<{ botRole: string; members: Member[] }>(`${base}/members?${query}`);
      setBotRole(d.botRole); setMembers(d.members || []);
      if ((d.members || []).length === 0) {
        setTimeout(async () => {
          try { const d2 = await jget<{ botRole: string; members: Member[] }>(`${base}/members?${query}`); setBotRole(d2.botRole); setMembers(d2.members || []); } catch { /* ignore */ }
        }, 2000);
      }
    } catch (e) { toast({ title: t('common.load_fail'), description: String(e), variant: 'destructive' }); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, adapterId, endpointId]);
  useEffect(() => { void load(); }, [load]);

  const official = base.startsWith('/groups/qq_official/') && !!adapterId;
  const botState = useBotState({ path: base + '/qq-official-admin', adapterId, endpointId }, official);
  const canRemove = !official || qqGrant(botState.data, 'remove_member') !== false;
  const canManage = botRole === 'admin' || botRole === 'owner';
  const isOwner = botRole === 'owner';
  const act = async (userId: string, action: string, extra: Record<string, unknown> = {}) => {
    try { await jsend('POST', `${base}/member-action`, { userId, action, adapterId, endpointId, ...extra }); toast({ title: t('common.save_success') }); }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const filtered = members
    .filter((m) => !filter || m.nickname.includes(filter) || m.card.includes(filter) || m.userId.includes(filter))
    .sort((a, b) => {
      const rank = (r: string) => r === 'owner' ? 0 : r === 'admin' ? 1 : 2;
      const r = rank(a.role) - rank(b.role);
      if (r !== 0) return r;
      return (parseInt(a.userId, 10) || 0) - (parseInt(b.userId, 10) || 0);
    });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const shown = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t('groups.bot_role')}: <b>{roleLabel(t, botRole)}</b> · {members.length} {t('common.people_unit')}
          {!canManage && <span className="ml-2 text-amber-600">{t('groups.no_perm')}</span>}
        </p>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{t('common.refresh')}</Button>
      </div>
      <Input className="max-w-xs" placeholder={t('groups.member_search')} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} />
      {loading ? (
        <LoadingState className="py-12" />
      ) : (
        <>
          <div className="space-y-1">
            {shown.map((m) => (
              <div key={m.userId} className="flex items-center justify-between gap-2 rounded border p-2.5">
                <div className="min-w-0 flex items-center gap-2">
                  <img
                    src={`https://q1.qlogo.cn/g?b=qq&nk=${m.userId}&s=100`}
                    alt=""
                    className="h-7 w-7 rounded-full object-cover shrink-0 bg-muted"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                  <span className={cn(
                    'font-medium truncate',
                    m.role === 'owner' && 'text-amber-600',
                    m.role === 'admin' && 'text-emerald-600',
                  )}>{m.card || m.nickname}</span>
                  <span className="text-xs text-muted-foreground">{m.userId}</span>
                  {m.role === 'owner' && (
                    <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">{t('groups.role_owner')}</span>
                  )}
                  {m.role === 'admin' && (
                    <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">{t('groups.role_admin')}</span>
                  )}
                  {m.title && <Badge variant="secondary">{m.title}</Badge>}
                </div>
                {canManage && m.role !== 'owner' && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={async () => { const min = await dlg.prompt({ title: t('groups.act_ban'), description: t('groups.ban_prompt'), defaultValue: '10' }); if (min !== null) void act(m.userId, 'ban', { duration: Math.max(0, parseInt(min) || 0) * 60 }); }}>{t('groups.act_ban')}</Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void act(m.userId, 'unban')}>{t('groups.act_unban')}</Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={async () => { const c = await dlg.prompt({ title: t('groups.act_card'), description: t('groups.card_prompt'), defaultValue: m.card }); if (c !== null) void act(m.userId, 'card', { card: c }); }}>{t('groups.act_card')}</Button>
                    {isOwner && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={async () => { const ti = await dlg.prompt({ title: t('groups.act_title'), description: t('groups.title_prompt'), defaultValue: m.title }); if (ti !== null) void act(m.userId, 'title', { title: ti }); }}>{t('groups.act_title')}</Button>}
                    <Button size="sm" disabled={!canRemove} variant="ghost" className="h-7 px-2 text-xs text-destructive" onClick={async () => { if (await dlg.confirm({ title: t('groups.act_kick'), description: t('groups.kick_confirm'), destructive: true, confirmText: t('groups.act_kick') })) void act(m.userId, 'kick'); }}>{t('groups.act_kick')}</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <PaginationBar total={filtered.length} page={curPage} pageSize={pageSize} onPageChange={setPage} fixedSize compact />
        </>
      )}
    </div>
  );
};

// ── QQ 官方机器人 2.0 群管理（2026-08-10 API）──
interface QQMuteMember { member_openid: string; username?: string; mute_expire_at?: string; union_openid?: string; }
interface QQJoinRequest {
  join_request_id: string; member_openid: string; username?: string; apply_at?: string;
  apply_source?: string; invited_by?: string; risk_tips?: string; bot?: boolean;
  verify_info?: { method?: string; verify_message?: string; review_qa_list?: { question?: string; answer?: string }[] };
}
interface QQJoinStrategy {
  strategy_id: string; group_openids?: string[]; group_ids?: Array<string | number>;
  whitelist_user_count?: number; is_enable?: 'on' | 'off'; expire_at?: string;
  created_at?: string; updated_at?: string; remark?: string;
}
const QQOfficialAdminTab: React.FC<any> = ({ base, adapterId, endpointId, toast, dlg }) => {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const [section, setSection] = useState<'status' | 'announces' | 'requests' | 'mute' | 'strategies'>('status');
  const [loading, setLoading] = useState(false);
  const [muteData, setMuteData] = useState<any>({ global_rule: {}, members: [] });
  const [requests, setRequests] = useState<QQJoinRequest[]>([]);
  const [strategies, setStrategies] = useState<QQJoinStrategy[]>([]);
  const [memberOpenId, setMemberOpenId] = useState('');
  const [muteMinutes, setMuteMinutes] = useState('10');
  const apiPath = base + '/qq-official-admin';
  const scope = { path: apiPath, adapterId, endpointId };
  const overview = section === 'status' || section === 'announces';

  const load = useCallback(async () => {
    if (section === 'status' || section === 'announces') return;
    setLoading(true);
    try {
      const q = new URLSearchParams({ section, adapterId: adapterId || '', endpointId: endpointId || '', limit: section === 'requests' ? '50' : '100' });
      const d = await jget<any>(`${apiPath}?${q}`);
      if (section === 'mute') setMuteData({ global_rule: d?.global_rule || {}, members: d?.members || [] });
      else if (section === 'requests') setRequests(d?.list || []);
      else setStrategies(d?.strategies || []);
    } catch (e) {
      toast({ title: t('qq_manage.load_failed'), description: String(e), variant: 'destructive' });
    } finally { setLoading(false); }
  }, [section, adapterId, endpointId, apiPath, toast]);
  useEffect(() => { void load(); }, [load]);

  const post = async (body: Record<string, unknown>, success = t('qq_manage.done')) => {
    try {
      await jsend('POST', apiPath, { adapterId, endpointId, ...body });
      toast({ title: success });
      await load();
      return true;
    } catch (e) {
      toast({ title: t('common.operation_fail'), description: String(e), variant: 'destructive' });
      return false;
    }
  };
  const setMute = async () => {
    const minutes = Math.max(1, Number.parseInt(muteMinutes, 10) || 10);
    if (!memberOpenId.trim()) return;
    const expire = new Date(Date.now() + minutes * 60_000).toISOString();
    if (await post({ action: 'setMute', members: [{ op: 'add', member_openid: memberOpenId.trim(), mute_expire_at: expire }] }, t('qq_manage.mute_set'))) setMemberOpenId('');
  };
  const unmute = (id: string) => post({ action: 'setMute', members: [{ op: 'del', member_openid: id, mute_expire_at: '' }] }, t('qq_manage.unmuted'));
  const approve = (r: QQJoinRequest) => post({ action: 'approveJoin', memberOpenId: r.member_openid, joinRequestId: r.join_request_id, op: 'approve' }, t('qq_manage.approved'));
  const decline = async (r: QQJoinRequest) => {
    const reason = await dlg.prompt({ title: t('qq_manage.decline_title'), description: t('qq_manage.decline_reason'), defaultValue: '' });
    if (reason === null) return;
    await post({ action: 'approveJoin', memberOpenId: r.member_openid, joinRequestId: r.join_request_id, op: 'decline', rejectReason: reason }, t('qq_manage.declined'));
  };
  const createStrategy = async () => {
    const remark = await dlg.prompt({ title: t('qq_manage.create_strategy'), description: t('qq_manage.create_desc'), defaultValue: '' });
    if (remark === null) return;
    await post({ action: 'createStrategy', body: { group_openids: [endpointId], is_enable: 'on', remark } }, t('qq_manage.strategy_created'));
  };
  const editRemark = async (s: QQJoinStrategy) => {
    const remark = await dlg.prompt({ title: t('qq_manage.strategy_remark'), defaultValue: s.remark || '' });
    if (remark !== null) await post({ action: 'updateStrategy', strategyId: s.strategy_id, body: { remark } });
  };
  const whitelist = async (s: QQJoinStrategy, op: 'add' | 'del') => {
    const value = await dlg.prompt({ title: op === 'add' ? t('qq_manage.add_whitelist') : t('qq_manage.del_whitelist'), description: t('qq_manage.whitelist_hint'), defaultValue: '' });
    if (value === null) return;
    const users = value.split(/[\s,，]+/).map((v: string) => v.trim()).filter((v: string) => /^\d+$/.test(v));
    if (!users.length) return;
    await post({ action: 'updateWhitelist', strategyId: s.strategy_id, op, whitelistUsers: users }, t('qq_manage.whitelist_updated'));
  };
  const verifyText = (r: QQJoinRequest) => {
    const v = r.verify_info;
    if (!v) return t('qq_manage.no_verify_info');
    if (v.verify_message) return v.verify_message;
    const qa = (v.review_qa_list || []).map((x) => `${x.question || t('qq_manage.question')}：${x.answer || '—'}`).join('\n');
    return qa || t('qq_manage.no_verify_info');
  };

  return (
    <div className="space-y-4">
      {!overview && <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-medium">{t('qq_manage.title')}</div>
          <p className="text-xs text-muted-foreground">{t('qq_manage.desc')}</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}><RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />{t('common.refresh')}</Button>
      </div>}
      <Tabs value={section} onValueChange={(value) => setSection(value as typeof section)} className="space-y-4">
      <TabsList aria-label={t('qq_manage.title')} className="flex h-auto flex-wrap">
        {([['status', Settings2, t('qq_group.status')], ['announces', ScrollText, t('qq_group.announces')], ['requests', UserPlus, t('qq_manage.requests')], ['mute', ShieldBan, t('qq_manage.mute')], ['strategies', ShieldCheck, t('qq_manage.strategies')]] as const).map(([key, Icon, label]) => (
          <TabsTrigger key={key} value={key}>
            <Icon className="h-4 w-4" />{label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={section} className="mt-0">
      {section === 'status' ? <QQGroupStatus scope={scope} /> : section === 'announces' ? <QQAnnouncements scope={scope} /> : loading ? <LoadingState className="py-12" /> : section === 'requests' ? (
        <div className="space-y-2">
          {requests.length === 0 ? <div className="rounded-lg border py-12 text-center text-sm text-muted-foreground">{t('qq_manage.no_requests')}</div> : requests.map((r) => (
            <div key={r.join_request_id} className="rounded-lg border p-3 space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="font-medium">{r.username || t('qq_manage.applicant')} <span className="font-mono text-xs text-muted-foreground">{r.member_openid}</span></div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{verifyText(r)}</p>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>{r.apply_source === 'invited' ? t('qq_manage.invited') : t('qq_manage.applied')}</span>
                    {r.apply_at && <span>{coreTime(r.apply_at)}</span>}
                    {r.invited_by && <span>{t('qq_manage.inviter', { name: r.invited_by })}</span>}
                    {r.risk_tips && <span className="text-amber-600">{r.risk_tips}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" onClick={() => void approve(r)}>{t('qq_manage.approve')}</Button>
                  <Button size="sm" variant="destructive" onClick={() => void decline(r)}>{t('qq_manage.decline')}</Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : section === 'mute' ? (
        <div className="space-y-4">
          <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_140px_auto] sm:items-end">
            <div className="space-y-1"><Label>{t('qq_manage.member_openid')}</Label><Input value={memberOpenId} onChange={(e) => setMemberOpenId(e.target.value)} placeholder="member_openid" /></div>
            <div className="space-y-1"><Label>{t('qq_manage.mute_minutes')}</Label><Input inputMode="numeric" value={muteMinutes} onChange={(e) => setMuteMinutes(e.target.value.replace(/\D/g, ''))} /></div>
            <Button onClick={() => void setMute()} disabled={!memberOpenId.trim()}>{t('qq_manage.set_mute')}</Button>
          </div>
          <div className="rounded-lg border p-3 text-sm">{t('qq_manage.global_mute', { mode: muteData.global_rule?.mode || 'none' })}</div>
          {(muteData.members as QQMuteMember[]).length === 0 ? <div className="rounded-lg border py-10 text-center text-sm text-muted-foreground">{t('qq_manage.no_muted')}</div> : (
            <div className="rt-frame rounded-lg border overflow-x-auto"><table className="rt rt-record w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-2.5 text-left">{t('groups.members_label')}</th><th className="p-2.5 text-left">OpenID</th><th className="p-2.5 text-left">{t('common.expires_at')}</th><th className="p-2.5 text-right">{t('common.actions')}</th></tr></thead><tbody>
              {(muteData.members as QQMuteMember[]).map((m) => <tr key={m.member_openid} className="border-t"><td data-label={t('groups.members_label')} className="rt-title p-2.5">{m.username || '—'}</td><td data-label="OpenID" className="p-2.5 font-mono text-xs">{m.member_openid}</td><td data-label={t('common.expires_at')} className="p-2.5">{coreTime(m.mute_expire_at)}</td><td data-label={t('common.actions')} className="rt-footer p-2.5 text-right"><Button size="sm" variant="outline" onClick={() => void unmute(m.member_openid)}>{t('qq_manage.unmute')}</Button></td></tr>)}
            </tbody></table></div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end"><Button size="sm" onClick={() => void createStrategy()}><Plus className="mr-2 h-4 w-4" />{t('qq_manage.create_strategy')}</Button></div>
          {strategies.length === 0 ? <div className="rounded-lg border py-12 text-center text-sm text-muted-foreground">{t('qq_manage.no_strategies')}</div> : strategies.map((s) => (
            <div key={s.strategy_id} className="rounded-lg border p-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{s.remark || t('qq_manage.unnamed')}</span><Badge variant={s.is_enable === 'on' ? 'success' : 'secondary'}>{s.is_enable === 'on' ? t('common.enable') : t('qq_manage.disable')}</Badge></div>
                  <div className="font-mono text-xs text-muted-foreground">{s.strategy_id}</div>
                  <div className="text-xs text-muted-foreground">{t('qq_manage.strategy_info', { openids: (s.group_openids || []).length, groups: (s.group_ids || []).length, users: s.whitelist_user_count || 0 })}</div>
                  {s.expire_at && <div className="text-xs text-muted-foreground">{t('qq_manage.expires', { time: coreTime(s.expire_at) })}</div>}
                </div>
                <div className="flex max-w-full flex-wrap gap-1.5 sm:justify-end">
                  <Button size="sm" variant="outline" onClick={() => void post({ action: 'updateStrategy', strategyId: s.strategy_id, body: { is_enable: s.is_enable === 'on' ? 'off' : 'on' } })}>{s.is_enable === 'on' ? t('qq_manage.disable') : t('common.enable')}</Button>
                  <Button size="sm" variant="outline" onClick={() => void editRemark(s)}><Pencil className="mr-1 h-3.5 w-3.5" />{t('common.remark')}</Button>
                  <Button size="sm" variant="outline" onClick={() => void whitelist(s, 'add')}>{t('qq_manage.add_whitelist')}</Button>
                  <Button size="sm" variant="outline" onClick={() => void whitelist(s, 'del')}>{t('qq_manage.del_whitelist')}</Button>
                  <Button size="sm" variant="outline" onClick={() => void post({ action: 'executeStrategy', strategyId: s.strategy_id }, t('qq_manage.executed'))}><Play className="mr-1 h-3.5 w-3.5" />{t('qq_manage.execute_strategy')}</Button>
                  <Button size="sm" variant="destructive" onClick={async () => { if (await dlg.confirm({ title: t('qq_manage.delete_strategy_title'), description: t('qq_manage.delete_strategy_confirm', { name: s.remark || s.strategy_id }), destructive: true, confirmText: t('common.delete') })) await post({ action: 'deleteStrategy', strategyId: s.strategy_id }, t('qq_manage.strategy_deleted')); }}><Trash2 className="mr-1 h-3.5 w-3.5" />{t('common.delete')}</Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </TabsContent>
      </Tabs>
    </div>
  );
};
// ── 日志管理 ──
interface LogRow { id: number; name: string; gmId: string; status: number; createdAt: string; lastAt: string; count: number; }
const LogsTab: React.FC<any> = ({ group, t, toast, dlg }) => {
  const [rows, setRows] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/logs?groupId=${encodeURIComponent(group.groupId)}`);
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      setRows(j.data || []);
    } catch { toast({ title: t('common.load_fail'), variant: 'destructive' }); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.groupId]);
  useEffect(() => { void load(); }, [load]);

  const [uploading, setUploading] = useState<number | null>(null);
  const exportLog = (id: number, format: 'txt' | 'csv' | 'html') => {
    downloadPanelPath(`/api/logs/${id}/export?format=${format}`, `log-${id}.${format}`);
  };
  const upload = async (row: LogRow) => {
    setUploading(row.id);
    try {
      const r = await fetch(`/api/logs/${row.id}/upload`, { method: 'POST' });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      const url = j.data?.url || '';
      try { await navigator.clipboard.writeText(url); } catch { /* ignore */ }
      toast({ title: t('groups.log_uploaded'), description: url });
    } catch (e) { toast({ title: t('common.upload_fail'), description: String(e), variant: 'destructive' }); }
    finally { setUploading(null); }
  };
  const del = async (row: LogRow) => {
    if (!(await dlg.confirm({ title: t('common.delete'), description: t('groups.log_confirm_delete', { name: row.name }), destructive: true, confirmText: t('common.delete') }))) return;
    try {
      const r = await fetch(`/api/logs/${row.id}`, { method: 'DELETE' });
      const j = await r.json();
      if (j.code !== 0) throw new Error(j.message);
      void load();
    } catch (e) { toast({ title: t('common.operation_fail'), description: String(e), variant: 'destructive' }); }
  };

  const coreTime = useCoreTime();

  if (loading) return <LoadingState className="py-12" />;
  if (rows.length === 0) return <div className="rounded-lg border py-12 text-center text-sm text-muted-foreground">{t('groups.log_empty')}</div>;

  return (
    <div className="rt-frame rounded-lg border overflow-x-auto">
      <table className="rt rt-record w-full text-sm md:min-w-[920px] md:table-fixed">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            <th className="text-left font-medium p-2.5">{t('groups.log_name')}</th>
            <th className="text-left font-medium p-2.5 md:w-28">{t('groups.log_creator')}</th>
            <th className="text-left font-medium px-1.5 py-2.5 whitespace-nowrap md:w-36">{t('groups.log_start')}</th>
            <th className="text-left font-medium px-1.5 py-2.5 whitespace-nowrap md:w-36">{t('groups.log_last')}</th>
            <th className="text-left font-medium p-2.5 md:w-16">{t('groups.log_count')}</th>
            <th className="text-center font-medium p-2.5 md:w-[21rem]">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t hover:bg-muted/30">
              <td data-label={t('groups.log_name')} className="rt-title p-2.5 font-medium break-words">{r.name}</td>
              <td data-label={t('groups.log_creator')} className="p-2.5 font-mono text-xs break-all">{r.gmId}</td>
              <td data-label={t('groups.log_start')} className="px-1.5 py-2.5 text-muted-foreground text-[11px] whitespace-nowrap">{coreTime(r.createdAt)}</td>
              <td data-label={t('groups.log_last')} className="px-1.5 py-2.5 text-muted-foreground text-[11px] whitespace-nowrap">{coreTime(r.lastAt)}</td>
              <td data-label={t('groups.log_count')} className="p-2.5">{r.count}</td>
              <td data-label={t('common.actions')} className="rt-footer p-2.5 md:w-[21rem]">
                <LogActionButtons
                  onPreview={() => { window.location.hash = `#/log-viewer?id=${r.id}`; }}
                  onDownload={(format) => exportLog(r.id, format)}
                  onUpload={() => void upload(r)}
                  onDelete={() => void del(r)}
                  uploading={uploading === r.id}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ── 模拟聊天 ──
// 头像（QQ 用 qlogo）+ 用户标识（QQ号/适配器编码）+ 解析消息里的图片(CQ码/[图片:])
// 渲染为缩略图，点击放大。
const ChatAvatar: React.FC<{ userId?: string; sender: string; platform: string; self: boolean }> = ({ userId, sender, platform, self }) => {
  const [broken, setBroken] = useState(false);
  const url = !broken && platform === 'onebot_v11' && userId ? `https://q1.qlogo.cn/g?b=qq&nk=${userId}&s=100` : '';
  const initial = (sender || '?').trim().charAt(0).toUpperCase();
  return (
    <div className={`h-9 w-9 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-xs font-medium ${self ? 'bg-primary/15 text-primary' : 'bg-muted-foreground/15 text-muted-foreground'}`}>
      {url ? <img src={url} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : <span>{initial}</span>}
    </div>
  );
};

// C#99：文件大小可读化。
const fmtSize = (n: number): string => {
  if (!n || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

// 把一条消息内容（可能含 CQ 码 / [图片:URL]）渲染成文本 + 图片缩略图。
// C#99：[CQ:file,...] 渲染成文件条目，onFile 提供时可点击下载。
const renderMessage = (content: string, onZoom: (src: string) => void,
                       quoteLookup?: (id: string) => { sender: string; excerpt: string } | null,
                       quoteLabel = 'reply',
                       onFile?: (fileId: string, busid: string, name: string) => void,
                       fileLabel = 'download'): React.ReactNode => {
  const re = /\[CQ:image,[^\]]*\]|\[img,[^\]]*\]|\[图片?:[^\]]*\]|\[CQ:at,qq=(\d+)\]|\[CQ:face,[^\]]*\]|\[CQ:reply,id=([^\]]+)\]|\[CQ:file,[^\]]*\]/g;
  const out: React.ReactNode[] = [];
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  const pushText = (s: string) => { if (s) out.push(<span key={`t${k++}`}>{s}</span>); };
  while ((m = re.exec(content)) !== null) {
    pushText(content.slice(last, m.index));
    last = re.lastIndex;
    const tok = m[0];
    // C#59: 引用消息 [CQ:reply,id=…] → 引用气泡（能在当前窗口找到被引消息则显示摘要）
    if (tok.startsWith('[CQ:reply')) {
      const q = m[2] ? quoteLookup?.(m[2].trim()) : null;
      out.push(
        <span key={`q${k++}`} className="mb-1 block rounded border-l-2 border-primary/50 bg-black/5 dark:bg-white/10 px-2 py-0.5 text-xs opacity-80">
          ↩ {q ? `${q.sender}: ${q.excerpt}` : quoteLabel}
        </span>
      );
      continue;
    }
    // C#99：文件消息（群文件上传事件/文件消息段）→ 文件条目 + 下载。
    if (tok.startsWith('[CQ:file')) {
      const gv = (field: string) => {
        const mm = tok.match(new RegExp(field + '=([^,\\]]*)'));
        return mm ? mm[1].trim() : '';
      };
      const name = gv('name') || 'file';
      const fid = gv('id');
      const busid = gv('busid');
      const size = Number(gv('size')) || 0;
      out.push(
        <span key={`fl${k++}`} className="my-1 flex items-center gap-2 rounded-md border bg-black/5 dark:bg-white/10 px-2.5 py-1.5 text-xs max-w-[280px]">
          <FileText className="h-4 w-4 shrink-0 opacity-70" />
          <span className="truncate flex-1" title={name}>{name}{size > 0 ? ` (${fmtSize(size)})` : ''}</span>
          {fid && onFile && (
            <button className="text-primary hover:underline shrink-0" onClick={() => onFile(fid, busid, name)}>{fileLabel}</button>
          )}
        </span>
      );
      continue;
    }
    if (tok.startsWith('[CQ:image') || tok.startsWith('[img') || tok.startsWith('[图')) {
      // 取 file=URL 或 url=URL 或 [图片:URL]
      const um = tok.match(/(?:file|url)=([^,\]]+)/) || tok.match(/\[图片?:([^\]]+)\]/);
      let src = um ? um[1].trim() : '';
      // C#56/57：本站资产统一走相对路径，本地目录引用转 /api/assets/，
      // 旧数据里的 http://localhost:xx/api/assets/.. 在其他设备浏览也能显示。
      src = managedImageSource(src);
      // C#65：入站图片已本地化为 /api/chat/images/..（同源，无 rkey 问题）。
      if (/^https?:\/\//i.test(src) || src.startsWith('/api/')) {
        out.push(
          // referrerPolicy=no-referrer：QQ 图床(gchat.qpic.cn 等)有防盗链，带 Referer 会 400；
          // 不发 Referer 即可像直接访问那样加载。
          <img key={`i${k++}`} src={src} alt={i18next.t('panel_misc.image')} loading="lazy" referrerPolicy="no-referrer"
            onClick={() => onZoom(src)}
            className="my-1 max-h-32 max-w-[200px] rounded-md cursor-zoom-in object-cover block border" />
        );
      } else out.push(<span key={`i${k++}`} className="opacity-70">{i18next.t('panel_misc.image')}</span>);
    } else if (tok.startsWith('[CQ:at')) {
      out.push(<span key={`a${k++}`} className="text-primary">@{m[1]}</span>);
    } else {
      out.push(<span key={`f${k++}`} className="opacity-70">{i18next.t('panel_misc.face')}</span>);
    }
  }
  pushText(content.slice(last));
  return out;
};

// ── C#99 群文件：浏览根目录/文件夹，点击下载（经适配器取直链）──────────
interface GFile { fileId: string; name: string; size: number; busid: number; uploadTime: number; uploader: string; uploaderName: string; downloadTimes: number }
interface GFolder { folderId: string; name: string; count: number }

const FilesTab: React.FC<any> = ({ base, t, toast }) => {
  const coreTime = useCoreTime();
  const [files, setFiles] = useState<GFile[]>([]);
  const [folders, setFolders] = useState<GFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);   // C#110：上传中
  const upRef = useRef<HTMLInputElement>(null);
  // 面包屑：[{id:'',name:根目录}, ...进入的文件夹]
  const [crumbs, setCrumbs] = useState<{ id: string; name: string }[]>([]);
  const [dling, setDling] = useState<Set<string>>(new Set());   // 正在下载的 fileId

  const load = useCallback(async (folderId: string) => {
    setLoading(true); setError('');
    try {
      const d = await jget<{ files: GFile[]; folders: GFolder[] }>(
        `${base}/files${folderId ? `?folder=${encodeURIComponent(folderId)}` : ''}`);
      setFiles(d?.files || []); setFolders(d?.folders || []);
    } catch (e) { setError((e as Error).message); setFiles([]); setFolders([]); }
    finally { setLoading(false); }
  }, [base]);
  useEffect(() => { void load(''); }, [load]);

  const enter = (f: GFolder) => { setCrumbs((c) => [...c, { id: f.folderId, name: f.name }]); void load(f.folderId); };
  const jump = (idx: number) => {   // idx=-1 → 根目录
    const next = idx < 0 ? [] : crumbs.slice(0, idx + 1);
    setCrumbs(next);
    void load(next.length ? next[next.length - 1].id : '');
  };
  // C#110：网页上传文件到群文件（选文件 → base64 → 后端经适配器 upload_group_file）。
  const uploadFile = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) { toast({ title: t('groups.files_too_large'), variant: 'destructive' }); return; }
    setUploading(true);
    try {
      const dataUrl: string = await new Promise((res, rej) => {
        const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(f);
      });
      await jsend('POST', `${base}/file-upload`, { name: f.name, content: dataUrl });
      toast({ title: t('groups.files_upload_queued', { name: f.name }) });
      // 上传经 QQ 处理有延迟，稍后刷新列表
      setTimeout(() => { void load(crumbs.length ? crumbs[crumbs.length - 1].id : ''); }, 3000);
    } catch (e) { toast({ title: t('common.upload_fail'), description: String(e), variant: 'destructive' }); }
    finally { setUploading(false); }
  };

  // 下载：手机 WebView 不能用 blob:，走面板 /api 中转。桌面仍优先 QQ 直链。
  const download = async (f: GFile) => {
    const proxy = `/api${base}/file-download?file_id=${encodeURIComponent(f.fileId)}&busid=${f.busid}&name=${encodeURIComponent(f.name)}`;
    const filename = f.name || 'file';
    if (downloadHttpFile(proxy, filename)) return;
    setDling((s) => new Set(s).add(f.fileId));
    try {
      const d = await jget<{ url: string }>(`${base}/file-url?file_id=${encodeURIComponent(f.fileId)}&busid=${f.busid}`);
      if (!d?.url) throw new Error('no url');
      const resp = await fetch(d.url);
      if (!resp.ok) throw new Error('http ' + resp.status);
      await saveDownload(await resp.blob(), filename);
    } catch {
      window.open(proxy, '_blank');
    } finally {
      setDling((s) => { const n = new Set(s); n.delete(f.fileId); return n; });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap text-sm">
        <button className={`hover:text-primary ${crumbs.length === 0 ? 'font-medium' : 'text-muted-foreground'}`} onClick={() => jump(-1)}>
          {t('groups.files_root')}
        </button>
        {crumbs.map((c, i) => (
          <React.Fragment key={c.id}>
            <span className="text-muted-foreground">/</span>
            <button className={`hover:text-primary ${i === crumbs.length - 1 ? 'font-medium' : 'text-muted-foreground'}`} onClick={() => jump(i)}>{c.name}</button>
          </React.Fragment>
        ))}
        <span className="flex-1" />
        {/* C#110：上传文件到群文件 */}
        <input ref={upRef} type="file" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadFile(f); }} />
        <Button variant="outline" size="sm" onClick={() => upRef.current?.click()} disabled={uploading || loading}>
          {uploading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1 h-3.5 w-3.5" />}{t('common.upload')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => jump(crumbs.length - 1)} disabled={loading}>
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />{t('common.refresh')}
        </Button>
      </div>
      {loading ? (
        <LoadingState className="py-12" />
      ) : error ? (
        <div className="rounded-lg border py-10 text-center text-sm text-muted-foreground">{t('groups.files_unavailable')}<div className="mt-1 text-xs opacity-70">{error}</div></div>
      ) : folders.length === 0 && files.length === 0 ? (
        <div className="rounded-lg border py-10 text-center text-sm text-muted-foreground">{t('groups.files_empty')}</div>
      ) : (
        <div className="rt-frame rounded-lg border overflow-x-auto">
          <table className="rt rt-record w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left font-medium p-2.5">{t('common.name')}</th>
                <th className="text-left font-medium p-2.5 w-24">{t('common.size')}</th>
                <th className="text-left font-medium p-2.5 w-40">{t('groups.files_uploader')}</th>
                <th className="text-left font-medium p-2.5 w-40">{t('groups.files_time')}</th>
                <th className="p-2.5 w-20"></th>
              </tr>
            </thead>
            <tbody>
              {folders.map((f) => (
                <tr key={'d' + f.folderId} className="border-t hover:bg-muted/30 cursor-pointer" onClick={() => enter(f)}>
                  <td data-label={t('common.name')} className="rt-title p-2.5"><span className="flex items-center gap-2"><FolderOpen className="h-4 w-4 text-amber-500" />{f.name}<span className="text-xs text-muted-foreground">({f.count})</span></span></td>
                  <td data-label={t('common.size')} className="p-2.5 text-muted-foreground">—</td>
                  <td data-label={t('groups.files_uploader')} className="p-2.5"></td>
                  <td data-label={t('groups.files_time')} className="rt-body p-2.5"></td>
                  <td className="rt-footer p-2.5"></td>
                </tr>
              ))}
              {files.map((f) => (
                <tr key={f.fileId} className="border-t hover:bg-muted/30">
                  <td data-label={t('common.name')} className="rt-title p-2.5"><span className="flex items-center gap-2"><FileText className="h-4 w-4 opacity-60" /><span className="break-all">{f.name}</span></span></td>
                  <td data-label={t('common.size')} className="p-2.5 text-xs text-muted-foreground whitespace-nowrap">{fmtSize(f.size)}</td>
                  <td data-label={t('groups.files_uploader')} className="p-2.5 text-xs text-muted-foreground">{f.uploaderName || f.uploader}</td>
                  <td data-label={t('groups.files_time')} className="rt-body p-2.5 text-xs text-muted-foreground whitespace-nowrap">{coreTime(f.uploadTime)}</td>
                  <td data-label={t('common.actions')} className="rt-footer p-2.5">
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => download(f)} disabled={dling.has(f.fileId)}>
                      {dling.has(f.fileId) ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Download className="mr-1 h-3 w-3" />}{t('common.download')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// C#106：玩家私聊页复用同一套模拟聊天 UI；私聊没有群历史/戳一戳/群文件能力。
export const ChatTab: React.FC<any> = ({ base, platform, t, toast, dlg, privateChat = false, channels = [], channelKey: controlledKey }) => {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [input, setInput] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // C#43: only auto-stick to the bottom when the user is already there, so
  // scrolling up to read history isn't yanked back down by the 3s poll.
  const [stick, setStick] = useState(true);
  const fallbackChannel = { key: `${platform}:default`, platform, adapterAccount: '', endpointId: '', base, label: platform === 'qq_official' ? platformLabel('qq_official') : 'OneBot' };
  const availableChannels = channels.length ? channels : [fallbackChannel];
  const [channelKey, setChannelKey] = useState(() => (availableChannels.find((c: any) => c.platform === platform)?.key ?? availableChannels[0].key));
  const isControlled = controlledKey != null;
  const activeKey = isControlled ? controlledKey : channelKey;
  const activeChannel = availableChannels.find((c: any) => c.key === activeKey) ?? availableChannels[0];
  const activeBase = activeChannel.base || base;
  const activePlatform = activeChannel.platform || platform;
  useEffect(() => {
    if (!availableChannels.some((c: any) => c.key === channelKey)) setChannelKey(availableChannels[0].key);
  }, [channelKey, availableChannels]);
  const onScroll = () => {
    const el = boxRef.current; if (!el) return;
    setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
  };
  const toLatest = () => { const el = boxRef.current; if (el) { el.scrollTo(0, el.scrollHeight); setStick(true); } };

  const officialGroup = !privateChat && activePlatform === 'qq_official' && !!activeChannel.adapterAccount;
  const grants = useBotState({ path: activeBase + '/qq-official-admin',
    adapterId: activeChannel.adapterAccount, endpointId: activeChannel.endpointId }, officialGroup);
  const canRecallMember = !grants.error && qqGrant(grants.data, 'recall_others_message') === true;
  const historyUrl = activeBase + '/messages' + (officialGroup
    ? '?' + new URLSearchParams({ adapterAccount: activeChannel.adapterAccount }) : '');
  const poll = useCallback(async () => {
    try { const d = await jget<ChatLine[]>(historyUrl); setLines(d || []); } catch { /* ignore */ }
  }, [historyUrl]);
  const [recalling, setRecalling] = useState(false);
  const recall = async (line: ChatLine) => {
    if (!line.msgId || !officialGroup || recalling || !dlg) return;
    const path = activeBase + '/qq-official-admin';
    const scope = { adapterId: activeChannel.adapterAccount, endpointId: activeChannel.endpointId };
    setRecalling(true);
    try {
      if (!line.self) {
        const check = await readQQ<{ can_recall_member?: boolean }>({ path, ...scope }, 'recallCheck', { messageId: line.msgId });
        if (!check.can_recall_member) { toast({ title: t('qq_group.no_recall') }); return; }
      }
      if (!await dlg.confirm({ title: t('common.recall'), description: line.content.slice(0, 120),
        confirmText: t('common.recall'), destructive: true })) return;
      if (Date.now() / 1000 - line.time >= 120) { toast({ title: t('qq_group.expired') }); return; }
      await apiClient.post(path, { ...scope, action: line.self ? 'recall' : 'recallMember', messageId: line.msgId });
      toast({ title: t('qq_group.recalled') });
      await poll();
    } catch (e) {
      toast({ title: t('qq_group.' + qqGroupError(e)) });
      if (qqGroupError(e) === 'recalled') await poll();
    } finally { setRecalling(false); }
  };
  useEffect(() => {
    void poll();
    const id = setInterval(poll, 3000);
    return () => clearInterval(id);
  }, [poll]);
  useEffect(() => { if (stick) boxRef.current?.scrollTo(0, boxRef.current.scrollHeight); }, [lines, stick]);

  const send = async () => {
    const text = input.trim();
    if (!text) return;
    setInput(''); setStick(true);   // C#43: jump to latest after sending your own message
    try { await jsend('POST', `${activeBase}/messages`, { text, adapterAccount: activeChannel.adapterAccount || '', endpointId: activeChannel.endpointId || '' }); await poll(); }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };
  const sendRaw = async (text: string) => {
    setStick(true);
    try { await jsend('POST', `${activeBase}/messages`, { text, adapterAccount: activeChannel.adapterAccount || '', endpointId: activeChannel.endpointId || '' }); await poll(); }
    catch (e) { toast({ title: t('common.save_fail'), description: String(e), variant: 'destructive' }); }
  };

  // ── C#42: 发图 / 本地表情包 / 戳一戳 ──────────────────────────
  interface Sticker { url: string; code: string; }
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileUploading, setFileUploading] = useState(false);
  const [stickers, setStickers] = useState<Sticker[]>(() => {
    try { return JSON.parse(localStorage.getItem('dice-stickers') || '[]'); } catch { return []; }
  });
  const [stickerOpen, setStickerOpen] = useState(false);
  const saveStickers = (s: Sticker[]) => { setStickers(s); localStorage.setItem('dice-stickers', JSON.stringify(s)); };
  // D#10：模拟聊天可直接把任意文件上传到群文件，不必切换到「群文件」选项卡。
  const sendFile = async (file: File) => {
    if (file.size > 30 * 1024 * 1024) { toast({ title: t('groups.files_too_large'), variant: 'destructive' }); return; }
    setFileUploading(true); setStick(true);
    try {
      const dataUrl: string = await new Promise((res, rej) => {
        const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(file);
      });
      await jsend('POST', `${base}/file-upload`, { name: file.name, content: dataUrl });
      toast({ title: t('groups.files_upload_queued', { name: file.name }) });
      void poll();
    } catch (e) { toast({ title: t('common.upload_fail'), description: String(e), variant: 'destructive' }); }
    finally { setFileUploading(false); }
  };
  const poke = async (uid?: string) => {
    if (!uid) return;
    try { await jsend('POST', `${base}/poke`, { userId: uid }); toast({ title: t('groups.chat_poked') }); }
    catch (e) { toast({ title: t('common.operation_fail'), description: String(e), variant: 'destructive' }); }
  };

  return (
    <div className="relative flex flex-col h-[60vh] rounded-lg border">
      {availableChannels.length > 1 && !isControlled && (
        <div className="flex items-center gap-2 border-b bg-muted/20 px-3 py-2 text-xs">
          <span className="text-muted-foreground">{t('panel_misc.send_channel')}</span>
          <Select value={channelKey} onValueChange={setChannelKey}>
            <SelectTrigger className="h-7 w-auto min-w-[120px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {availableChannels.map((channel: any) => <SelectItem key={channel.key} value={channel.key} className="text-xs">{channel.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      <div ref={boxRef} onScroll={onScroll} className="flex-1 overflow-y-auto p-4 space-y-3">
        {lines.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">{t('groups.chat_empty')}</div>
        ) : lines.map((l) => (
          <div key={l.id} className={`flex gap-2 ${l.self ? 'flex-row-reverse' : 'flex-row'}`}>
            <ChatAvatar userId={l.userId} sender={l.sender} platform={activePlatform} self={l.self} />
            <div className={`max-w-[75%] flex flex-col ${l.self ? 'items-end' : 'items-start'}`}>
              <div className="text-xs opacity-70 mb-0.5 px-1 flex items-center flex-wrap gap-x-1">
                {l.sender}
                {l.userId && <span className="font-mono opacity-60">{l.userId}</span>}
                {/* C#44: 已撤回标注（内容仍显示） */}
                {l.recalled && <Badge variant="outline" className="h-4 px-1 text-[10px] text-destructive border-destructive/40">{t('groups.chat_recalled')}</Badge>}
                {officialGroup && dlg && !l.recalled && l.msgId && l.time <= Date.now() / 1000 && Date.now() / 1000 - l.time < 120 &&
                  <button className="hover:underline" disabled={recalling || (!l.self && !canRecallMember)} onClick={() => void recall(l)}>{t('common.recall')}</button>}
                {/* C#42: 戳一戳（对方消息） */}
                {!privateChat && !l.self && l.userId && (
                  <button title={t('groups.chat_poke')} onClick={() => poke(l.userId)}
                    className="opacity-40 hover:opacity-100 transition-opacity">👉</button>
                )}
              </div>
              <div className={`rounded-lg px-3 py-2 ${l.self ? 'bg-primary text-primary-foreground' : 'bg-muted'} ${l.recalled ? 'opacity-70' : ''}`}>
                <div className="text-sm whitespace-pre-wrap break-words">{renderMessage(l.content, setZoom,
                  (qid) => {   // C#59: 在当前窗口内按 msgId 找被引消息 → 摘要
                    const src = lines.find((x) => x.msgId === qid);
                    if (!src) return null;
                    const plain = src.content.replace(/\[CQ:[^\]]*\]/g, '[..]');
                    return { sender: src.sender, excerpt: plain.length > 30 ? plain.slice(0, 30) + '…' : plain };
                  }, t('groups.chat_quoted'),
                  // C#99：聊天里的文件 → 本端下载代理（带真实文件名）
                  privateChat ? undefined : (fid, busid, name) => {
                    downloadPanelPath(`/api${base}/file-download?file_id=${encodeURIComponent(fid)}&busid=${encodeURIComponent(busid)}&name=${encodeURIComponent(name)}`, name || 'file');
                  }, t('common.download'))}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {!stick && lines.length > 0 && (
        <button onClick={toLatest}
          className="absolute bottom-16 right-4 z-10 inline-flex items-center gap-1 rounded-full border bg-background/95 px-3 py-1.5 text-xs shadow-md hover:bg-muted">
          <ChevronDown className="h-3.5 w-3.5" />{t('groups.chat_to_latest')}
        </button>
      )}
      {/* C#42: 本地表情包面板 */}
      {stickerOpen && (
        <div className="border-t bg-muted/30 p-2 max-h-40 overflow-y-auto">
          <div className="flex flex-wrap gap-2">
            {stickers.map((s, i) => (
              <div key={i} className="relative group">
                <img src={s.url} alt="" className="h-14 w-14 rounded object-cover cursor-pointer border hover:border-primary"
                  onClick={() => { void sendRaw(s.code); setStickerOpen(false); }} />
                <button onClick={() => saveStickers(stickers.filter((_, x) => x !== i))}
                  className="absolute -top-1.5 -right-1.5 hidden group-hover:flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px]">×</button>
              </div>
            ))}
            <ImageResourcePicker directory="chat/stickers" iconOnly className="h-14 w-14 border-dashed" onSelect={(entry) => {
              setStickers((current) => { const next = [...current, { url: `/api/resources/images/content?id=${encodeURIComponent(entry.id)}`, code: entry.code }]; localStorage.setItem('dice-stickers', JSON.stringify(next)); return next; });
              toast({ title: t('groups.chat_sticker_added') });
            }} />
          </div>
          {stickers.length === 0 && <p className="mt-1 text-[11px] text-muted-foreground">{t('groups.chat_sticker_hint')}</p>}
        </div>
      )}
      <div className="flex gap-2 border-t p-3">
        {/* C#44: 通过 NapCat API 拉取历史消息（异步入库后随下一次轮询显示） */}
        {!privateChat && <Button variant="outline" size="icon" title={t('groups.chat_fetch_history')} onClick={async () => {
          try { await jsend('POST', `${base}/fetch-history`, {}); toast({ title: t('groups.chat_history_requested') }); setTimeout(() => void poll(), 2500); }
          catch (e) { toast({ title: t('common.operation_fail'), description: String(e), variant: 'destructive' }); }
        }}><Download className="h-4 w-4" /></Button>}
        {/* C#42: 发送图片 */}
        <ImageResourcePicker directory="chat" iconOnly onSelect={(entry) => { void sendRaw(entry.code); }} />
        {!privateChat && <Button variant="outline" size="icon" title={t('groups.chat_send_file')} onClick={() => fileRef.current?.click()} disabled={fileUploading}>
          {fileUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
        </Button>}
        {/* C#42: 表情包面板开关 */}
        <Button variant={stickerOpen ? 'secondary' : 'outline'} size="icon" title={t('groups.chat_stickers')} onClick={() => setStickerOpen((v) => !v)}>
          <Smile className="h-4 w-4" />
        </Button>
        <input ref={fileRef} type="file" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void sendFile(f); }} />
        <Input value={input} placeholder={t('groups.chat_placeholder')} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <Button onClick={send}><Send className="mr-2 h-4 w-4" />{t('common.send')}</Button>
      </div>
      {zoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 cursor-zoom-out p-6"
          onClick={() => setZoom(null)}>
          <img src={zoom} alt="" referrerPolicy="no-referrer" className="max-h-full max-w-full rounded-lg shadow-2xl" />
        </div>
      )}
    </div>
  );
};

export default GroupsPage;
// force rebuild
