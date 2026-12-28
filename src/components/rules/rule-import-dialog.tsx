import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FeatureHelp } from '@/components/ui/feature-help';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { ruleApi, type RuleInspection } from '@/lib/rule-api';
import { NameList, RuleProblems, RuleSummaryView } from './rule-summary';

const readDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/** 选择文件或粘贴内容 → 查看内容 → 确认导入。 */
export function RuleImportDialog({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [found, setFound] = useState<RuleInspection | null>(null);
  const [upload, setUpload] = useState('');   // 规则包 ZIP 的内容

  const inspect = async (request: { text?: string; data?: string; filename?: string }) => {
    setBusy(true);
    try {
      const result = await ruleApi<RuleInspection>('POST', '/rules/inspect', request);
      setUpload(result.data ?? request.data ?? '');
      setFound(result);
    } catch (error) { toast({ title: (error as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  const pick = async (file: File | undefined) => {
    if (file) await inspect({ data: await readDataUrl(file), filename: file.name });
    if (fileRef.current) fileRef.current.value = '';
  };
  const confirm = async () => {
    if (!found) return;
    setBusy(true);
    try {
      if (found.kind === 'rule') await ruleApi('POST', '/rules/upload', { filename: found.file, content: found.content, overwrite: true });
      else await ruleApi('POST', '/rulepacks/upload', { filename: found.filename || 'pack.zip', content: upload, overwrite: true });
      const key = found.rule?.keys[0] ?? found.bundle?.keys[0];
      toast({ title: t('rules.import_done', { name: found.rule?.fullName ?? found.bundle?.name }), description: key ? t('rules.import_done_key', { command: `.set ${key}` }) : undefined });
      onImported();
    } catch (error) { toast({ title: (error as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };

  const bundle = found?.bundle;
  // 规则包的切换关键字不能与其他规则重复；单个规则可以，由先登记的一方使用。
  const blocked = found?.kind === 'bundle' && found.keyOwners.length > 0;
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent layout={found ? 'editor' : 'content'} className="max-w-2xl">
      <DialogHeader><DialogTitle className="flex items-center gap-1.5 pr-6">{t('rules.import')}
        <FeatureHelp title={t('rules.import')} description={<p className="whitespace-pre-line">{t('rules.import_help')}</p>} /></DialogTitle>
        <DialogDescription className="sr-only">{t('rules.import_help')}</DialogDescription></DialogHeader>
      {!found ? <div className="space-y-3">
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); void pick(event.dataTransfer.files[0]); }}
          className={`flex w-full flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${dragging ? 'border-primary bg-primary/5' : ''}`}>
          <Upload className="h-6 w-6 text-muted-foreground" /><span className="font-medium">{t('rules.import_file')}</span>
          <span className="text-xs text-muted-foreground">JSON · YAML · ZIP · SEALPACK</span>
        </button>
        <input ref={fileRef} type="file" accept=".json,.yaml,.yml,.zip,.sealpack,.txt" className="hidden" onChange={(event) => void pick(event.target.files?.[0])} />
        <Textarea rows={5} disabled={busy} value={text} onChange={(event) => setText(event.target.value)} placeholder={t('rules.import_paste')} aria-label={t('rules.import_paste')} spellCheck={false} className="font-mono text-xs" />
        <DialogFooter><Button variant="outline" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button onClick={() => void inspect({ text })} disabled={busy || !text.trim()}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('rules.import_next')}</Button></DialogFooter>
      </div> : <>
        <DialogBody className="space-y-3">
          {found.exists && <p className="rounded-md bg-muted px-3 py-2 text-sm">{t(found.builtin ? 'rules.import_builtin' : 'rules.import_replace', { version: found.currentVersion || '-' })}</p>}
          {found.converted && <p className="rounded-md bg-muted px-3 py-2 text-sm">{t('rules.import_converted')}</p>}
          {found.keyOwners.map((owner) => <p key={owner.key} className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">{t(blocked ? 'rules.key_blocked' : 'rules.key_used', { key: owner.key, owner: owner.owner })}</p>)}
          {found.rule && <><RuleSummaryView rule={found.rule} /><RuleProblems problems={found.problems ?? []} /></>}
          {bundle && <>
            <div><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{bundle.name}</span>
              {bundle.version && <span className="text-xs text-muted-foreground">v{bundle.version}</span>}
              {bundle.author && <span className="text-xs text-muted-foreground">{t('rules.by', { author: bundle.author })}</span>}
              {bundle.keys.map((key) => <Badge key={key} variant="outline" className="font-mono">.set {key}</Badge>)}</div>
              {bundle.description && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{bundle.description}</p>}</div>
            {(bundle.js.length > 0 || bundle.lua.length > 0) && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">{t('rules.import_plugins')}</p>}
            <NameList label="JavaScript" names={bundle.js} mono /><NameList label="Lua" names={bundle.lua} mono />
            <NameList label={t('ruleed.decks')} names={bundle.decks} mono /><NameList label={t('rules.bundle_cards')} names={bundle.cards} mono /><NameList label={t('rules.bundle_helpdocs')} names={bundle.help} mono />
            {bundle.rules.map((rule) => <RuleSummaryView key={rule.file} rule={rule} />)}
          </>}
        </DialogBody>
        <DialogFooter className="border-t pt-4"><Button variant="outline" onClick={() => setFound(null)} disabled={busy}>{t('common.back')}</Button>
          <Button onClick={() => void confirm()} disabled={busy || blocked}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t(found.exists ? 'common.replace' : 'common.import')}</Button></DialogFooter>
      </>}
    </DialogContent>
  </Dialog>;
}
