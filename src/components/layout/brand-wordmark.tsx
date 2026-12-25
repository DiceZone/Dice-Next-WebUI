import { Fragment, useLayoutEffect, useRef } from 'react';
import type { NavFont } from '@/skin/active';
import { useSkinExtra } from '@/skin/extras';

/** Only draw glyphs supplied by the skin. Missing characters retain the UI font. */
function NavText({ text, font }: { text: string; font?: NavFont }) {
  if (!font) return text;
  return [...(font.upper ? text.toUpperCase() : text)].map((char, index) => {
    const glyph = font.glyphs[char];
    if (!glyph?.[0] || !glyph[1]) return char;
    return <svg key={index} aria-hidden="true" viewBox={`0 0 ${glyph[0]} 1000`} fill="currentColor"
      className="inline-block overflow-visible align-baseline" height="0.72em" width={`${glyph[0] * 0.00072}em`}
      style={{ marginInlineEnd: `${font.spacing ?? 0}em`, transform: font.italic ? 'skewX(-10deg)' : undefined }}>
      <path d={glyph[1]} />
    </svg>;
  });
}

export function BrandIcon({ header = false }: { header?: boolean }) {
  return <span data-skin="brand" className="relative block size-[var(--skin-logo-size,28px)] shrink-0">
    <img data-testid={header ? 'header-logo' : undefined} src="./favicon.svg" alt={header ? 'Dice!Next' : ''} className="size-full" />
    <span aria-hidden="true" className="absolute inset-0 opacity-80"
      style={{ backgroundColor: 'var(--skin-logo-tint)', mask: 'url("./favicon.svg") center / contain no-repeat' }} />
  </span>;
}

export function BrandWordmark() {
  const font = useSkinExtra((extras) => extras.brandFont);
  const ref = useRef<HTMLSpanElement>(null);
  // Keep the full name visible beside the toggle, including after a font loads.
  useLayoutEffect(() => {
    const word = ref.current, slot = word?.parentElement;
    if (!word || !slot) return;
    const fit = () => {
      const ratio = slot.clientWidth / word.offsetWidth;
      word.style.transform = ratio > 0 && ratio < 1 ? `scale(${ratio})` : '';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(slot);
    observer.observe(word);
    return () => observer.disconnect();
  }, []);
  return <span className="block min-w-0 overflow-hidden">
    <span ref={ref} data-skin="brand" className="v2-wordmark w-max origin-left text-[color:var(--skin-bar-text,var(--foreground))]" role="img" aria-label="Dice!Next">
      <NavText text="Dice" font={font} /><span className="text-[color:var(--skin-nav-accent,var(--skin-bar-text,var(--primary-text,var(--primary))))]"><NavText text="!" font={font} /></span><NavText text="Next" font={font} />
    </span>
  </span>;
}

export function Breadcrumb({ items, className = '' }: { items: string[]; className?: string }) {
  const font = useSkinExtra((extras) => extras.breadcrumbFont);
  return <span data-skin="breadcrumb" className={`min-w-0 items-center gap-2 whitespace-nowrap text-xs text-[color:var(--skin-bar-text,var(--muted-foreground))] ${className}`}>
    {items.map((item, index) => <Fragment key={index}>
      {index > 0 && <span aria-hidden="true" className="text-[color:var(--skin-nav-accent,var(--border))]">/</span>}
      <span className="truncate" role={font ? 'img' : undefined} aria-label={font ? item : undefined}><NavText text={item} font={font} /></span>
    </Fragment>)}
  </span>;
}
