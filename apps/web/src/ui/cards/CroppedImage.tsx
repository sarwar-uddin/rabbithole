import { WIDEN_ZOOM } from '@rabbithole/core';
import { useState } from 'react';

/** Remembered natural aspect ratio per image URL, so the frame doesn't jump on remount. */
const aspects = new Map<string, number>();

/**
 * The exhibit photo inside a fixed frame, zoomed to WIDEN_ZOOM[step] and centred on `focus`
 * (clamped so the crop never leaves the image). Widening transitions smoothly.
 */
export function CroppedImage(props: {
  src: string;
  step: number;
  focus?: { x: number; y: number } | undefined;
  width: number;
  maxHeight?: number;
  className?: string;
}) {
  const [aspect, setAspect] = useState(() => aspects.get(props.src) ?? 4 / 3);
  const [failed, setFailed] = useState(false);
  const z = WIDEN_ZOOM[Math.min(Math.max(0, props.step), WIDEN_ZOOM.length - 1)] ?? 1;
  const half = 1 / (2 * z);
  const clamp = (v: number) => Math.min(1 - half, Math.max(half, v));
  const cx = clamp(props.focus?.x ?? 0.5);
  const cy = clamp(props.focus?.y ?? 0.5);
  const maxH = props.maxHeight ?? props.width * 1.4;
  let w = props.width;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }

  return (
    <div
      className={`exhibit-frame relative overflow-hidden bg-desk ${props.className ?? ''}`}
      style={{ width: w, height: h }}
    >
      {failed ? (
        <div className="flex h-full items-center justify-center p-4 text-center font-type text-sm text-chalk-soft">
          The photo didn't come through.
        </div>
      ) : (
        <img
          src={props.src}
          alt="Exhibit photo, cropped"
          draggable={false}
          decoding="async"
          onLoad={(e) => {
            const im = e.currentTarget;
            if (im.naturalWidth && im.naturalHeight) {
              const a = im.naturalWidth / im.naturalHeight;
              aspects.set(props.src, a);
              setAspect(a);
            }
          }}
          onError={() => setFailed(true)}
          className="exhibit-img absolute inset-0 h-full w-full max-w-none select-none"
          style={{
            transformOrigin: '0 0',
            transform: `scale(${z}) translate(${-(cx - half) * 100}%, ${-(cy - half) * 100}%)`,
          }}
        />
      )}
    </div>
  );
}
