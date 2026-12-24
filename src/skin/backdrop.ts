import type { SkinEffect } from './spec';

type Effect<K extends SkinEffect['kind']> = Extract<SkinEffect, { kind: K }>;
type Draw = (context: CanvasRenderingContext2D, width: number, height: number, seconds: number) => void;
interface Particle { x: number; y: number; angle: number; depth: number }

/** 画面上最多的粒子数；连线需要两两比较，因此更少。App 的 skin_effects.dart 使用相同的数值。 */
const MOST = 200, MOST_LINKED = 90;
/** 两个粒子的距离小于这个数值时连线。 */
const LINK = 130;
/** 网点疏密变化的范围。 */
const EXTENT = 560;

/** 在画布上播放动态背景，返回停止的方法。停止特效后网点保持不动，粒子不显示。 */
export function startBackdrop(canvas: HTMLCanvasElement, effect: Effect<'particles' | 'flow'>, still: boolean): () => void {
  if (effect.kind === 'flow') return animate(canvas, 66, still, flow(effect));
  return still ? () => {} : animate(canvas, 32, false, particles(effect));
}

/** 每隔 interval 毫秒重绘一次；still 时只在尺寸或明暗模式改变后重绘。网页在后台时浏览器会自行暂停。 */
function animate(canvas: HTMLCanvasElement, interval: number, still: boolean, draw: Draw): () => void {
  const context = canvas.getContext('2d'), page = canvas.ownerDocument, view = page.defaultView ?? window;
  if (!context) return () => {};
  let width = 0, height = 0, last = 0, frame = 0, drawn = 0;
  const paint = (seconds: number) => {
    // 颜色写在样式里，更换皮肤后随之更新。
    if (drawn++ % 30 === 0) context.fillStyle = context.strokeStyle = view.getComputedStyle(canvas).color;
    context.clearRect(0, 0, width, height);
    draw(context, width, height, seconds);
  };
  const restart = () => { drawn = 0; if (still) paint(0); };
  const resize = () => {
    const ratio = Math.min(view.devicePixelRatio || 1, 1.5);
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    restart();
  };
  const tick = (now: number) => {
    frame = view.requestAnimationFrame(tick);
    if (now - last < interval) return;
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    paint(seconds);
  };
  const size = new ResizeObserver(resize), mode = new MutationObserver(restart);
  size.observe(canvas);
  mode.observe(page.documentElement, { attributes: true, attributeFilter: ['class'] });
  resize();
  if (!still) frame = view.requestAnimationFrame(tick);
  return () => { view.cancelAnimationFrame(frame); size.disconnect(); mode.disconnect(); context.clearRect(0, 0, width, height); };
}

/** 起伏目前的进度。停止、继续特效或更换页面后，网点从原来的样子接着变化。 */
let phase = 0;
/** 网点固定在原位，大小随一片缓慢变化的起伏增减。App 的 skin_effects.dart 使用相同的算法。 */
function flow({ size, seconds }: Effect<'flow'>): Draw {
  const step = (Math.PI * 2) / EXTENT;
  let time = phase;
  return (context, width, height, elapsed) => {
    phase = time += (elapsed / seconds) * Math.PI * 2;
    context.beginPath();
    for (let y = size / 2; y < height; y += size) {
      const v = y * step, bend = 1.1 * Math.sin(v * 0.7 + time * 0.6);
      for (let x = size / 2; x < width; x += size) {
        const a = x * step + bend, b = v + 1.1 * Math.sin(x * step * 0.6 - time * 0.5);
        const rise = (Math.sin(a) + Math.sin(b * 0.9 + 1.3) + Math.sin((a + b) * 0.6 + time * 0.8)) / 3;
        const radius = Math.min(1, (rise + 0.15) / 0.95) * size * 0.3;
        if (radius < 0.45) continue;
        context.moveTo(x + radius, y);
        context.arc(x, y, radius, 0, Math.PI * 2);
      }
    }
    context.fill();
  };
}

function particles({ style, shape, size, count, speed }: Effect<'particles'>): Draw {
  const items: Particle[] = [];
  const wrap = (value: number, limit: number) => (value < -size ? limit + size : value > limit + size ? -size : value);
  const move = (item: Particle, width: number, height: number, seconds: number) => {
    const step = speed * item.depth * seconds;
    if (style === 'rise' || style === 'fall') {
      item.angle += seconds;
      item.x = wrap(item.x + Math.sin(item.angle) * step * 0.4, width);
      item.y = wrap(item.y + (style === 'rise' ? -step : step), height);
    } else {
      item.x = wrap(item.x + Math.cos(item.angle) * step, width);
      item.y = wrap(item.y + Math.sin(item.angle) * step, height);
    }
  };
  return (context, width, height, seconds) => {
    const wanted = Math.min(style === 'link' ? MOST_LINKED : MOST, Math.round((width * height * count) / 1e6));
    while (items.length < wanted) items.push({ x: Math.random() * width, y: Math.random() * height, angle: Math.random() * Math.PI * 2, depth: 0.4 + Math.random() * 0.6 });
    items.length = wanted;
    for (const item of items) move(item, width, height, seconds);
    if (style === 'link') {
      context.lineWidth = 1;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const distance = Math.hypot(items[i].x - items[j].x, items[i].y - items[j].y);
        if (distance >= LINK) continue;
        context.globalAlpha = (1 - distance / LINK) * 0.5;
        context.beginPath(); context.moveTo(items[i].x, items[i].y); context.lineTo(items[j].x, items[j].y); context.stroke();
      }
    }
    for (const { x, y, depth } of items) {
      const side = size * depth;
      // 上浮的粒子在接近顶部时淡出，飘落的在接近底部时淡出。
      const fade = style === 'rise' ? y / height : style === 'fall' ? 1 - y / height : 1;
      context.globalAlpha = depth * Math.min(1, Math.max(0, fade * 2));
      if (shape === 'square') context.fillRect(x - side, y - side, side * 2, side * 2);
      else { context.beginPath(); context.arc(x, y, side, 0, Math.PI * 2); context.fill(); }
    }
  };
}
