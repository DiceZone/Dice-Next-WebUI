import { describe, expect, it } from 'vitest';
import {
  clampDrawerProgress,
  drawerShouldOpen,
  progressFromDrag,
  drawerEase,
  drawerPanelWidth,
  drawerSwipeWidth,
  isDrawerTextTarget,
  markDrawerGesture,
  drawerGestureJustHappened,
} from '../../src/lib/mobile-nav-drawer';

describe('mobile nav drawer', () => {
  it('keeps a fixed panel width and a swipe zone that covers labels', () => {
    expect(drawerPanelWidth(390)).toBe(320);
    expect(drawerPanelWidth(768)).toBe(320);
    expect(drawerPanelWidth(320)).toBe(272);
    expect(drawerSwipeWidth(390)).toBeGreaterThan(80);
    expect(drawerSwipeWidth(390)).toBeLessThanOrEqual(128);
    expect(drawerSwipeWidth(768)).toBe(128);
  });

  it('treats labels as swipeable and leaves buttons alone', () => {
    const label = document.createElement('span');
    label.textContent = '运行概览';
    document.body.append(label);
    const button = document.createElement('button');
    button.textContent = '打开';
    document.body.append(button);
    expect(isDrawerTextTarget(label)).toBe(true);
    expect(isDrawerTextTarget(button)).toBe(false);
    label.remove();
    button.remove();
  });

  it('maps a rightward drag from closed and a leftward drag from open', () => {
    expect(progressFromDrag(0, 320, false)).toBe(0);
    expect(progressFromDrag(160, 320, false)).toBe(0.5);
    expect(progressFromDrag(320, 320, false)).toBe(1);
    expect(progressFromDrag(800, 320, false)).toBe(1);
    expect(progressFromDrag(-40, 320, true)).toBeCloseTo(1 - 40 / 320);
    expect(progressFromDrag(-320, 320, true)).toBe(0);
    expect(clampDrawerProgress(-2)).toBe(0);
    expect(clampDrawerProgress(2)).toBe(1);
  });

  it('snaps open after a short drag or a right flick, and closed on a left flick', () => {
    expect(drawerShouldOpen(56 / 320, 0, 320)).toBe(true);
    expect(drawerShouldOpen(40 / 320, 0, 320)).toBe(false);
    expect(drawerShouldOpen(0.1, 0.4, 320)).toBe(true);
    expect(drawerShouldOpen(0.9, -0.4, 320)).toBe(false);
    expect(drawerEase(0)).toBe(0);
    expect(drawerEase(1)).toBe(1);
    expect(drawerEase(0.5)).toBeGreaterThan(0.5);
  });

  it('suppresses the tap that ends a swipe so the header does not bounce the drawer closed', () => {
    expect(drawerGestureJustHappened()).toBe(false);
    markDrawerGesture();
    expect(drawerGestureJustHappened()).toBe(true);
  });
});
