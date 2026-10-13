import type { AnimationQuality, AttackType } from "./animation-types";
import type { UnitLod } from "../rendering/unit-visual-definition";
import { poseSampleCount } from "./animation-quality-controller";

export interface WeaponPose {
  bodyLean: number;
  bodyLift: number;
  handX: number;
  handY: number;
  weaponButtX: number;
  weaponButtY: number;
  weaponTipX: number;
  weaponTipY: number;
  bowDraw: number;
  arrowNocked: boolean;
  trailAlpha: number;
  trailStartAngle: number;
  trailEndAngle: number;
}

const SAMPLE_COUNT = 64;
const variants = 3;
const poseLookup: Record<AttackType, WeaponPose[][]> = {
  sword: buildLookup("sword"),
  spear: buildLookup("spear"),
  bow: buildLookup("bow")
};

export function getWeaponPose(
  type: AttackType,
  phase: number,
  variant: number,
  lod: UnitLod,
  quality: AnimationQuality
): WeaponPose {
  const samples = poseSampleCount(lod, quality);
  const normalized = clamp01(phase);
  const coarseIndex = Math.round(normalized * (samples - 1));
  const lookupIndex = Math.round((coarseIndex / Math.max(1, samples - 1)) * (SAMPLE_COUNT - 1));
  return poseLookup[type][Math.abs(variant) % variants][lookupIndex];
}

function buildLookup(type: AttackType): WeaponPose[][] {
  return Array.from({ length: variants }, (_, variant) =>
    Array.from({ length: SAMPLE_COUNT }, (_, index) => calculatePose(type, index / (SAMPLE_COUNT - 1), variant))
  );
}

function calculatePose(type: AttackType, phase: number, variant: number): WeaponPose {
  if (type === "spear") return spearPose(phase, variant);
  if (type === "bow") return bowPose(phase, variant);
  return swordPose(phase, variant);
}

function swordPose(phase: number, variant: number): WeaponPose {
  const readyAngle = -1.04 + (variant - 1) * 0.11;
  const windupAngle = -2.34 + (variant - 1) * 0.13;
  const followAngle = 0.7 - (variant - 1) * 0.1;
  let angle = readyAngle;
  let trailAlpha = 0;
  if (phase < 0.3) angle = lerp(readyAngle, windupAngle, ease(phase / 0.3));
  else if (phase < 0.55) {
    angle = lerp(windupAngle, followAngle, ease((phase - 0.3) / 0.25));
    trailAlpha = Math.sin(((phase - 0.3) / 0.25) * Math.PI);
  } else angle = lerp(followAngle, readyAngle, ease((phase - 0.55) / 0.45));
  const handX = 3.4;
  const handY = -2.2;
  const length = 11.2;
  return {
    bodyLean: phase >= 0.3 && phase < 0.64 ? 0.14 : -0.04 * Math.sin(phase * Math.PI),
    bodyLift: phase >= 0.3 && phase < 0.55 ? -0.7 : 0,
    handX,
    handY,
    weaponButtX: handX - Math.cos(angle) * 1.8,
    weaponButtY: handY - Math.sin(angle) * 1.8,
    weaponTipX: handX + Math.cos(angle) * length,
    weaponTipY: handY + Math.sin(angle) * length,
    bowDraw: 0,
    arrowNocked: false,
    trailAlpha,
    trailStartAngle: windupAngle,
    trailEndAngle: angle
  };
}

function spearPose(phase: number, variant: number): WeaponPose {
  const angle = -Math.PI / 2 + (variant - 1) * 0.035;
  let extension = 0;
  if (phase < 0.28) extension = lerp(0, -4.2, ease(phase / 0.28));
  else if (phase < 0.43) extension = lerp(-4.2, 7.4, ease((phase - 0.28) / 0.15));
  else if (phase < 0.58) extension = 7.4;
  else extension = lerp(7.4, 0, ease((phase - 0.58) / 0.42));
  const handX = 3.2;
  const handY = -1.2;
  const shaftHalf = 10.5;
  const alongX = Math.cos(angle);
  const alongY = Math.sin(angle);
  return {
    bodyLean: extension > 2 ? 0.12 : extension < -2 ? -0.08 : 0,
    bodyLift: extension > 3 ? -0.45 : 0,
    handX,
    handY,
    weaponButtX: handX - alongX * (shaftHalf - extension * 0.25),
    weaponButtY: handY - alongY * (shaftHalf - extension * 0.25),
    weaponTipX: handX + alongX * (shaftHalf + extension),
    weaponTipY: handY + alongY * (shaftHalf + extension),
    bowDraw: 0,
    arrowNocked: false,
    trailAlpha: phase >= 0.28 && phase <= 0.48 ? 0.34 : 0,
    trailStartAngle: angle,
    trailEndAngle: angle
  };
}

function bowPose(phase: number, variant: number): WeaponPose {
  let draw = 0;
  if (phase < 0.24) draw = ease(phase / 0.24) * 0.22;
  else if (phase < 0.5) draw = lerp(0.22, 1, ease((phase - 0.24) / 0.26));
  else if (phase < 0.66) draw = 1;
  else if (phase < 0.72) draw = lerp(1, 0, (phase - 0.66) / 0.06);
  const aimOffset = (variant - 1) * 0.55;
  return {
    bodyLean: draw * -0.08,
    bodyLift: phase < 0.24 ? lerp(0, -0.45, phase / 0.24) : -0.45,
    handX: 3,
    handY: -3 + aimOffset,
    weaponButtX: 3,
    weaponButtY: 2 + aimOffset,
    weaponTipX: 3,
    weaponTipY: -8 + aimOffset,
    bowDraw: draw,
    arrowNocked: phase >= 0.28 && phase < 0.68,
    trailAlpha: phase >= 0.66 && phase < 0.72 ? 0.28 : 0,
    trailStartAngle: -Math.PI / 2,
    trailEndAngle: -Math.PI / 2
  };
}

function ease(value: number): number {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

