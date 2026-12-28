import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { saveDownload } from '@/lib/app-bridge';
import { ruleApi } from '@/lib/rule-api';

/** 复制分享码或下载 JSON。 */
export function RuleShareDialog({ title, file, folder, onClose }: { title: string; file: string; folder?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [shared, setShared] = useState<{ code: string; filename: string; content: string } | null>(null);
  useEffect(() => {
    ruleApi<{ code: string; filename: string; content: string }>('GET', `/rules/share?file=${encodeURIComponent(file)}&folder=${encodeURIComponent(folder ?? '')}`)
      .then(setShared).catch((error: Error) => { toast({ title: error.message, variant: 'destructive' }); onClose(); });
    // 打开时读取一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, folder]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(shared!.code); toast({ title: t('common.copy_success') }); }
    catch { toast({ title: t('common.copy_fail'), variant: 'destructive' }); }
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle className="pr-6">{t('rules.share_title', { name: title })}</DialogTitle>
        <DialogDescription>{t('rules.share_desc')}</DialogDescription></DialogHeader>
      <Textarea readOnly rows={6} value={shared?.code ?? t('common.loading')} aria-label={t('rules.share_code')} onFocus={(event) => event.target.select()} className="break-all font-mono text-xs" />
      <DialogFooter className="gap-2">
        <Button variant="outline" disabled={!shared} onClick={() => void saveDownload(new Blob([shared!.content], { type: 'application/json' }), shared!.filename)}><Download className="mr-2 h-4 w-4" />{t('rules.download_file')}</Button>
        <Button disabled={!shared} onClick={() => void copy()}><Copy className="mr-2 h-4 w-4" />{t('rules.copy_code')}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
