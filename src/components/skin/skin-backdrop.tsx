import { useEffect, useRef } from 'react';
import { useActiveSkin } from '@/skin/active';
import { prefersStill, useStill } from '@/skin/motion';
import type { SkinEffect } from '@/skin/spec';

/** 皮肤的动态背景，铺满所在的容器。编辑器预览时由 [effects] 指定内容。 */
export function SkinBackdrop({ part, effects }: { part: 'page' | 'login'; effects?: readonly SkinEffect[] }) {
  const active = useActiveSkin((state) => state.skin?.effects?.[part]), list = effects ?? active;
  if (!list?.length) return null;
  return <div aria-hidden="true" data-skin-backdrop={part} className={`pointer-events-none absolute inset-0 overflow-hidden${part === 'page' ? ' -z-10' : ''}`}>
    {list.map((effect) => (effect.kind === 'drift' || effect.kind === 'marquee' ? <div key={effect.kind} data-effect={effect.kind} /> : <Painted key={effect.kind} effect={effect} />))}
  </div>;
}

function Painted({ effect }: { effect: Extract<SkinEffect, { kind: 'particles' | 'figure' }> }) {
  const canvas = useRef<HTMLCanvasElement>(null), still = useStill((state) => state.still), settings = JSON.stringify(effect);
  useEffect(() => {
    let stop: (() => void) | undefined, gone = false;
    void import('@/skin/backdrop').then(({ startBackdrop }) => { if (!gone && canvas.current) stop = startBackdrop(canvas.current, JSON.parse(settings), still || prefersStill()); });
    return () => { gone = true; stop?.(); };
  }, [still, settings]);
  return <canvas ref={canvas} data-effect={effect.kind} className="absolute inset-0 h-full w-full" />;
}
