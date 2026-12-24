import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { useButtonWords } from '@/skin/button-words';
import { useSkinExtra } from '@/skin/extras';
import { useDraw } from '@/skin/use-draw';

const CARD = 'relative w-full max-w-sm rounded-xl border bg-card/95 p-8 shadow-lg backdrop-blur-sm';

/** 卡片里的主按钮。 */
export function LoginButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} data-skin="button.primary" style={useButtonWords(true, props.children)}
    className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50" />;
}

/**
 * 登录、设置密码等页面的卡片。皮肤为卡片设置了外框时，标题移到图案右侧，外框的样式见 compile.ts 的 frameRules。
 * [heading] 是有外框时的大标题；没有填写时用 [subtitle]。没有 [onSubmit] 时不是表单。
 */
export function LoginCard({ heading, subtitle, onSubmit, testId, children }: {
  heading?: string; subtitle: string; onSubmit?: (event: FormEvent) => void; testId?: string; children: ReactNode;
}) {
  const frame = useSkinExtra((extras) => extras.frame), draw = useDraw(!!frame?.text);
  const Card = onSubmit ? 'form' : 'div', stamp = frame?.text && draw ? draw.stamp(frame.text, frame.face) : null;
  const card = <Card onSubmit={onSubmit} data-testid={testId} data-skin="login.card" className={CARD}>
    {frame ? <>
      <span data-login-art aria-hidden="true" />
      <div data-login-title><h1 className="tracking-tight">{heading ?? subtitle}</h1><p className="mt-1 text-sm font-medium text-muted-foreground">{heading ? subtitle : 'Dice!Next'}</p></div>
      <div data-login-body>{children}</div>
    </> : <>
      <div className="mb-7 text-center">
        <img src="./favicon.svg" alt="Dice!Next" className="mx-auto mb-4 h-16 w-16" />
        <h1 className="text-2xl font-bold tracking-tight">Dice!Next</h1>
        <p className="mt-0.5 text-sm font-medium text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </>}
  </Card>;
  if (!frame) return card;
  return <div data-login-frame>
    <div data-login-cap="top" aria-hidden="true"><i /><i />{stamp && <svg className="overflow-visible" viewBox={`0 0 ${stamp.width} 100`}><path d={stamp.path} /></svg>}</div>
    {card}
    <div data-login-cap="bottom" aria-hidden="true" />
  </div>;
}
