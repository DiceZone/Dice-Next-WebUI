import { useEffect, useRef } from 'react';
import { useActiveSkin } from '@/skin/active';
import { prefersStill, useStill } from '@/skin/motion';
import type { SkinEffect } from '@/skin/spec';

/** 皮肤的动态背景，铺满所在的容器。编辑器预览时由 [effects] 指定内容。 */
export function SkinBackdrop({ part, effects }: { part: 'page' | 'login'; effects?: readonly SkinEffect[] }) {
  const active = useActiveSkin((state) => state.skin?.effects?.[part]), list = effects ?? active;
  if (!list?.length) return null;
  return <div aria-hidden="true" data-skin-backdrop={part} className={`pointer-events-none absolute inset-0 overflow-hidden${part === 'page' ? ' -z-10' : ''}`}>
    {list.map((effect) => (effect.kind === 'particles' ? <Particles key="particles" effect={effect} /> : <div key={effect.kind} data-effect={effect.kind} />))}
  </div>;
}

function Particles({ effect }: { effect: Extract<SkinEffect, { kind: 'particles' }> }) {
  const canvas = useRef<HTMLCanvasElement>(null), still = useStill((state) => state.still), settings = JSON.stringify(effect);
  useEffect(() => {
    if (still || prefersStill()) return;
    let stop: (() => void) | undefined, gone = false;
    void import('@/skin/particles').then(({ startParticles }) => { if (!gone && canvas.current) stop = startParticles(canvas.current, JSON.parse(settings)); });
    return () => { gone = true; stop?.(); };
  }, [still, settings]);
  return <canvas ref={canvas} className="absolute inset-0 h-full w-full" />;
}
