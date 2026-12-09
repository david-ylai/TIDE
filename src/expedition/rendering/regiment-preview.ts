import type { Regiment } from "../regiment-model";
import type { UnitFrameCache } from "./unit-cache";
export const regimentPreviewSize = 256;

export function regimentPreviewMembers(regiment: Regiment) {
  const count = regiment.memberSoldierIds.length;
  const columns =
    Math.min(count, count <= 12 ? 4 : count <= 25 ? 5 : count <= 36 ? 6 : 7) ||
    1;
  const rows = Math.max(1, Math.ceil(count / columns));
  const firstY = rows <= 6 ? 116 : 92;
  const pitchY = rows === 1 ? 0 : (236 - firstY) / (rows - 1);
  const pitchX = columns === 1 ? 0 : 208 / (columns - 1);
  const scale = Math.min(
    1.8,
    rows === 1 ? 1.8 : pitchY / 22,
    columns === 1 ? 1.8 : pitchX / 24,
  );
  return [
    {
      id: regiment.leaderId,
      leader: true,
      x: 128,
      y: 56,
      scale: Math.min(2.35, scale * 1.4),
      tier: regiment.level,
    },
    ...regiment.memberSoldierIds.map((id, i) => {
      const width = Math.min(
        columns,
        count - Math.floor(i / columns) * columns,
      );
      return {
        id,
        leader: false,
        x: 128 + ((i % columns) - (width - 1) / 2) * pitchX,
        y: firstY + Math.floor(i / columns) * pitchY,
        scale,
        tier: regiment.level,
      };
    }),
  ];
}

export function drawRegimentPreview(
  canvas: HTMLCanvasElement,
  regiment: Regiment,
  cache: UnitFrameCache,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.save();
  ctx.scale(
    canvas.width / regimentPreviewSize,
    canvas.height / regimentPreviewSize,
  );
  const members = regimentPreviewMembers(regiment);
  canvas.dataset.drawn = String(members.length);
  for (const member of members) {
    const size = 64 * member.scale;
    ctx.drawImage(
      cache.get(regiment.kind, 0, "idle", 0, 0, 0, member.tier, member.leader),
      member.x - size / 2,
      member.y - size / 2,
      size,
      size,
    );
  }
  ctx.restore();
}
