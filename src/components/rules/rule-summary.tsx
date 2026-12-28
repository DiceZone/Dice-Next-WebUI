import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { RuleProblem, RuleSummary } from '@/lib/rule-api';

export function RuleProblems({ problems }: { problems: RuleProblem[] }) {
  const { t } = useTranslation();
  if (!problems.length) return null;
  return <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
    {problems.map((problem, index) => <li key={index} className="flex gap-1.5"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">{t(`rules.problem_${problem.code}`, { where: problem.where })}</span></li>)}
  </ul>;
}

export function NameList({ label, names, mono }: { label: string; names: string[]; mono?: boolean }) {
  if (!names.length) return null;
  return <div><p className="mb-1 text-xs font-medium text-muted-foreground">{label}（{names.length}）</p>
    <div className="flex flex-wrap gap-1">{names.slice(0, 24).map((name) => <Badge key={name} variant="outline" className={mono ? 'font-mono text-[11px] font-normal' : 'text-[11px] font-normal'}>{name}</Badge>)}
      {names.length > 24 && <span className="text-xs text-muted-foreground">+{names.length - 24}</span>}</div></div>;
}

/** 导入前显示的内容概况。 */
export function RuleSummaryView({ rule, badge }: { rule: RuleSummary; badge?: ReactNode }) {
  const { t } = useTranslation();
  return <div className="space-y-3 rounded-lg border p-3">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{rule.fullName || rule.name}</span>
        {rule.version && <span className="text-xs text-muted-foreground">v{rule.version}</span>}
        {rule.author && <span className="text-xs text-muted-foreground">{t('rules.by', { author: rule.author })}</span>}{badge}</div>
      {rule.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{rule.description}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {rule.keys.map((key) => <Badge key={key} variant="outline" className="font-mono">.set {key}</Badge>)}
        {rule.diceSides > 0 && <span>d{rule.diceSides}</span>}
        <span>· {rule.check ? t('rules.check_custom', { dice: rule.check }) : t('rules.check_coc')}</span>
      </div>
    </div>
    <NameList label={t('rules.levels')} names={rule.levels} />
    <NameList label={t('ruleed.tab_attributes')} names={rule.attributes} />
    <NameList label={t('ruleed.custom')} names={rule.commands.map((name) => '.' + name)} mono />
    <NameList label={t('ruleed.disabled')} names={rule.disabled.map((name) => '.' + name)} mono />
    <NameList label={t('ruleed.decks')} names={rule.decks} />
    {rule.entries + rule.help > 0 && <p className="text-xs text-muted-foreground">{[rule.entries > 0 && t('rules.entry_count', { n: rule.entries }), rule.help > 0 && t('rules.help_count', { n: rule.help })].filter(Boolean).join(' · ')}</p>}
    <RuleProblems problems={rule.problems ?? []} />
  </div>;
}
