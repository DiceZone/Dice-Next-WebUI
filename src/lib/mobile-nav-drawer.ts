/** Left-edge drawer math shared by the hook and unit tests. */

/** Finger can start a swipe this far from the left, including over text. */
export const DRAWER_SWIPE_MAX_PX = 128;
export const DRAWER_WIDTH_PX = 320;
export const DRAWER_PEEK_PX = 48;
/** Short drag (px along the panel) that already counts as open/close. */
export const DRAWER_SNAP_PX = 56;
export const DRAWER_FLICK = 0.22;
export const DRAWER_MS = 240;
/** Ignore the gesture until movement is clearly horizontal. */
export const DRAWER_LOCK_PX = 8;
export const DRAWER_MAX_DIM = 0.5;
export const DRAWER_MAX_SCALE = 0.03;

export function clampDrawerProgress(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function drawerPanelWidth(viewportWidth: number): number {
  return Math.min(DRAWER_WIDTH_PX, Math.max(0, viewportWidth - DRAWER_PEEK_PX));
}

/** Left zone that can start an open-swipe, including over labels and cards. */
export function drawerSwipeWidth(viewportWidth: number): number {
  return Math.min(DRAWER_SWIPE_MAX_PX, Math.max(88, Math.round(viewportWidth * 0.32)));
}

/** `dx` is finger movement to the right. Closed starts at 0; open starts at 1. */
export function progressFromDrag(dx: number, width: number, fromOpen: boolean): number {
  const span = Math.max(1, width);
  return clampDrawerProgress(fromOpen ? 1 + dx / span : dx / span);
}

/** Positive velocity is a rightward flick (open). Units: CSS pixels per millisecond. */
export function drawerShouldOpen(progress: number, velocityPxPerMs: number, width = DRAWER_WIDTH_PX): boolean {
  if (velocityPxPerMs > DRAWER_FLICK) return true;
  if (velocityPxPerMs < -DRAWER_FLICK) return false;
  return progress >= DRAWER_SNAP_PX / Math.max(1, width);
}

export function drawerEase(t: number): number {
  const x = clampDrawerProgress(t);
  return 1 - (1 - x) * (1 - x) * (1 - x);
}

let gestureUntil = 0;
export function markDrawerGesture(): void {
  gestureUntil = Date.now() + 450;
}
export function drawerGestureJustHappened(): boolean {
  return Date.now() < gestureUntil;
}

export function isDrawerTextTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !target.closest(
    'a, button, input, textarea, select, [role="button"], [contenteditable="true"]',
  );
}
