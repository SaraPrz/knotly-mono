// Canvas algorithms share one implementation between browsers and workers.
export function makeCanvas(): HTMLCanvasElement {
  if (typeof document !== 'undefined') return document.createElement('canvas');
  // Only 2D operations common to both canvas types are used in the converter.
  return new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement;
}
