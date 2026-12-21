import React, { useEffect, useRef } from 'react';
import type { BraceletFit } from '../core/wrist-geometry';
import { drawHandScene } from '../core/hand-canvas';

/** Functional Canvas2D fallback shown when WebGL2, the Three.js chunk or a
 * renderer context is unavailable. It renders the same anatomical mesh,
 * band cross-section and woven texture and follows drag/view/zoom/tone/width. */
export function WristFallback({ fit, texture, yaw, pitch, zoom, skin, baseColor }: {
  fit: BraceletFit;
  texture: HTMLCanvasElement;
  yaw: number;
  pitch: number;
  zoom: number;
  skin: string;
  baseColor: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    drawHandScene(c, { fit, texture, yaw, pitch, zoom, skin, baseColor });
  }, [fit, texture, yaw, pitch, zoom, skin, baseColor]);
  return (
    <div className="wrist-fallback">
      <canvas
        ref={ref}
        width={900}
        height={720}
        data-testid="wrist-fallback"
        role="img"
        aria-label="2D reference hand preview with the bracelet at physical scale"
        style={{ display: 'block', width: '100%', height: 'auto', pointerEvents: 'none' }}
      />
    </div>
  );
}
