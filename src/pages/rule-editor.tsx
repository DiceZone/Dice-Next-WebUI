import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dices, FlaskConical, Loader2 } from 'lucide-react';
import { VariableTextarea, tokens } from '@/components/reply/variable-picker';
import { RuleAttributes } from '@/components/rules/rule-attributes';
import { RuleCheck } from '@/components/rules/rule-check';
import { describedTokens, Field, PairList, RowList, TextField } from '@/components/rules/rule-fields';
import { RuleProblems } from '@/components/rules/rule-summary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FeatureHelp } from '@/components/ui/feature-help';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useFormLeaveGuard } from '@/hooks/use-form-leave-guard';
import { useToast } from '@/hooks/use-toast';
import { ruleApi, type RuleChoice, type RuleInspection, type RuleTestResult } from '@/lib/rule-api';
import {
  COC7R_OPTIONS, emptyCommand, formToJson, jsonToForm, parseTestAttributes, sampleCommands, STARTERS, type PackForm,
} from '@/lib/rule-pack-form';

interface Props { file: string; folder?: string; choices: RuleChoice[]; onClose: () => void; onSaved: () => void; }
const AUTO = '__auto__';
const TABS = ['basic', 'attributes', 'check', 'commands', 'content', 'advanced', 'source'] as const;
type Tab = typeof TABS[number];

export const RuleEditor: React.FC<Props> = ({ file, folder, choices, onClose, onSaved }) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const isNew = file === '';
  const [form, setForm] = useState<PackForm | null>(null);
  const [starters, setStarters] = useState<{ kind: string; content: string }[]>([]);
  const [saved, setSaved] = useState('');
  const [tab, setTab] = useState<Tab>('basic');
  const [source, setSource] = useState('');
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<RuleInspection | null>(null);
  const [command, setCommand] = useState('');
  const [attributes, setAttributes] = useState('');
  const [result, setResult] = useState<(RuleTestResult & { command: string }) | null>(null);
  const [testing, setTesting] = useState(false);
  const patch = useCallback((value: Partial<PackForm>) => setForm((old) => old && { ...old, ...value }), []);
  const fail = useCallback((error: unknown) => toast({ title: (error as Error).message, variant: 'destructive' }), [toast]);

  const open = useCallback((content: string) => {
    const next = jsonToForm(JSON.parse(content));
    setForm(next);
    setSaved(JSON.stringify(formToJson(next)));
  }, []);
  useEffect(() => {
    const load = isNew
      ? ruleApi<{ starters: { kind: string; content: string }[] }>('GET', `/rules/starters?lang=${encodeURIComponent(i18n.language)}`).then((data) => setStarters(data.starters))
      : ruleApi<{ content: string }>('GET', `/rules/file?file=${encodeURIComponent(file)}&folder=${encodeURIComponent(folder ?? '')}`).then((data) => open(data.content));
    load.catch((error) => { fail(error); if (!isNew) onClose(); });
    // 打开编辑器时读取一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, folder]);

  /** 目前内容；源码页写错时返回 null。 */
  const content = useMemo(() => {
    if (!form) return null;
    if (tab !== 'source') return JSON.stringify(formToJson(form), null, 2);
    try { const value = JSON.parse(source); return value && typeof value === 'object' && !Array.isArray(value) ? source : null; } catch { return null; }
  }, [form, source, tab]);
  const dirty = !!form && (content === null || JSON.stringify(JSON.parse(content)) !== saved);
  const guard = useFormLeaveGuard(dirty, saving);
  const close = async () => { if (!saving && (!dirty || await guard.confirmDiscard())) onClose(); };

  // 停止输入后检查一次。
  const named = !!form?.name.trim();
  useEffect(() => {
    if (!content || (!named && tab !== 'source')) { setReport(null); return; }
    let active = true;
    const timer = setTimeout(() => ruleApi<RuleInspection>('POST', '/rules/inspect', { text: content }).then((data) => { if (active) setReport(data); }).catch(() => { if (active) setReport(null); }), 600);
    return () => { active = false; clearTimeout(timer); };
  }, [content, named, tab]);

  const changeTab = (next: Tab) => {
    if (tab === 'source') {
      if (!content) { toast({ title: t('ruleed.bad_json'), variant: 'destructive' }); return; }
      setForm(jsonToForm(JSON.parse(content)));
    } else if (next === 'source' && form) setSource(JSON.stringify(formToJson(form), null, 2));
    setTab(next);
  };
  const save = async () => {
    if (!content) { toast({ title: t('ruleed.bad_json'), variant: 'destructive' }); return; }
    const pack = JSON.parse(content) as { name?: string };
    if (!pack.name?.trim()) { toast({ title: t('ruleed.need_name'), variant: 'destructive' }); if (tab !== 'source') setTab('basic'); return; }
    setSaving(true);
    try {
      if (!isNew) await ruleApi('PUT', '/rules/save', { file, folder: folder ?? '', content });
      else {
        const found = await ruleApi<RuleInspection>('POST', '/rules/inspect', { text: content });
        if (found.exists) throw new Error(t('ruleed.name_used', { name: pack.name }));
        await ruleApi('POST', '/rules/upload', { filename: found.file, content, overwrite: false });
      }
      toast({ title: t('common.save_success') });
      onSaved();
    } catch (error) { fail(error); }
    finally { setSaving(false); }
  };
  const run = async (text: string) => {
    if (!content || !text.trim()) { if (!content) toast({ title: t('ruleed.bad_json'), variant: 'destructive' }); return; }
    setCommand(text); setTesting(true);
    try { setResult({ ...await ruleApi<RuleTestResult>('POST', '/rules/test', { content, command: text, attrs: parseTestAttributes(attributes), nick: t('ruleed.test_nick'), lang: i18n.language }), command: text }); }
    catch (error) { fail(error); }
    finally { setTesting(false); }
  };

  const title = isNew ? t('ruleed.new') : t('ruleed.edit', { file: form?.fullName || form?.name || file });
  const header = <DialogHeader className="shrink-0 border-b px-5 py-5 text-left sm:px-6">
    <DialogTitle className="flex items-center gap-1.5 pr-8">{title}<FeatureHelp title={t('rules.title')} description={<p className="whitespace-pre-line">{t('page_help.rule_editor')}</p>} /></DialogTitle>
    <DialogDescription className={form ? 'break-all' : ''}>{form ? (isNew ? t('ruleed.new_desc') : file) : t('ruleed.starter_desc')}</DialogDescription>
  </DialogHeader>;

  if (!form) return <Dialog open onOpenChange={(value) => { if (!value) onClose(); }}>
    <DialogContent layout="editor" className="max-w-3xl gap-0 p-0">{header}
      <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
        {isNew && starters.length ? <div className="grid gap-3 sm:grid-cols-2">
          {STARTERS.filter((kind) => starters.some((starter) => starter.kind === kind)).map((kind) => <button key={kind} type="button" onClick={() => open(starters.find((starter) => starter.kind === kind)!.content)}
            className="flex items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Dices className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block font-medium">{t(`ruleed.starter_${kind}`)}</span><span className="mt-0.5 block text-xs text-muted-foreground">{t(`ruleed.starter_${kind}_desc`)}</span></span>
          </button>)}
        </div> : <p className="py-8 text-center text-sm text-muted-foreground">{t('common.loading')}</p>}
      </div>
    </DialogContent>
  </Dialog>;

  const field = (key: 'name' | 'fullName' | 'version' | 'author' | 'setKeys' | 'diceSides' | 'tip', label: string, help?: string, placeholder?: string) =>
    <TextField label={label} help={help} placeholder={placeholder} value={form[key]} onChange={(value) => patch({ [key]: value })} />;
  const base = form.base || AUTO;
  const commandVariables = [...describedTokens(t('ruleed.command_variables')), ...tokens(form.attributes.map((row) => row.name.trim()).filter(Boolean))];

  const panels: Record<Tab, React.ReactNode> = {
    basic: <div className="space-y-4">
      {form.mechanics === 'keeper-companion-2026' && <section className="space-y-3 rounded-lg border p-4" aria-label={t('coc7r_ui.title')}>
        <HelpLabel title={t('coc7r_ui.title')} description={<p className="whitespace-pre-line">{t('coc7r_ui.help')}</p>} />
        <p className="text-sm text-muted-foreground">{t('coc7r_ui.scope')}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {COC7R_OPTIONS.map(([key, fallback]) => <label key={key} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>{t('coc7r_ui.' + key)}</span>
            <Switch checked={form.options[key] ?? fallback} onCheckedChange={(checked) => patch({ options: { ...form.options, [key]: checked } })} />
          </label>)}
        </div>
      </section>}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('fullName', t('common.display_name'), undefined, t('ruleed.full_name_ph'))}
        {field('name', t('common.name'), t('ruleed.name_help'), 'my-rule')}
        {field('setKeys', t('ruleed.set_keys'), t('ruleed.set_keys_help'), 'myrule')}
        {field('diceSides', t('ruleed.dice_sides'), t('ruleed.dice_sides_help'))}
        {field('version', t('ruleed.version'))}
        {field('author', t('ruleed.author'))}
        <Field label={t('ruleed.base')} help={t('ruleed.base_help')}>
          <Select value={base} onValueChange={(value) => patch({ base: value === AUTO ? '' : value })}>
            <SelectTrigger className="h-9" aria-label={t('ruleed.base')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTO}>{t(form.check.custom ? 'ruleed.base_auto_none' : 'ruleed.base_auto_coc')}</SelectItem>
              <SelectItem value="none">{t('ruleed.base_none')}</SelectItem>
              {[...choices.filter((choice) => choice.key !== form.name), ...(form.base && form.base !== 'none' && !choices.some((choice) => choice.key === form.base) ? [{ key: form.base, name: form.base }] : [])]
                .map((choice) => <SelectItem key={choice.key} value={choice.key}>{choice.name}（{choice.key}）</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        {field('tip', t('ruleed.tip'), t('ruleed.tip_help'))}
      </div>
      <Field label={t('common.description')}><Textarea rows={3} aria-label={t('common.description')} className="text-sm" value={form.description} onChange={(event) => patch({ description: event.target.value })} /></Field>
    </div>,
    attributes: <RuleAttributes rows={form.attributes} onChange={(rows) => patch({ attributes: rows })} />,
    check: <RuleCheck check={form.check} onChange={(check) => patch({ check })} />,
    commands: <div className="space-y-5">
      <div className="space-y-2">
        <HelpLabel title={t('ruleed.custom')} description={<p className="whitespace-pre-line">{t('ruleed.custom_hint')}</p>} labelClassName="text-sm font-medium" />
        <RowList rows={form.commands} onChange={(commands) => patch({ commands })} create={emptyCommand}>
          {(row, update) => <>
            <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <Input className="h-9 text-sm" placeholder={t('ruleed.cmd_name')} aria-label={t('ruleed.cmd_name')} value={row.name} onChange={(event) => update({ name: event.target.value })} />
              <Input className="h-9 text-sm" placeholder={t('ruleed.cmd_help')} aria-label={t('ruleed.cmd_help')} value={row.help} onChange={(event) => update({ help: event.target.value })} />
            </div>
            <VariableTextarea rows={3} className="font-mono text-sm" options={commandVariables} aria-label={t('ruleed.cmd_tmpl')} placeholder={t('ruleed.cmd_tmpl_ph')} value={row.text} onValueChange={(text) => update({ text })}
              extraTools={row.legacy && <span className="flex items-center gap-1"><Badge variant="outline" className="text-[11px]">{t('ruleed.legacy')}</Badge>
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => update({ legacy: false })}>{t('ruleed.legacy_convert')}</Button></span>} />
          </>}
        </RowList>
      </div>
      <PairList label={t('ruleed.cmd_alias')} help={t('ruleed.cmd_alias_help')} rows={form.cmdAlias} onChange={(cmdAlias) => patch({ cmdAlias })} name={t('ruleed.cmd_in')} value={t('ruleed.cmd_target')} />
      <TextField label={t('ruleed.disable')} help={t('ruleed.disable_help')} value={form.disableCmds} onChange={(disableCmds) => patch({ disableCmds })} placeholder="jrrp, tarot" />
    </div>,
    content: <div className="space-y-5">
      <PairList multiline label={t('ruleed.entries')} help={t('ruleed.entries_help')} rows={form.entries} onChange={(entries) => patch({ entries })} name={t('ruleed.term')} value={t('ruleed.explain')} />
      <PairList multiline label={t('ruleed.help')} help={t('ruleed.help_help')} rows={form.help} onChange={(help) => patch({ help })} name={t('ruleed.term')} value={t('ruleed.explain')} />
      <PairList multiline label={t('ruleed.decks')} help={t('ruleed.decks_help')} rows={form.decks} onChange={(decks) => patch({ decks })} name={t('ruleed.deck_name')} value={t('ruleed.deck_cards')} />
    </div>,
    advanced: <div className="space-y-5">
      <PairList label={t('ruleed.name_cards')} help={t('ruleed.name_cards_help')} rows={form.nameCards} onChange={(nameCards) => patch({ nameCards })} name={t('ruleed.name_card_name')} value={t('ruleed.name_card_text')} />
      <PairList multiline label={t('ruleed.texts')} help={t('ruleed.texts_help')} rows={form.texts} onChange={(texts) => patch({ texts })} name={t('ruleed.text_key')} value={t('ruleed.text_value')} />
      <Field label={t('ruleed.script')} help={t('ruleed.script_help')}><Textarea rows={8} spellCheck={false} aria-label={t('ruleed.script')} className="font-mono text-sm" placeholder={t('ruleed.script_ph')} value={form.script} onChange={(event) => patch({ script: event.target.value })} /></Field>
    </div>,
    source: <Textarea aria-label={t('ruleed.tab_source')} spellCheck={false} className="min-h-[50dvh] font-mono text-xs" value={source} onChange={(event) => setSource(event.target.value)} />,
  };

  const owners = report?.keyOwners ?? [];
  const testPanel = <aside className="max-h-[42%] shrink-0 space-y-3 overflow-y-auto border-t bg-muted/20 p-4 lg:max-h-none lg:w-80 lg:border-l lg:border-t-0">
    <div className="flex items-center gap-1.5"><FlaskConical className="h-4 w-4 text-primary" /><HelpLabel title={t('ruleed.test_title')} description={<p>{t('ruleed.test_hint')}</p>} labelClassName="text-sm font-medium" /></div>
    <form className="flex gap-1.5" onSubmit={(event) => { event.preventDefault(); void run(command); }}>
      <Input className="h-9 min-w-0 flex-1 font-mono text-sm" placeholder={t('ruleed.test_cmd_ph')} aria-label={t('ruleed.test_cmd_ph')} value={command} onChange={(event) => setCommand(event.target.value)} />
      <Button size="sm" className="h-9 shrink-0" type="submit" disabled={testing || !command.trim()}>{t('ruleed.test_run')}</Button>
    </form>
    <div className="flex flex-wrap gap-1">{sampleCommands(form).map((text) => <Button key={text} type="button" size="sm" variant="outline" disabled={testing} className="h-7 max-w-full px-2 font-mono text-xs" onClick={() => void run(text)}><span className="truncate">{text}</span></Button>)}</div>
    <Input className="h-9 text-sm" placeholder={t('ruleed.test_attrs_ph')} aria-label={t('ruleed.test_attrs_ph')} value={attributes} onChange={(event) => setAttributes(event.target.value)} />
    {result && <div className="space-y-1.5 rounded-md border bg-background p-3 text-sm" aria-live="polite">
      <p className="font-mono text-xs text-muted-foreground">{result.command}</p>
      {result.reply && <p className="whitespace-pre-wrap break-words">{result.reply}</p>}
      {result.status === 'disabled' ? <p className="text-amber-700 dark:text-amber-400">{t('ruleed.test_disabled')}</p>
        : !result.matched ? <p className="text-muted-foreground">{t('ruleed.test_nomatch')}</p> : null}
      {result.error && <p className="break-words text-xs text-destructive">{result.error}</p>}
      {Object.keys(result.changes ?? {}).length > 0 && <p className="text-xs text-muted-foreground">{t('ruleed.test_changes', { list: Object.entries(result.changes).map(([name, value]) => `${name}=${value}`).join(' ') })}</p>}
    </div>}
    <RuleProblems problems={report?.problems ?? []} />
    {owners.map((owner) => <p key={owner.key} className="text-xs text-amber-700 dark:text-amber-400">{t('rules.key_used', { key: owner.key, owner: owner.owner })}</p>)}
  </aside>;

  return <>
    <Dialog open onOpenChange={(value) => { if (!value) void close(); }}>
      <DialogContent layout="editor" className="max-w-6xl gap-0 p-0" onInteractOutside={(event) => event.preventDefault()}>
        {header}
        <Tabs value={tab} onValueChange={(value) => changeTab(value as Tab)} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b bg-muted/20 px-5 py-3"><TabsList>{TABS.map((name) => <TabsTrigger key={name} value={name} disabled={saving}>{t(`ruleed.tab_${name}`)}</TabsTrigger>)}</TabsList></div>
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <TabsContent value={tab} className="mt-0 min-h-0 min-w-0 flex-1 overflow-y-auto p-5 [scrollbar-gutter:stable]">{panels[tab]}</TabsContent>
            {testPanel}
          </div>
        </Tabs>
        <div className="flex shrink-0 justify-end gap-2 border-t bg-background px-5 py-4">
          <Button variant="outline" onClick={() => void close()} disabled={saving}>{t('common.cancel')}</Button>
          <Button onClick={() => void save()} disabled={saving || (!isNew && !dirty)}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('common.save')}</Button>
        </div>
      </DialogContent>
    </Dialog>
    {guard.node}
  </>;
};
