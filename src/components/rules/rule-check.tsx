import { useTranslation } from 'react-i18next';
import { VariableTextarea } from '@/components/reply/variable-picker';
import { HelpLabel } from '@/components/ui/help-label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { emptyLevel, GRADES, type CheckForm } from '@/lib/rule-pack-form';
import { describedTokens, Field, RowList, TextField } from './rule-fields';

export function RuleCheck({ check, onChange }: { check: CheckForm; onChange: (check: CheckForm) => void }) {
  const { t } = useTranslation();
  const set = (patch: Partial<CheckForm>) => onChange({ ...check, ...patch });
  const variables = describedTokens(t('ruleed.check_variables'));
  const field = (key: 'dice' | 'total' | 'dc' | 'bonus' | 'penalty', placeholder: string) =>
    <TextField key={key} mono label={t(`ruleed.check_${key}`)} help={t(`ruleed.check_${key}_help`)} value={check[key]} placeholder={placeholder} onChange={(value) => set({ [key]: value })} />;
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
      <HelpLabel title={t('ruleed.check_custom')} description={<p>{t('ruleed.check_custom_help')}</p>} labelClassName="text-sm font-medium" />
      <Switch checked={check.custom} aria-label={t('ruleed.check_custom')} onCheckedChange={(custom) => set({ custom, levels: custom && !check.levels.length ? [{ ...emptyLevel(), when: t('ruleed.level_when_ph') }, { ...emptyLevel(), grade: 'failure' }] : check.levels })} />
    </div>
    {check.custom && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {field('dice', '1d100')}{field('total', t('ruleed.check_total_ph'))}{field('dc', '')}{field('bonus', '2d20kh1')}{field('penalty', '2d20kl1')}
        <TextField label={t('ruleed.check_commands')} help={t('ruleed.check_commands_help')} value={check.commands} onChange={(commands) => set({ commands })} />
      </div>
      <Field label={t('ruleed.levels')} help={t('ruleed.levels_help')}>
        <RowList rows={check.levels} sortable onChange={(levels) => set({ levels })} create={emptyLevel}>
          {(row, update, index) => <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_9rem]">
              <Input className="h-9 text-sm" placeholder={t('ruleed.level_name')} aria-label={t('ruleed.level_name')} value={row.name} onChange={(event) => update({ name: event.target.value })} />
              <Input className="order-last col-span-2 h-9 font-mono text-sm lg:order-none lg:col-span-1" placeholder={t(index === check.levels.length - 1 ? 'ruleed.level_else' : 'ruleed.level_when_ph')} aria-label={t('ruleed.level_when')} value={row.when} onChange={(event) => update({ when: event.target.value })} />
              <Select value={row.grade || 'success'} onValueChange={(grade) => update({ grade })}><SelectTrigger className="h-9" aria-label={t('ruleed.level_grade')}><SelectValue /></SelectTrigger>
                <SelectContent>{GRADES.map((grade) => <SelectItem key={grade} value={grade}>{t(`ruleed.grade_${grade}`)}</SelectItem>)}</SelectContent></Select>
            </div>
            <Input className="h-9 text-sm" placeholder={t('ruleed.level_text')} aria-label={t('ruleed.level_text')} value={row.text} onChange={(event) => update({ text: event.target.value })} />
          </>}
        </RowList>
      </Field>
      <Field label={t('ruleed.check_reply')} help={t('ruleed.check_reply_help')}>
        <VariableTextarea rows={3} aria-label={t('ruleed.check_reply')} options={variables} placeholder={t('ruleed.check_reply_ph')} value={check.reply} onValueChange={(reply) => set({ reply })} className="text-sm" />
      </Field>
    </>}
  </div>;
}
