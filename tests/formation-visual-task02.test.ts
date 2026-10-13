import { describe, expect, it } from "vitest";
import { buildSlots, calculateFormationLayout } from "../src/army/soldier-layout";

describe("Task 02 formation visual layout", () => {
  it.each([24, 100, 700, 1000])("allocates exactly one stable slot per %i soldiers", count => {
    const first = buildSlots(count, 696, 14, 13, 2026, "standard");
    const second = buildSlots(count, 696, 14, 13, 2026, "standard");
    expect(first).toHaveLength(count);
    expect(first).toEqual(second);
  });

  it("lays 700 soldiers out as a readable army block", () => {
    const metrics = calculateFormationLayout(700, 696, 14, 13, "standard");
    expect(metrics.perRow).toBeGreaterThanOrEqual(40);
    expect(metrics.perRow).toBeLessThanOrEqual(70);
    expect(metrics.rows).toBeGreaterThanOrEqual(10);
    expect(metrics.rows).toBeLessThanOrEqual(18);
  });

  it("gives the four formations visibly different geometry", () => {
    const standard = buildSlots(220, 696, 14, 13, 9, "standard");
    const shieldwall = buildSlots(220, 552, 14, 11, 9, "shieldwall");
    const protect = buildSlots(220, 744, 14, 14, 9, "protect");
    const wide = buildSlots(220, 864, 14, 14, 9, "wide");
    expect(standard).not.toEqual(shieldwall);
    expect(shieldwall).not.toEqual(protect);
    expect(protect).not.toEqual(wide);
    expect(horizontalSpan(wide)).toBeGreaterThan(horizontalSpan(shieldwall));
  });
});

function horizontalSpan(slots: Array<{ x: number }>): number {
  const xs = slots.map(slot => slot.x);
  return Math.max(...xs) - Math.min(...xs);
}
