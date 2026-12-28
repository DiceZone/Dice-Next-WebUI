import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownExample } from '@/components/reply/markdown-example';
import { MathFormula } from '@/components/reply/math-formula';
import { type ImageKeys, splitImages, withImageKey } from '@/lib/log-render/message';
import { findMath, keepWordSpaces } from '@/lib/log-render/tex';

function LogImage({ url, keys }: { url: string | null; keys: ImageKeys | null }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState('');
  const source = url && withImageKey(url, keys);
  if (!source || source === failed) return <span className="text-muted-foreground">[{t('log_viewer.image')}]</span>;
  return <img src={source} alt={t('log_viewer.image')} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    className="my-1 inline-block max-h-64 max-w-[min(100%,20rem)] rounded-md align-top" onError={() => setFailed(source)} />;
}

/** Markdown 与公式。独占一段的公式单独排版，行内公式交给 Markdown 一起处理。 */
function RichText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  // 不属于公式的 $ 按原样显示，例如「$5 和 $10」。
  const plain = (from: number, to: number) => text.slice(from, to).replace(/(\\.)|\$/g, (match, escaped) => escaped ?? `\\${match}`);
  let last = 0, pending = '';
  const flush = () => {
    if (pending.trim()) parts.push(<MarkdownExample key={parts.length} text={pending.replace(/^\n|\n$/g, '')} enabled />);
    pending = '';
  };
  for (const { tex, display, start, end } of findMath(text)) {
    pending += plain(last, start);
    if (display) {
      flush();
      parts.push(<div key={parts.length} className="overflow-x-auto overflow-y-hidden py-1 [&_[data-math-preview]]:overflow-visible"><MathFormula text={keepWordSpaces(tex)} /></div>);
    } else pending += `$${keepWordSpaces(tex)}$`;
    last = end;
  }
  pending += plain(last, text.length);
  flush();
  return <>{parts}</>;
}

/** 一条整理好的消息；rich 为真时按 Markdown 显示。 */
export function LogText({ text, keys, rich = false }: { text: string; keys: ImageKeys | null; rich?: boolean }) {
  return <>{splitImages(text).map((part, index) => {
    if ('image' in part) return <LogImage key={index} url={part.image} keys={keys} />;
    return rich ? <RichText key={index} text={part.text} /> : <span key={index}>{part.text}</span>;
  })}</>;
}
