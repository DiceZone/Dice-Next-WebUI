import { useTourState } from '@/components/onboarding/tour-data';
import { tourSamples } from '@/lib/tour-samples';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDialogs } from '@/hooks/use-dialogs';
import { useToast } from '@/hooks/use-toast';
import { Scroll, Upload, Trash2, Pencil, Download, RefreshCw, Dices, Plus, Package, Info, Share2 } from 'lucide-react';
import { RuleEditor } from './rule-editor';
import { RuleImportDialog } from '@/components/rules/rule-import-dialog';
import { RuleShareDialog } from '@/components/rules/rule-share-dialog';
import { NameList } from '@/components/rules/rule-summary';
import { HelpLabel } from '@/components/ui/help-label';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { PageHeader } from '@/components/ui/page-header';
import { ResponsiveActions } from '@/components/ui/responsive-actions';
import { saveDownload } from '@/lib/app-bridge';
import { ruleApi, type PluginRule, type RuleBundle, type RuleChoice, type RulePack } from '@/lib/rule-api';

/** 以插件形式提供的规则。 */
interface CompatRule {
  kind: 'js' | 'lua';
  name: string; author: string; version: string; file: string;
  commandList: string[]; enabled: boolean; ownerBundle?: string;
}
type Item = { type: 'pack'; data: RulePack } | { type: 'bundle'; data: RuleBundle } | { type: 'compat'; data: CompatRule };
interface FileRef { file: string; folder?: string; title: string; }

const BUILTIN = '__builtin__';

export const RulesPage: React.FC = () => {
  const { t } = useTranslation(); const toast = useToast(); const dlg = useDialogs(t);
  const [packs, setPacks] = useTourState<RulePack[]>([], tourSamples.rulePacks);
  const [bundles, setBundles] = useTourState<RuleBundle[]>([], tourSamples.ruleBundles);
  const [compatRules, setCompatRules] = useTourState<CompatRule[]>([], []);
  const [pluginRules, setPluginRules] = useState<PluginRule[]>([]);
  const [choices, setChoices] = useState<RuleChoice[]>([]);
  const [defaultRule, setDefaultRule] = useState('');
  const [loading, setLoading] = useTourState(false, false);
  const [editing, setEditing] = useState<{ file: string; folder?: string } | null>(null);
  const [sharing, setSharing] = useState<FileRef | null>(null);
  const [importing, setImporting] = useState(false);
  const [detailBundle, setDetailBundle] = useState<RuleBundle | null>(null);
  const [page, setPage] = useTourState(1, 1);
  const [pageSize, setPageSize] = useState(10);

  const fail = useCallback((error: unknown) => toast({ title: (error as Error).message, variant: 'destructive' }), [toast]);
  const loadAll = useCallback(async () => {
    setLoading(true);
    const plugins = async (path: string) => { try { return await ruleApi<any[]>('GET', path); } catch { return []; } };
    const [rules, packages, js, lua] = await Promise.all([
      ruleApi<{ packs: RulePack[]; plugins?: PluginRule[]; choices?: RuleChoice[]; default?: string }>('GET', '/rules').catch((error) => { fail(error); return null; }),
      ruleApi<{ bundles: RuleBundle[] }>('GET', '/rulepacks').catch(() => null),
      plugins('/plugins/js'), plugins('/mod/lua'),
    ]);
    if (rules) { setPacks(rules.packs || []); setPluginRules(rules.plugins || []); setChoices(rules.choices || []); setDefaultRule(rules.default || ''); }
    if (packages) setBundles(packages.bundles || []);
    setCompatRules([
      ...js.filter((p) => p.ruleCompat).map((p) => ({ kind: 'js' as const, name: p.name, author: p.author, version: p.version, file: p.file, commandList: p.commandList || [], enabled: p.enabled, ownerBundle: p.ownerBundle })),
      ...lua.filter((p) => p.ruleCompat).map((p) => ({ kind: 'lua' as const, name: p.title || p.name, author: p.author, version: p.version, file: p.name, commandList: [], enabled: p.enabled, ownerBundle: p.ownerBundle })),
    ]);
    setLoading(false);
  }, [fail, setBundles, setCompatRules, setLoading, setPacks]);
  useEffect(() => { void loadAll(); }, [loadAll]);

  const run = async (action: () => Promise<unknown>) => { try { await action(); await loadAll(); } catch (error) { fail(error); } };
  const toggle = (item: Item) => run(() => {
    const enabled = !item.data.enabled;
    if (item.type === 'pack') return ruleApi('POST', '/rules/toggle', { file: item.data.file, enabled });
    if (item.type === 'bundle') return ruleApi('POST', '/rulepacks/toggle', { folder: item.data.folder, enabled });
    return item.data.kind === 'js' ? ruleApi('POST', '/plugins/js/toggle', { file: item.data.file, enabled }) : ruleApi('POST', '/mod/lua/toggle', { name: item.data.file, enabled });
  });
  const remove = async (item: Item) => {
    const name = item.type === 'pack' ? item.data.fullName || item.data.name : item.data.name;
    if (!await dlg.confirm({ title: t(item.type === 'bundle' ? 'rules.bundle_delete_confirm' : 'rules.delete_confirm', { name, file: name }), confirmText: t('common.delete'), destructive: true })) return;
    await run(() => item.type === 'bundle' ? ruleApi('POST', '/rulepacks/delete', { folder: item.data.folder }) : ruleApi('POST', '/rules/delete', { file: item.data.file }));
  };
  const exportBundle = async (bundle: RuleBundle) => {
    try {
      const { filename, data } = await ruleApi<{ filename: string; data: string }>('GET', `/rulepacks/export?folder=${encodeURIComponent(bundle.folder)}`);
      await saveDownload(new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type: 'application/zip' }), filename);
    } catch (error) { fail(error); }
  };
  const changeDefault = async (key: string) => {
    const previous = defaultRule;
    setDefaultRule(key);
    try { await ruleApi('PUT', '/rules/default', { key }); toast({ title: t('common.save_success') }); } catch (error) { setDefaultRule(previous); fail(error); }
  };

  // 规则包内的规则与插件由规则包统一管理，不单独列出。
  const items: Item[] = [
    ...packs.filter((p) => !p.ownerBundle).map((data) => ({ type: 'pack' as const, data })),
    ...bundles.map((data) => ({ type: 'bundle' as const, data })),
    ...compatRules.filter((c) => !c.ownerBundle).map((data) => ({ type: 'compat' as const, data })),
  ];
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const curPage = Math.min(page, totalPages);
  const pageItems = items.slice((curPage - 1) * pageSize, curPage * pageSize);
  const defaultMissing = !!defaultRule && !choices.some((choice) => choice.key === defaultRule);

  const badges = (item: Item) => <>
    {item.type === 'pack' && item.data.builtin && <Badge variant="secondary" className="text-xs">{t('common.builtin')}</Badge>}
    {item.type === 'bundle' && <Badge className="bg-primary/15 text-xs text-primary">{t('rules.bundle_badge')}</Badge>}
    {item.type === 'compat' && <Badge className={item.data.kind === 'js' ? 'bg-violet-500/15 text-xs text-violet-700 dark:text-violet-400' : 'bg-blue-500/15 text-xs text-blue-700 dark:text-blue-400'}>{t(item.data.kind === 'js' ? 'modules.rule_compat' : 'rules.lua_compat_badge')}</Badge>}
    {!item.data.enabled && <Badge variant="outline" className="text-xs">{t('common.inactive')}</Badge>}
  </>;
  const details = (item: Item) => {
    const keys = item.type === 'compat' ? pluginRules.filter((rule) => rule.plugin === item.data.file).flatMap((rule) => rule.setKeys) : item.data.setKeys;
    const commands = item.type === 'pack' ? item.data.customCmds : item.type === 'compat' ? item.data.commandList : [];
    return <>
      {item.type !== 'compat' && item.data.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.data.description}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {keys.map((key) => <Badge key={key} variant="outline" className="font-mono">.set {key}</Badge>)}
        {item.type === 'pack' && <><span>· d{item.data.diceSides || '?'}</span>
          {item.data.customCheck && <span>· {t('rules.own_check')}</span>}
          {!!item.data.attributeCount && <span>· {t('rules.attribute_count', { n: item.data.attributeCount })}</span>}
          {item.data.manualCount > 0 && <span>· {t('rules.entry_count', { n: item.data.manualCount })}</span>}
          {item.data.helpCount > 0 && <span>· {t('rules.help_count', { n: item.data.helpCount })}</span>}</>}
        {item.type === 'bundle' && <><span>· {t('rules.bundle_stat', { rules: item.data.ruleFiles, cmds: item.data.cmdCount, help: item.data.helpdocEntries })}</span>
          {(item.data.luaMods > 0 || item.data.jsPlugins > 0) && <span>· {t('rules.bundle_plugins', { lua: item.data.luaMods, js: item.data.jsPlugins })}</span>}</>}
      </div>
      {commands.length > 0 && <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {commands.slice(0, 12).map((command) => <Badge key={command} variant="secondary" className="font-mono text-[11px]">.{command.replace(/^\./, '')}</Badge>)}
        {commands.length > 12 && <span className="text-[11px] text-muted-foreground">+{commands.length - 12}</span>}
      </div>}
    </>;
  };
  const icon = (item: Item) => item.type === 'compat'
    ? <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${item.data.kind === 'js' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'}`}>{`{${item.data.kind}}`}</span>
    : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">{item.type === 'bundle' ? <Package className="h-5 w-5" /> : <Dices className="h-5 w-5" />}</span>;
  const button = (label: string, Icon: typeof Info, onClick: () => void, destructive = false) =>
    <Button size="icon" variant="ghost" className={`h-9 w-9 shrink-0 ${destructive ? 'text-destructive' : ''}`} title={label} aria-label={label} onClick={onClick}><Icon className="h-4 w-4" /></Button>;

  return (
    <div className="space-y-6">
      <PageHeader icon={Scroll} title={t('rules.title')} description={t('rules.desc')} help={t('page_help.rules')}
        actions={<div data-tour="rules-actions" className="flex flex-wrap gap-2">
          <ResponsiveActions actions={[
            { id: 'refresh', label: t('common.refresh'), icon: RefreshCw, iconClassName: loading ? 'animate-spin' : '', disabled: loading, onAction: loadAll },
            { id: 'import', label: t('rules.import'), icon: Upload, onAction: () => setImporting(true) },
          ]} />
          <Button onClick={() => setEditing({ file: '' })}><Plus className="mr-2 h-4 w-4" />{t('ruleed.new')}</Button>
        </div>} />

      <Card><CardContent className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <HelpLabel title={t('rules.default_title')} description={<p>{t('rules.default_help')}</p>} labelClassName="text-sm font-medium" />
        <Select value={defaultRule || BUILTIN} onValueChange={(value) => void changeDefault(value === BUILTIN ? '' : value)}>
          <SelectTrigger className="w-full sm:w-72" aria-label={t('rules.default_title')}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={BUILTIN}>{t('rules.default_coc')}</SelectItem>
            {defaultMissing && <SelectItem value={defaultRule}>{t('rules.default_missing', { key: defaultRule })}</SelectItem>}
            {choices.map((choice) => <SelectItem key={choice.key} value={choice.key}>{choice.name}（{choice.key}）</SelectItem>)}</SelectContent>
        </Select>
      </CardContent></Card>

      <div data-tour="rules-list" className="space-y-2">
        {loading && !items.length && <p className="py-8 text-center text-sm text-muted-foreground">{t('common.loading')}</p>}
        {!loading && !items.length && <p className="py-8 text-center text-sm text-muted-foreground">{t('rules.empty')}</p>}
        {pageItems.map((item) => <Card key={`${item.type}/${item.type === 'bundle' ? item.data.folder : item.data.file}`} data-tour={item.type === 'bundle' ? 'rules-bundles' : undefined} className={item.data.enabled ? 'overflow-hidden' : 'overflow-hidden opacity-60'}>
          <CardContent className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
            <div className="flex w-full min-w-0 items-start gap-3 sm:flex-1">
              {icon(item)}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{item.type === 'pack' ? item.data.fullName || item.data.name : item.data.name}</span>
                  {item.data.version && <span className="text-xs text-muted-foreground">v{item.data.version}</span>}
                  {item.data.author && <span className="text-xs text-muted-foreground">{t('rules.by', { author: item.data.author })}</span>}
                  {badges(item)}
                </div>
                {details(item)}
              </div>
            </div>
            <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
              {item.type === 'bundle' && button(t('rules.bundle_contents'), Info, () => setDetailBundle(item.data))}
              {item.type === 'pack' && button(t('common.edit'), Pencil, () => setEditing({ file: item.data.file }))}
              {item.type === 'pack' && button(t('rules.share'), Share2, () => setSharing({ file: item.data.file, title: item.data.fullName || item.data.name }))}
              {item.type === 'bundle' && button(t('common.export'), Download, () => void exportBundle(item.data))}
              {(item.type === 'bundle' || (item.type === 'pack' && !item.data.builtin)) && button(t('common.delete'), Trash2, () => void remove(item), true)}
              <Switch checked={item.data.enabled} onCheckedChange={() => void toggle(item)} aria-label={t('rules.toggle')} title={t('rules.toggle')} className="ml-1" />
            </div>
          </CardContent>
        </Card>)}
        {totalPages > 1 && <PaginationBar total={items.length} page={curPage} pageSize={pageSize}
          onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} label={t('panel_misc.item_count', { count: items.length })} />}
      </div>

      {editing && <RuleEditor file={editing.file} folder={editing.folder} choices={choices} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void loadAll(); }} />}
      {importing && <RuleImportDialog onClose={() => setImporting(false)} onImported={() => { setImporting(false); void loadAll(); }} />}
      {sharing && <RuleShareDialog {...sharing} onClose={() => setSharing(null)} />}
      {detailBundle && <Dialog open onOpenChange={(open) => { if (!open) setDetailBundle(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{t('rules.bundle_contents_title', { name: detailBundle.name })}</DialogTitle>
            <DialogDescription className={detailBundle.description ? 'whitespace-pre-wrap' : 'sr-only'}>{detailBundle.description || t('rules.bundle_contents')}</DialogDescription></DialogHeader>
          <div className="space-y-4 text-sm">
            <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">{t('rules.bundle_rules')}</p>
              {packs.filter((pack) => pack.ownerBundleFolder === detailBundle.folder).map((pack) => <div key={pack.file} className="flex items-center gap-2 rounded-md border px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate">{pack.fullName || pack.name}</span>
                {button(t('common.edit'), Pencil, () => { setDetailBundle(null); setEditing({ file: pack.file, folder: detailBundle.folder }); })}
                {button(t('rules.share'), Share2, () => { setDetailBundle(null); setSharing({ file: pack.file, folder: detailBundle.folder, title: pack.fullName || pack.name }); })}
              </div>)}
              {!detailBundle.enabled && <div className="flex flex-wrap gap-1.5">{detailBundle.ruleNames.map((name) => <Badge key={name} variant="outline" className="font-mono text-xs">{name}</Badge>)}</div>}
            </div>
            <NameList label={t('rules.bundle_helpdocs')} names={detailBundle.helpdocFiles} mono />
            <NameList label={t('ruleed.decks')} names={detailBundle.deckFiles ?? []} mono />
            <NameList label={t('rules.bundle_cards')} names={detailBundle.cardFiles ?? []} mono />
            <NameList label="Lua" names={detailBundle.luaNames} mono />
            <NameList label="JavaScript" names={detailBundle.jsNames} mono />
          </div>
          <DialogFooter><Button variant="ghost" onClick={() => setDetailBundle(null)}>{t('common.close')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
      {dlg.node}
    </div>
  );
};
