import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, FileText, Rows3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { attributesToText, emptyAttribute, textToAttributes, type AttributeRow } from '@/lib/rule-pack-form';
import { RowList, TextField } from './rule-fields';

/** 属性表：逐项编辑，或整份以文字编辑。 */
export function RuleAttributes({ rows, onChange }: { rows: AttributeRow[]; onChange: (rows: AttributeRow[]) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<AttributeRow[]>([]);   // 文字里没有写出的栏位从这里取回
  const [open, setOpen] = useState<number | null>(null);
  const cell = (row: AttributeRow, key: 'name' | 'group' | 'value' | 'alias', update: (patch: Partial<AttributeRow>) => void) =>
    <Input className="h-9 text-sm" placeholder={t(`ruleed.attr_${key}`)} aria-label={t(`ruleed.attr_${key}`)} value={row[key]} onChange={(event) => update({ [key]: event.target.value })} />;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <HelpLabel title={t('ruleed.tab_attributes')} description={<p className="whitespace-pre-line">{t(text === null ? 'ruleed.attributes_help' : 'ruleed.attributes_text_help')}</p>} labelClassName="text-sm font-medium" />
      <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => { setSnapshot(rows); setText(text === null ? attributesToText(rows) : null); setOpen(null); }}>
        {text === null ? <FileText className="mr-1.5 h-3.5 w-3.5" /> : <Rows3 className="mr-1.5 h-3.5 w-3.5" />}{t(text === null ? 'ruleed.edit_as_text' : 'ruleed.edit_as_list')}</Button>
    </div>
    {text !== null ? <Textarea rows={18} className="font-mono text-sm" spellCheck={false} aria-label={t('ruleed.edit_as_text')} placeholder={t('ruleed.attributes_text_ph')} value={text}
      onChange={(event) => { setText(event.target.value); onChange(textToAttributes(event.target.value, snapshot)); }} />
      : <RowList rows={rows} sortable onChange={(next) => { setOpen(null); onChange(next); }} create={() => emptyAttribute(rows[rows.length - 1]?.group)}>
        {(row, _, index) => {
          const patch = (value: Partial<AttributeRow>) => onChange(rows.map((each, i) => i === index ? { ...each, ...value } : each));
          const more = [row.max, row.create, row.show].filter((value) => value.trim()).length + (row.hidden ? 1 : 0);
          return <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,0.9fr)]">
              {cell(row, 'name', patch)}{cell(row, 'value', patch)}{cell(row, 'alias', patch)}{cell(row, 'group', patch)}</div>
            <button type="button" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <ChevronDown className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${open === index ? 'rotate-180' : ''}`} />{t('ruleed.attr_more')}{more > 0 && `（${more}）`}</button>
            {open === index && <div className="grid gap-2 sm:grid-cols-2">
              <TextField label={t('ruleed.attr_max')} help={t('ruleed.attr_max_help')} value={row.max} onChange={(max) => patch({ max })} mono />
              <TextField label={t('ruleed.attr_create')} help={t('ruleed.attr_create_help')} value={row.create} onChange={(create) => patch({ create })} placeholder="3d6*5" mono />
              <TextField label={t('ruleed.attr_show')} help={t('ruleed.attr_show_help')} value={row.show} onChange={(show) => patch({ show })} placeholder={t('ruleed.attr_show_ph')} mono />
              <label className="flex items-center justify-between gap-3 self-end rounded-md border px-3 py-2 text-sm">{t('ruleed.attr_hidden')}<Switch checked={row.hidden} onCheckedChange={(hidden) => patch({ hidden })} /></label>
            </div>}
          </>;
        }}
      </RowList>}
  </div>;
}
