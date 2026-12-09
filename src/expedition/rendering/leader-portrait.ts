import type { Regiment } from "../regiment-model";
import type { UnitFrameCache } from "./unit-cache";

const bounds = new WeakMap<
  HTMLCanvasElement,
  { x: number; y: number; width: number; height: number }
>();
/** Crop transparent padding from the same atlas frame used on the battlefield. */
export function drawLeaderPortrait(
  canvas: HTMLCanvasElement,
  regiment: Regiment,
  cache: UnitFrameCache,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const frame = cache.get(
    regiment.kind,
    0,
    "idle",
    0,
    0,
    0,
    regiment.level,
    true,
  );
  let crop = bounds.get(frame);
  if (!crop) {
    let pixels: Uint8ClampedArray | undefined;
    try {
      pixels = frame
        .getContext("2d")
        ?.getImageData(0, 0, frame.width, frame.height).data;
    } catch {
      // A non-readable atlas may still be drawn; portrait cropping must never break the UI.
      pixels = undefined;
    }
    let left = frame.width,
      top = frame.height,
      right = -1,
      bottom = -1;
    if (pixels)
      for (let y = 0; y < frame.height; y++)
        for (let x = 0; x < frame.width; x++)
          if (pixels[(y * frame.width + x) * 4 + 3] > 0) {
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = Math.max(bottom, y);
          }
    crop =
      right >= left
        ? { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
        : { x: 0, y: 0, width: frame.width, height: frame.height };
    bounds.set(frame, crop);
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  const scale = Math.min(
    (canvas.width * 0.84) / crop.width,
    (canvas.height * 0.86) / crop.height,
  );
  const width = crop.width * scale,
    height = crop.height * scale;
  ctx.drawImage(
    frame,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    (canvas.width - width) / 2,
    canvas.height - height - 8,
    width,
    height,
  );
  canvas.dataset.tier = String(regiment.level);
  canvas.dataset.drawn = "1";
}
