import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DRAWER_LOCK_PX, DRAWER_MAX_DIM, DRAWER_MS, clampDrawerProgress,
  drawerPanelWidth, drawerShouldOpen, drawerSwipeWidth,
  markDrawerGesture, progressFromDrag,
} from '@/lib/mobile-nav-drawer';

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  startT: number;
  lastX: number;
  lastT: number;
  fromOpen: boolean;
  locked: boolean;
  width: number;
};

const SETTLE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function otherDialogOpen(): boolean {
  return !!document.querySelector('[role="dialog"]:not(.v2-mobile-menu)');
}

function shellEl(): HTMLElement | null {
  const node = document.querySelector('.v2-shell');
  return node instanceof HTMLElement ? node : null;
}

function writeDragFrame(progress: number, panel: HTMLElement | null, overlay: HTMLElement | null) {
  const next = clampDrawerProgress(progress);
  if (panel) panel.style.transform = `translate3d(${(next - 1) * 100}%, 0, 0)`;
  if (overlay) overlay.style.opacity = String(next * DRAWER_MAX_DIM);
}

/**
 * Interactive left-edge drawer. Click open/close uses CSS transitions (compositor).
 * Finger drag writes the panel and dim overlay only — it does not scale the page.
 * Vertical scrolling on the page is left to the browser until the gesture locks horizontal.
 */
export function useMobileNavDrawer(open: boolean, onOpenChange: (open: boolean) => void, enabled: boolean) {
  const [mounted, setMounted] = useState(open);
  const progressRef = useRef(open ? 1 : 0);
  const openRef = useRef(open);
  const draggingRef = useRef(false);
  const enabledRef = useRef(enabled);
  const onOpenChangeRef = useRef(onOpenChange);
  const dragRef = useRef<Drag | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const pendingProgressRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLElement | null>(null);

  openRef.current = open;
  enabledRef.current = enabled;
  onOpenChangeRef.current = onOpenChange;

  const stopMoveRaf = () => {
    if (moveRafRef.current != null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    pendingProgressRef.current = null;
  };

  const paintDrag = useCallback((value: number) => {
    const next = clampDrawerProgress(value);
    progressRef.current = next;
    writeDragFrame(next, panelRef.current, overlayRef.current);
  }, []);

  const assignPanelRef = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    if (node) writeDragFrame(progressRef.current, node, overlayRef.current);
  }, []);

  const assignOverlayRef = useCallback((node: HTMLDivElement | null) => {
    overlayRef.current = node;
    if (node) writeDragFrame(progressRef.current, panelRef.current, node);
  }, []);

  const settleTo = useCallback((target: number, then?: () => void) => {
    if (settleTimerRef.current != null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    const next = clampDrawerProgress(target);
    progressRef.current = next;
    const panel = panelRef.current;
    const overlay = overlayRef.current;
    const shell = shellRef.current ?? shellEl();
    const motion = !reducedMotion();
    const ms = `${DRAWER_MS}ms`;
    if (panel) {
      panel.style.transition = motion ? `transform ${ms} ${SETTLE_EASE}` : 'none';
      panel.style.transform = `translate3d(${(next - 1) * 100}%, 0, 0)`;
    }
    if (overlay) {
      overlay.style.transition = motion ? `opacity ${ms} ${SETTLE_EASE}` : 'none';
      overlay.style.opacity = String(next * DRAWER_MAX_DIM);
    }
    if (shell) {
      if (next >= 1) shell.setAttribute('data-drawer-open', '');
      else shell.removeAttribute('data-drawer-open');
    }
    if (!motion) {
      then?.();
      return;
    }
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      then?.();
    }, DRAWER_MS);
  }, []);

  const finish = useCallback((shouldOpen: boolean) => {
    draggingRef.current = false;
    (shellRef.current ?? shellEl())?.removeAttribute('data-drawer-dragging');
    if (shouldOpen) {
      setMounted(true);
      settleTo(1);
      if (!openRef.current) onOpenChangeRef.current(true);
    } else {
      settleTo(0, () => {
        if (!openRef.current) setMounted(false);
      });
      if (openRef.current) onOpenChangeRef.current(false);
    }
  }, [settleTo]);

  useEffect(() => {
    shellRef.current = shellEl();
  }, []);

  useEffect(() => {
    if (!enabled) {
      stopMoveRaf();
      if (settleTimerRef.current != null) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      progressRef.current = 0;
      setMounted(false);
      draggingRef.current = false;
      shellEl()?.removeAttribute('data-drawer-open');
      return;
    }
    if (draggingRef.current) return;
    if (open) setMounted(true);
    else if (mounted) settleTo(0, () => { if (!openRef.current) setMounted(false); });
  }, [open, enabled, mounted, settleTo]);

  useEffect(() => {
    if (!enabled || !mounted || !open || draggingRef.current) return;
    const id = requestAnimationFrame(() => settleTo(1));
    return () => cancelAnimationFrame(id);
  }, [enabled, mounted, open, settleTo]);

  useEffect(() => () => {
    stopMoveRaf();
    if (settleTimerRef.current != null) clearTimeout(settleTimerRef.current);
    const shell = shellEl();
    if (shell) {
      shell.style.removeProperty('--drawer-progress');
      shell.removeAttribute('data-drawer-dragging');
      shell.removeAttribute('data-drawer-open');
    }
    document.documentElement.classList.remove('v2-drawer-swiping');
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const onDown = (event: PointerEvent) => {
      if (!enabledRef.current || event.isPrimary === false) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (otherDialogOpen()) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;

      const fromOpen = openRef.current || progressRef.current > 0.02;
      const inPanel = !!target.closest('.v2-mobile-menu');
      const swipeW = drawerSwipeWidth(window.innerWidth);
      if (!fromOpen && event.clientX > swipeW) return;
      if (fromOpen && !inPanel && !target.closest('.v2-mobile-overlay')) return;

      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startT: event.timeStamp,
        lastX: event.clientX,
        lastT: event.timeStamp,
        fromOpen,
        locked: false,
        width: drawerPanelWidth(window.innerWidth),
      };
    };

    const flushMove = () => {
      moveRafRef.current = null;
      const next = pendingProgressRef.current;
      pendingProgressRef.current = null;
      if (next != null) paintDrag(next);
    };

    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      const absX = Math.abs(dx);
      const absY = Math.abs(event.clientY - drag.startY);
      if (!drag.locked) {
        if (absX < DRAWER_LOCK_PX && absY < DRAWER_LOCK_PX) return;
        if (absY > 20 && absY > absX * 1.4) {
          dragRef.current = null;
          return;
        }
        if (absX < DRAWER_LOCK_PX) return;
        if (!drag.fromOpen && dx < 0) {
          dragRef.current = null;
          return;
        }
        drag.locked = true;
        document.documentElement.classList.add('v2-drawer-swiping');
        suppressClickRef.current = true;
        markDrawerGesture();
        draggingRef.current = true;
        setMounted(true);
        const shell = shellRef.current ?? shellEl();
        shell?.setAttribute('data-drawer-dragging', '');
        if (settleTimerRef.current != null) {
          clearTimeout(settleTimerRef.current);
          settleTimerRef.current = null;
        }
        const panel = panelRef.current;
        const overlay = overlayRef.current;
        if (panel) panel.style.transition = 'none';
        if (overlay) overlay.style.transition = 'none';
        try { (event.target as Element | null)?.setPointerCapture?.(event.pointerId); } catch { /* not a capturing target */ }
      }
      drag.lastX = event.clientX;
      drag.lastT = event.timeStamp;
      pendingProgressRef.current = progressFromDrag(dx, drag.width, drag.fromOpen);
      if (moveRafRef.current == null) moveRafRef.current = requestAnimationFrame(flushMove);
      event.preventDefault();
    };

    const onUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      dragRef.current = null;
      stopMoveRaf();
      document.documentElement.classList.remove('v2-drawer-swiping');
      if (!drag.locked) return;
      const progress = progressFromDrag(event.clientX - drag.startX, drag.width, drag.fromOpen);
      paintDrag(progress);
      const instant = (event.clientX - drag.lastX) / Math.max(1, event.timeStamp - drag.lastT);
      const overall = (event.clientX - drag.startX) / Math.max(1, event.timeStamp - drag.startT);
      const velocity = Math.abs(instant) > Math.abs(overall) ? instant : overall;
      markDrawerGesture();
      finish(drawerShouldOpen(progress, velocity, drag.width));
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (draggingRef.current) event.preventDefault();
    };

    window.addEventListener('pointerdown', onDown, { capture: true, passive: false });
    window.addEventListener('pointermove', onMove, { capture: true, passive: false });
    window.addEventListener('pointerup', onUp, { capture: true });
    window.addEventListener('pointercancel', onUp, { capture: true });
    window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true });
      window.removeEventListener('pointermove', onMove, { capture: true });
      window.removeEventListener('pointerup', onUp, { capture: true });
      window.removeEventListener('pointercancel', onUp, { capture: true });
      window.removeEventListener('touchmove', onTouchMove, { capture: true });
    };
  }, [enabled, paintDrag, finish]);

  return {
    mounted: enabled && mounted,
    suppressClickRef,
    draggingRef,
    panelRef: assignPanelRef,
    overlayRef: assignOverlayRef,
  };
}
