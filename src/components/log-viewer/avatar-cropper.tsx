import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AVATAR_SIZE } from './log-avatar';

/** 取景框的边长。 */
const VIEW = 256;
/** 最多放大到刚好铺满时的几倍。 */
const MAX_ZOOM = 6;

interface Frame { x: number; y: number; scale: number }

/** 拖动、滚轮、双指或滑杆，框出头像要用的部分。 */
export function AvatarCropper({ image, onDone, onCancel }: {
  image: HTMLImageElement | null; onDone: (dataUrl: string) => void; onCancel: () => void;
}) {
  const { t } = useTranslation();
  return <Dialog open={!!image} onOpenChange={(open) => { if (!open) onCancel(); }}>
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <DialogTitle>{t('log_viewer.crop_title')}</DialogTitle>
        <DialogDescription>{t('log_viewer.crop_hint')}</DialogDescription>
      </DialogHeader>
      {image && <Cropper key={image.src} image={image} onDone={onDone} onCancel={onCancel} />}
    </DialogContent>
  </Dialog>;
}

function Cropper({ image, onDone, onCancel }: { image: HTMLImageElement; onDone: (dataUrl: string) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const { naturalWidth: width, naturalHeight: height } = image;
  const cover = VIEW / Math.min(width, height);
  const [frame, setFrame] = React.useState<Frame>({ scale: cover, x: (VIEW - width * cover) / 2, y: (VIEW - height * cover) / 2 });
  const box = React.useRef<HTMLDivElement>(null);
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());

  const fit = React.useCallback(({ x, y, scale }: Frame): Frame => ({
    scale, x: Math.min(0, Math.max(VIEW - width * scale, x)), y: Math.min(0, Math.max(VIEW - height * scale, y)),
  }), [width, height]);
  /** 以取景框里的一点为中心缩放。 */
  const zoom = React.useCallback((to: (old: number) => number, px = VIEW / 2, py = VIEW / 2) => setFrame((old) => {
    const scale = Math.min(cover * MAX_ZOOM, Math.max(cover, to(old.scale)));
    const ratio = scale / old.scale;
    return fit({ scale, x: px - (px - old.x) * ratio, y: py - (py - old.y) * ratio });
  }), [cover, fit]);

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = box.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  // React 的 onWheel 不能阻止页面跟着滚动。
  React.useEffect(() => {
    const node = box.current;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = local(event);
      zoom((scale) => scale * Math.exp(-event.deltaY * 0.0015), at.x, at.y);
    };
    node?.addEventListener('wheel', onWheel, { passive: false });
    return () => node?.removeEventListener('wheel', onWheel);
  }, [zoom]);

  const move = (event: React.PointerEvent) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const now = local(event);
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, now);
    if (!other) return setFrame((old) => fit({ ...old, x: old.x + now.x - before.x, y: old.y + now.y - before.y }));
    const ratio = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y));
    zoom((scale) => scale * ratio, (now.x + other.x) / 2, (now.y + other.y) / 2);
  };
  const release = (event: React.PointerEvent) => { pointers.current.delete(event.pointerId); };

  const save = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = AVATAR_SIZE;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingQuality = 'high';
    const side = VIEW / frame.scale;
    context.drawImage(image, -frame.x / frame.scale, -frame.y / frame.scale, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    onDone(canvas.toDataURL('image/webp', 0.9));
  };

  return <>
    <div ref={box} data-testid="avatar-crop" className="relative mx-auto cursor-grab touch-none select-none overflow-hidden rounded-md bg-muted active:cursor-grabbing"
      style={{ width: VIEW, height: VIEW }} onPointerMove={move} onPointerUp={release} onPointerCancel={release}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pointers.current.set(event.pointerId, local(event)); }}>
      <img src={image.src} alt="" draggable={false} className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
        style={{ width, transform: `translate(${frame.x}px, ${frame.y}px) scale(${frame.scale})` }} />
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(15_23_42/0.45)] outline-2 -outline-offset-2 outline-dashed outline-white/85" />
    </div>
    <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={frame.scale / cover} aria-label={t('log_viewer.crop_zoom')}
      className="w-full accent-primary" onChange={(event) => zoom(() => Number(event.target.value) * cover)} />
    <DialogFooter>
      <Button variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
      <Button onClick={save}>{t('log_viewer.crop_use')}</Button>
    </DialogFooter>
  </>;
}
