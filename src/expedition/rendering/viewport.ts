import type { Point } from "../model";
export function viewportFit(
  width: number,
  height: number,
  world: Point,
): number {
  return Math.max(width / world.x, height / world.y);
}
export function clampCamera(
  center: Point,
  width: number,
  height: number,
  scale: number,
  world: Point,
): Point {
  const axis = (value: number, size: number, limit: number) =>
    size >= limit
      ? limit / 2
      : Math.max(size / 2, Math.min(limit - size / 2, value));
  return {
    x: axis(center.x, width / scale, world.x),
    y: axis(center.y, height / scale, world.y),
  };
}
