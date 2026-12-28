import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { KV } from '@/lib/rule-pack-form';
import type { Variable } from '@/lib/variable-description';

/** 每行「变量名|说明」。 */
export const describedTokens = (source: string): Variable[] => source.split('\n').map((line) => { const [name, description] = line.split('|'); return { token: `{${name}}`, description }; });

export function Field({ label, help, children, className }: { label: string; help?: string; children: ReactNode; className?: string }) {
  return <div className={`min-w-0 space-y-1 ${className ?? ''}`}>
    {help ? <HelpLabel title={label} description={<p className="whitespace-pre-line">{help}</p>} labelClassName="text-xs font-medium" /> : <div className="flex min-h-5 items-center"><Label className="text-xs font-medium">{label}</Label></div>}
    {children}
  </div>;
}
export function TextField({ label, help, value, onChange, placeholder, mono, className }: {
  label: string; help?: string; value: string; onChange: (value: string) => void; placeholder?: string; mono?: boolean; className?: string;
}) {
  return <Field label={label} help={help} className={className}><Input aria-label={label} className={`h-9 text-sm ${mono ? 'font-mono' : ''}`} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></Field>;
}

const replace = <T,>(rows: T[], index: number, patch: Partial<T>) => rows.map((row, i) => i === index ? { ...row, ...patch } : row);
const swap = <T,>(rows: T[], a: number, b: number) => { const next = [...rows]; [next[a], next[b]] = [next[b], next[a]]; return next; };

/** 一组可以增删、排序的项目。 */
export function RowList<T>({ rows, onChange, create, addLabel, sortable, children }: {
  rows: T[]; onChange: (rows: T[]) => void; create: () => T; addLabel?: string; sortable?: boolean;
  children: (row: T, update: (patch: Partial<T>) => void, index: number) => ReactNode;
}) {
  const { t } = useTranslation();
  return <div className="space-y-2">
    {rows.map((row, index) => <div key={index} className="flex items-start gap-1 rounded-md border p-2">
      <div className="min-w-0 flex-1 space-y-2">{children(row, (patch) => onChange(replace(rows, index, patch)), index)}</div>
      <div className="flex shrink-0 flex-col">
        {sortable && <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={index === 0} aria-label={t('common.move_up')} title={t('common.move_up')} onClick={() => onChange(swap(rows, index, index - 1))}><ArrowUp className="h-3.5 w-3.5" /></Button>}
        {sortable && <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={index === rows.length - 1} aria-label={t('common.move_down')} title={t('common.move_down')} onClick={() => onChange(swap(rows, index, index + 1))}><ArrowDown className="h-3.5 w-3.5" /></Button>}
        <Button type="button" size="icon" variant="ghost" className="h-7 w-7 text-destructive" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => onChange(rows.filter((_, i) => i !== index))}><Trash2 className="h-3.5 w-3.5" /></Button>
      </div>
    </div>)}
    <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => onChange([...rows, create()])}><Plus className="mr-1 h-3.5 w-3.5" />{addLabel ?? t('common.add')}</Button>
  </div>;
}

/** 名称与内容成对的列表。 */
export function PairList({ label, help, rows, onChange, name, value, multiline }: {
  label: string; help?: string; rows: KV[]; onChange: (rows: KV[]) => void; name: string; value: string; multiline?: boolean;
}) {
  return <Field label={label} help={help}><RowList rows={rows} onChange={onChange} create={() => ({ k: '', v: '' })}>
    {(row, update) => <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <Input className="h-9 text-sm" placeholder={name} aria-label={name} value={row.k} onChange={(event) => update({ k: event.target.value })} />
      {multiline ? <Textarea rows={3} className="min-h-9 text-sm" placeholder={value} aria-label={value} value={row.v} onChange={(event) => update({ v: event.target.value })} />
        : <Input className="h-9 text-sm" placeholder={value} aria-label={value} value={row.v} onChange={(event) => update({ v: event.target.value })} />}
    </div>}
  </RowList></Field>;
}
