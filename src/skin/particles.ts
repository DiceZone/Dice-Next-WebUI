import type { SkinEffect } from './spec';

type Settings = Extract<SkinEffect, { kind: 'particles' }>;
interface Particle { x: number; y: number; angle: number; depth: number }

/** 画面上最多的粒子数；连线需要两两比较，因此更少。App 的 skin_effects.dart 使用相同的数值。 */
const MOST = 200, MOST_LINKED = 90;
/** 两个粒子的距离小于这个数值时连线。 */
const LINK = 130;
/** 每秒最多约 30 帧。 */
const FRAME = 32;

/** 在画布上播放粒子，返回停止的方法。网页在后台时浏览器会自行暂停。 */
export function startParticles(canvas: HTMLCanvasElement, { style, shape, size, count, speed }: Settings): () => void {
  const context = canvas.getContext('2d'), view = canvas.ownerDocument.defaultView ?? window;
  if (!context) return () => {};
  let width = 0, height = 0, last = 0, frame = 0, drawn = 0;
  const particles: Particle[] = [];

  const resize = () => {
    const ratio = Math.min(view.devicePixelRatio || 1, 1.5);
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const wanted = Math.min(style === 'link' ? MOST_LINKED : MOST, Math.round((width * height * count) / 1e6));
    while (particles.length < wanted) particles.push({ x: Math.random() * width, y: Math.random() * height, angle: Math.random() * Math.PI * 2, depth: 0.4 + Math.random() * 0.6 });
    particles.length = wanted;
  };
  const wrap = (value: number, limit: number) => (value < -size ? limit + size : value > limit + size ? -size : value);
  const move = (particle: Particle, seconds: number) => {
    const step = speed * particle.depth * seconds;
    if (style === 'rise' || style === 'fall') {
      particle.angle += seconds;
      particle.x = wrap(particle.x + Math.sin(particle.angle) * step * 0.4, width);
      particle.y = wrap(particle.y + (style === 'rise' ? -step : step), height);
    } else {
      particle.x = wrap(particle.x + Math.cos(particle.angle) * step, width);
      particle.y = wrap(particle.y + Math.sin(particle.angle) * step, height);
    }
  };
  const draw = () => {
    context.clearRect(0, 0, width, height);
    if (style === 'link') {
      context.lineWidth = 1;
      for (let i = 0; i < particles.length; i++) for (let j = i + 1; j < particles.length; j++) {
        const distance = Math.hypot(particles[i].x - particles[j].x, particles[i].y - particles[j].y);
        if (distance >= LINK) continue;
        context.globalAlpha = (1 - distance / LINK) * 0.5;
        context.beginPath(); context.moveTo(particles[i].x, particles[i].y); context.lineTo(particles[j].x, particles[j].y); context.stroke();
      }
    }
    for (const { x, y, depth } of particles) {
      const side = size * depth;
      // 上浮的粒子在接近顶部时淡出，飘落的在接近底部时淡出。
      const fade = style === 'rise' ? y / height : style === 'fall' ? 1 - y / height : 1;
      context.globalAlpha = depth * Math.min(1, Math.max(0, fade * 2));
      if (shape === 'square') context.fillRect(x - side, y - side, side * 2, side * 2);
      else { context.beginPath(); context.arc(x, y, side, 0, Math.PI * 2); context.fill(); }
    }
  };
  const tick = (now: number) => {
    frame = view.requestAnimationFrame(tick);
    if (now - last < FRAME) return;
    // 颜色写在样式里，明暗模式切换后随之更新。
    if (drawn++ % 30 === 0) context.fillStyle = context.strokeStyle = view.getComputedStyle(canvas).color;
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const particle of particles) move(particle, seconds);
    draw();
  };
  const observer = new ResizeObserver(() => { resize(); drawn = 0; });
  observer.observe(canvas);
  resize();
  frame = view.requestAnimationFrame(tick);
  return () => { view.cancelAnimationFrame(frame); observer.disconnect(); context.clearRect(0, 0, width, height); };
}
