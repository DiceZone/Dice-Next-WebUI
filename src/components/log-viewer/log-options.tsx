import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { HelpLabel } from '@/components/ui/help-label';
import { Switch } from '@/components/ui/switch';
import { DEFAULT_OPTIONS, type RenderOptions } from '@/lib/log-render/message';

const KEY = 'dn-log-options';
const NAMES = Object.keys(DEFAULT_OPTIONS) as (keyof RenderOptions)[];

function load(): RenderOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(NAMES.map((name) => [name, typeof saved?.[name] === 'boolean' ? saved[name] : DEFAULT_OPTIONS[name]])) as unknown as RenderOptions;
  } catch {
    return DEFAULT_OPTIONS;
  }
}

/** 显示选项，保存在当前浏览器。 */
export function useRenderOptions() {
  const [options, setOptions] = useState(load);
  const change = (name: keyof RenderOptions, on: boolean) => {
    const next = { ...options, [name]: on };
    setOptions(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* 存不下时，这次打开期间仍然有效。 */ }
  };
  return [options, change] as const;
}

/** 显示选项弹窗；更改立即生效。 */
export function LogOptions({ options, onChange, open, onOpenChange }: {
  options: RenderOptions; onChange: (name: keyof RenderOptions, on: boolean) => void; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-md">
    <DialogHeader>
      <DialogTitle>{t('log_viewer.options')}</DialogTitle>
      <DialogDescription>{t('log_viewer.options_help')}</DialogDescription>
    </DialogHeader>
    {NAMES.map((name) => <div key={name} className="flex items-center justify-between gap-3">
      <HelpLabel title={t(`log_viewer.opt_${name}`)} description={t(`log_viewer.opt_${name}_help`)} htmlFor={`${id}-${name}`} labelClassName="font-normal" />
      <Switch id={`${id}-${name}`} checked={options[name]} onCheckedChange={(on) => onChange(name, on)} />
    </div>)}
  </DialogContent></Dialog>;
}
