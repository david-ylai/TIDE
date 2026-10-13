import { SeededRandom } from "../infrastructure/seeded-random";

export interface FormationSlot {
  x: number;
  y: number;
}

export type FormationShape = "standard" | "shieldwall" | "protect" | "wide";

export interface FormationLayoutMetrics {
  perRow: number;
  rows: number;
  width: number;
  depth: number;
}

export function buildSlots(
  count: number,
  width: number,
  spacingX: number,
  spacingY: number,
  seed: number,
  shape: FormationShape = "standard",
  perRowOverride?: number
): FormationSlot[] {
  const rng = new SeededRandom(seed);
  const slots: FormationSlot[] = [];
  const calculatedPerRow = calculateFormationLayout(count, width, spacingX, spacingY, shape).perRow;
  const perRow = Math.max(1, perRowOverride ?? calculatedPerRow);
  for (let i = 0; i < count; i += 1) {
    const row = Math.floor(i / perRow);
    const index = i % perRow;
    const rowCount = Math.min(perRow, count - row * perRow);
    const disciplined = shape === "shieldwall";
    const jitterX = rng.range(disciplined ? -0.7 : -1.8, disciplined ? 0.7 : 1.8);
    const jitterY = rng.range(disciplined ? -0.45 : -1.5, disciplined ? 0.45 : 1.5);
    const stagger = shape === "standard" && row % 2 === 1 ? spacingX * 0.34 : 0;
    const wedge = shape === "protect" ? Math.abs(index - (rowCount - 1) / 2) * row * 0.055 : 0;
    const shieldCurve = shape === "shieldwall" ? Math.abs(index - (rowCount - 1) / 2) * 0.1 : 0;
    slots.push({
      x: (index - (rowCount - 1) / 2) * spacingX + stagger + jitterX,
      y: row * spacingY + wedge + shieldCurve + jitterY
    });
  }
  return slots;
}

export function calculateFormationLayout(
  count: number,
  width: number,
  spacingX: number,
  spacingY: number,
  shape: FormationShape = "standard"
): FormationLayoutMetrics {
  if (count <= 0) return { perRow: 0, rows: 0, width: 0, depth: 0 };
  const capacity = Math.max(1, Math.floor(width / spacingX));
  let desiredPerRow: number;
  if (count <= 36) desiredPerRow = Math.ceil(Math.sqrt(count * 2.2));
  else if (count <= 160) desiredPerRow = Math.ceil(Math.sqrt(count * 2.5));
  else desiredPerRow = Math.max(24, Math.min(60, Math.round(count / 14)));
  if (shape === "shieldwall") desiredPerRow = Math.round(desiredPerRow * 0.9);
  if (shape === "wide") desiredPerRow = Math.round(desiredPerRow * 1.18);
  if (shape === "protect") desiredPerRow = Math.round(desiredPerRow * 0.96);
  const perRow = Math.max(1, Math.min(capacity, desiredPerRow));
  const rows = Math.ceil(count / perRow);
  return {
    perRow,
    rows,
    width: Math.min(count, perRow) * spacingX,
    depth: Math.max(0, rows - 1) * spacingY
  };
}
