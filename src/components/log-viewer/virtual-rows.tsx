import * as React from 'react';
import { cn } from '@/lib/utils';

/** 每行高度的树状累计：几万行里改一行的高度、按位置找行，都只要十几步。 */
class Heights {
  private readonly tree: Float64Array;
  constructor(private readonly sizes: Float64Array) {
    this.tree = new Float64Array(sizes.length + 1);
    for (let i = 1; i <= sizes.length; i += 1) {
      this.tree[i] += sizes[i - 1];
      const parent = i + (i & -i);
      if (parent <= sizes.length) this.tree[parent] += this.tree[i];
    }
  }
  get(index: number) { return this.sizes[index]; }
  set(index: number, size: number) {
    const delta = size - this.sizes[index];
    this.sizes[index] = size;
    for (let i = index + 1; i < this.tree.length; i += i & -i) this.tree[i] += delta;
  }
  /** 前 count 行的总高度。 */
  before(count: number) {
    let sum = 0;
    for (let i = count; i > 0; i -= i & -i) sum += this.tree[i];
    return sum;
  }
  /** 位于 offset 处的行。 */
  at(offset: number) {
    let index = 0, rest = offset;
    for (let step = 2 ** Math.floor(Math.log2(Math.max(1, this.sizes.length))); step >= 1; step /= 2) {
      const next = index + step;
      if (next <= this.sizes.length && this.tree[next] <= rest) { index = next; rest -= this.tree[next]; }
    }
    return Math.min(index, Math.max(0, this.sizes.length - 1));
  }
}

export interface VirtualRowsHandle { scrollToEnd: () => void }

interface VirtualRowsProps {
  count: number;
  /** 还没显示过的行的估计高度。 */
  estimate: number;
  rowKey: (index: number) => string | number;
  renderRow: (index: number) => React.ReactNode;
  className?: string;
  label: string;
}

const OVERSCAN = 400;
const STOP_FOLLOWING = ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const;

/** 只渲染看得到的行，行高可以各不相同。 */
export const VirtualRows = React.forwardRef<VirtualRowsHandle, VirtualRowsProps>(
  ({ count, estimate, rowKey, renderRow, className, label }, ref) => {
    const box = React.useRef<HTMLDivElement>(null);
    const measured = React.useRef(new Map<string | number, number>());
    const [view, setView] = React.useState({ top: 0, height: 0, width: 0 });
    const [, redraw] = React.useReducer((value: number) => value + 1, 0);
    // rowKey 每次渲染都是新函数，只在行有变化时重算；行变化时它一定跟着 count 或内容一起换。
    const heights = React.useMemo(() => {
      const sizes = new Float64Array(count);
      for (let index = 0; index < count; index += 1) sizes[index] = measured.current.get(rowKey(index)) ?? estimate;
      return new Heights(sizes);
    }, [count, estimate, rowKey]);

    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node) return;
      const read = () => setView((old) => {
        const next = { top: node.scrollTop, height: node.clientHeight, width: node.clientWidth };
        return old.top === next.top && old.height === next.height && old.width === next.width ? old : next;
      });
      read();
      node.addEventListener('scroll', read, { passive: true });
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
      observer?.observe(node);
      return () => { node.removeEventListener('scroll', read); observer?.disconnect(); };
    }, []);

    const first = count ? heights.at(Math.max(0, view.top - OVERSCAN)) : 0;
    const last = count ? Math.min(count, heights.at(view.top + (view.height || 800) + OVERSCAN) + 1) : 0;

    // 量出实际高度；看不到的上方行变高变矮时，同步移动滚动位置，画面不跳。
    const rows = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
      const node = box.current, list = rows.current;
      if (!node || !list) return;
      const measure = () => {
        const topRow = heights.at(node.scrollTop);
        let shift = 0, changed = false;
        for (const child of list.children) {
          const index = Number((child as HTMLElement).dataset.index);
          const size = child.getBoundingClientRect().height;
          if (index >= count || !size || Math.abs(size - heights.get(index)) < 0.5) continue;
          if (index < topRow) shift += size - heights.get(index);
          heights.set(index, size);
          measured.current.set(rowKey(index), size);
          changed = true;
        }
        if (!changed) return;
        if (shift) node.scrollTop += shift;
        redraw();
      };
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      for (const child of list.children) observer.observe(child);
      return () => observer.disconnect();
    }, [heights, first, last, count, rowKey]);

    React.useImperativeHandle(ref, () => ({
      // 先按估计高度滚过去，量出真实高度后总高度会变，连续几帧不再变化才算到最后一行；用户一动就停。
      scrollToEnd() {
        const node = box.current;
        if (!node) return;
        const deadline = performance.now() + 2000;
        let steady = 0, height = -1, stopped = false;
        const stop = () => {
          stopped = true;
          for (const type of STOP_FOLLOWING) node.removeEventListener(type, stop);
        };
        for (const type of STOP_FOLLOWING) node.addEventListener(type, stop, { passive: true });
        const step = () => {
          if (stopped) return;
          const total = node.scrollHeight;
          node.scrollTop = total;
          steady = total === height ? steady + 1 : 0;
          if (steady >= 8 || performance.now() > deadline) return stop();
          height = total;
          requestAnimationFrame(step);
        };
        step();
      },
    }), []);

    return <div ref={box} role="log" aria-label={label} aria-live="off" tabIndex={0}
      className={cn('overflow-y-auto overscroll-contain [overflow-anchor:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', className)}>
      <div className="relative" style={{ height: heights.before(count) }}>
        <div ref={rows} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${heights.before(first)}px)` }}>
          {Array.from({ length: last - first }, (_, offset) => first + offset)
            .map((index) => <div key={rowKey(index)} data-index={index}>{renderRow(index)}</div>)}
        </div>
      </div>
    </div>;
  },
);
VirtualRows.displayName = 'VirtualRows';
