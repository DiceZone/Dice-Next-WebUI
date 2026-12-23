import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, SwatchBook } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FeatureHelp } from '@/components/ui/feature-help';
import { lockedMode, useActiveSkin } from '@/skin/active';
import { DEFAULT_COLORS, type Skin, type SkinMode } from '@/skin/spec';

type Builtin = typeof import('@/skin/builtin');

/** 皮肤配色与外框的缩略图。始终使用皮肤自己的颜色，不受当前皮肤影响。 */
function SkinThumbnail({ skin, mode, className }: { skin: Skin | null; mode: SkinMode; className: string }) {
  const colors = skin?.colors[mode] ?? { ...DEFAULT_COLORS[mode], primaryText: DEFAULT_COLORS[mode].primary };
  const cut = skin?.parts.card?.[mode].normal.shape?.style === 'cut';
  const corner = cut ? { clipPath: 'polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,0 100%)' }
    : { borderRadius: Math.min(6, skin?.parts.card?.[mode].normal.shape?.corners[0] ?? 6) };
  const line = (color: string, width: string) => <span className="block h-1" style={{ background: color, width }} />;
  return <span aria-hidden="true" className={`h-16 w-full ${className}`} style={{ background: colors.background }}>
    <span className="flex w-1/4 flex-col gap-1.5 p-2" style={{ background: colors.sidebar }}>
      {line(colors.primary, '100%')}{line(colors.border, '100%')}{line(colors.border, '70%')}
    </span>
    <span className="flex min-w-0 flex-1 p-2">
      <span className="flex w-full flex-col justify-between p-2" style={{ background: colors.card, ...corner }}>
        {line(colors.foreground, '55%')}
        <span className="flex items-end justify-between">{line(colors.mutedForeground, '35%')}<span className="block h-2.5 w-7" style={{ background: colors.primary }} /></span>
      </span>
    </span>
  </span>;
}

export function SkinSettingsCard() {
  const { t, i18n } = useTranslation();
  const { skin: active, set } = useActiveSkin();
  const [builtin, setBuiltin] = useState<Builtin | null>(null);
  useEffect(() => { void import('@/skin/builtin').then(setBuiltin); }, []);
  const text = (value: Record<string, string>) => value[i18n.resolvedLanguage || i18n.language] ?? value['zh-Hans'] ?? Object.values(value)[0] ?? '';
  const choices: { id: string; skin: Skin | null; name: string; description: string }[] = [
    { id: '', skin: null, name: t('common.default'), description: t('skin.default_desc') },
    ...(builtin?.builtinSkins ?? []).map((skin) => ({ id: skin.id, skin, name: text(skin.name), description: text(skin.description) })),
  ];
  const locked = lockedMode(active);

  return <Card data-setting-anchor="webui-skin">
    <CardHeader>
      <CardTitle className="text-base flex items-center gap-2"><SwatchBook className="h-4 w-4" />{t('skin.title')}
        <FeatureHelp title={t('skin.title')} description={<><p>{t('skin.help')}</p><p>{t('skin.recover')}</p></>} />
      </CardTitle>
      <CardDescription>{t('skin.desc')}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <div role="radiogroup" aria-label={t('skin.title')} className="grid gap-3 sm:grid-cols-2">
        {choices.map(({ id, skin, name, description }) => {
          const selected = (active?.id ?? '') === id;
          return <button key={id} type="button" role="radio" aria-checked={selected}
            className={`min-w-0 overflow-hidden rounded-lg border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'border-primary ring-1 ring-primary' : 'hover:border-muted-foreground/50'}`}
            onClick={() => set(id ? builtin?.compileBuiltin(id) ?? null : null)}>
            <SkinThumbnail skin={skin} mode={skin?.modes[0] ?? 'light'} className="flex dark:hidden" />
            <SkinThumbnail skin={skin} mode={skin?.modes[skin.modes.length - 1] ?? 'dark'} className="hidden dark:flex" />
            <span className="block border-t p-3">
              <span className="flex items-center justify-between gap-2 text-sm font-medium"><span className="truncate">{name}</span>
                {selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />}</span>
              <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{description}</span>
            </span>
          </button>;
        })}
      </div>
      {locked && <p className="text-xs text-muted-foreground">{t(`skin.only_${locked}`)}</p>}
    </CardContent>
  </Card>;
}
