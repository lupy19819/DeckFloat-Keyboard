export interface Geometry {
  x: number;
  y: number;
  scale: number;
}
export interface Size { width: number; height: number }

export const initialGeometry: Geometry = { x: 0.94, y: 0.86, scale: 0.65 };
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function fit(box: Size, viewport: Size, geometry: Geometry) {
  const scale = clamp(geometry.scale, 0.45, 1);
  const fitted = Math.min(scale, viewport.width / box.width, viewport.height / box.height);
  const freeX = Math.max(0, viewport.width - box.width * fitted);
  const freeY = Math.max(0, viewport.height - box.height * fitted);
  return {
    scale: fitted,
    left: freeX * clamp(geometry.x, 0, 1),
    top: freeY * clamp(geometry.y, 0, 1),
    freeX,
    freeY,
  };
}
